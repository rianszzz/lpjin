package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

var (
	ErrCircuitOpen     = errors.New("circuit breaker DeepSeek sedang terbuka")
	ErrAIKeyMissing    = errors.New("DEEPSEEK_API_KEY belum dikonfigurasi")
	ErrInvalidJSONResp = errors.New("respons AI tidak sesuai skema JSON")
)

type CircuitState int

const (
	StateClosed CircuitState = iota
	StateOpen
	StateHalfOpen
)

// CircuitBreaker menghentikan panggilan selama 120s setelah 3 kegagalan beruntun dalam 60s (TRD.md Bab 5.1).
type CircuitBreaker struct {
	mu           sync.Mutex
	state        CircuitState
	failures     []time.Time
	openedAt     time.Time
	halfOpenBusy bool
	threshold    int
	window       time.Duration
	openDuration time.Duration
	nowFn        func() time.Time
}

func NewCircuitBreaker() *CircuitBreaker {
	return &CircuitBreaker{
		state:        StateClosed,
		threshold:    3,
		window:       60 * time.Second,
		openDuration: 120 * time.Second,
		nowFn:        time.Now,
	}
}

func (cb *CircuitBreaker) Allow() bool {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	now := cb.nowFn()
	switch cb.state {
	case StateClosed:
		return true
	case StateOpen:
		if now.Sub(cb.openedAt) >= cb.openDuration {
			cb.state = StateHalfOpen
			cb.halfOpenBusy = true
			return true
		}
		return false
	case StateHalfOpen:
		if cb.halfOpenBusy {
			return false
		}
		cb.halfOpenBusy = true
		return true
	default:
		return false
	}
}

func (cb *CircuitBreaker) RecordSuccess() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.state = StateClosed
	cb.failures = nil
	cb.halfOpenBusy = false
}

func (cb *CircuitBreaker) RecordFailure() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	now := cb.nowFn()
	if cb.state == StateHalfOpen {
		cb.state = StateOpen
		cb.openedAt = now
		cb.halfOpenBusy = false
		return
	}
	cutoff := now.Add(-cb.window)
	kept := cb.failures[:0]
	for _, ts := range cb.failures {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	kept = append(kept, now)
	cb.failures = kept
	if len(cb.failures) >= cb.threshold {
		cb.state = StateOpen
		cb.openedAt = now
	}
}

func (cb *CircuitBreaker) State() CircuitState {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	return cb.state
}

// DeepSeekClient memanggil DeepSeek-V4.1-Flash (deepseek-flash) via net/http (ADR-002).
type DeepSeekClient struct {
	apiKey     string
	baseURL    string
	httpClient *http.Client
	breaker    *CircuitBreaker
	backoffs   []time.Duration
}

func NewDeepSeekClient(apiKey, baseURL string) *DeepSeekClient {
	if baseURL == "" {
		baseURL = "https://api.deepseek.com"
	}
	return &DeepSeekClient{
		apiKey:  strings.TrimSpace(apiKey),
		baseURL: strings.TrimRight(baseURL, "/"),
		httpClient: &http.Client{
			Timeout: 30 * time.Second,
		},
		breaker:  NewCircuitBreaker(),
		backoffs: []time.Duration{1 * time.Second, 3 * time.Second},
	}
}

func (c *DeepSeekClient) Name() string {
	return ModelDeepSeekFlash
}

func (c *DeepSeekClient) Breaker() *CircuitBreaker {
	return c.breaker
}

type dsMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"`
}

type dsPayload struct {
	Model          string         `json:"model"`
	Messages       []dsMessage    `json:"messages"`
	Temperature    float64        `json:"temperature"`
	ResponseFormat map[string]any `json:"response_format,omitempty"`
}

type dsResponse struct {
	Model   string `json:"model"`
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

func (c *DeepSeekClient) ChatJSON(ctx context.Context, req ChatRequest) (ChatResponse, error) {
	if c.apiKey == "" {
		return ChatResponse{}, ErrAIKeyMissing
	}
	if !c.breaker.Allow() {
		return ChatResponse{}, ErrCircuitOpen
	}

	sysPrompt := req.SystemPrompt
	if sysPrompt == "" {
		sysPrompt = StaticSystemPrompt
	}

	var userContent any = req.UserPrompt
	if len(req.Images) > 0 {
		parts := make([]map[string]any, 0, len(req.Images)+1)
		parts = append(parts, map[string]any{"type": "text", "text": req.UserPrompt})
		for _, img := range req.Images {
			parts = append(parts, map[string]any{
				"type": "image_url",
				"image_url": map[string]any{
					"url": fmt.Sprintf("data:%s;base64,%s", img.MimeType, img.Base64Data),
				},
			})
		}
		userContent = parts
	}

	payload := dsPayload{
		Model: ModelDeepSeekFlash,
		Messages: []dsMessage{
			{Role: "system", Content: sysPrompt},
			{Role: "user", Content: userContent},
		},
		Temperature: req.Temperature,
	}
	if len(req.JSONSchema) > 0 {
		name := req.SchemaName
		if name == "" {
			name = "lpjin_output"
		}
		payload.ResponseFormat = map[string]any{
			"type": "json_schema",
			"json_schema": map[string]any{
				"name":   name,
				"strict": true,
				"schema": json.RawMessage(req.JSONSchema),
			},
		}
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return ChatResponse{}, err
	}

	var lastErr error
	maxAttempts := 1 + len(c.backoffs)
	start := time.Now()
	for attempt := 0; attempt < maxAttempts; attempt++ {
		if attempt > 0 {
			delay := c.backoffs[attempt-1]
			select {
			case <-ctx.Done():
				return ChatResponse{}, ctx.Err()
			case <-time.After(delay):
			}
		}

		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/chat/completions", bytes.NewReader(bodyBytes))
		if err != nil {
			return ChatResponse{}, err
		}
		httpReq.Header.Set("Content-Type", "application/json")
		httpReq.Header.Set("Authorization", "Bearer "+c.apiKey)

		resp, err := c.httpClient.Do(httpReq)
		if err != nil {
			lastErr = err
			continue
		}
		raw, readErr := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		resp.Body.Close()
		if readErr != nil {
			lastErr = readErr
			continue
		}

		if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
			lastErr = fmt.Errorf("deepseek HTTP %d", resp.StatusCode)
			continue
		}
		if resp.StatusCode != http.StatusOK {
			c.breaker.RecordFailure()
			return ChatResponse{}, fmt.Errorf("deepseek menolak permintaan (HTTP %d)", resp.StatusCode)
		}

		var parsed dsResponse
		if err := json.Unmarshal(raw, &parsed); err != nil {
			lastErr = err
			continue
		}
		if len(parsed.Choices) == 0 {
			lastErr = errors.New("respons DeepSeek kosong")
			continue
		}

		c.breaker.RecordSuccess()
		return ChatResponse{
			Content:      strings.TrimSpace(parsed.Choices[0].Message.Content),
			Model:        ModelDeepSeekFlash,
			PromptTokens: parsed.Usage.PromptTokens,
			OutputTokens: parsed.Usage.CompletionTokens,
			DurationMs:   int(time.Since(start).Milliseconds()),
		}, nil
	}

	c.breaker.RecordFailure()
	return ChatResponse{}, fmt.Errorf("deepseek gagal setelah %d percobaan: %w", maxAttempts, lastErr)
}

// DecodeStrictJSON mem-parsing output AI dengan DisallowUnknownFields() sesuai SEC-07 / TRD Bab 5.1.
func DecodeStrictJSON[T any](raw string) (T, error) {
	var zero T
	cleaned := strings.TrimSpace(raw)
	cleaned = strings.TrimPrefix(cleaned, "```json")
	cleaned = strings.TrimPrefix(cleaned, "```")
	cleaned = strings.TrimSuffix(cleaned, "```")
	cleaned = strings.TrimSpace(cleaned)

	dec := json.NewDecoder(strings.NewReader(cleaned))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&zero); err != nil {
		return zero, fmt.Errorf("%w: %v", ErrInvalidJSONResp, err)
	}
	return zero, nil
}

// CallAndDecodeStrict menjalankan ChatJSON dan jika skema JSON invalid, ulangi maks 1x dengan pesan error skema (TRD Bab 5.1).
func CallAndDecodeStrict[T any](ctx context.Context, provider AIProvider, req ChatRequest) (T, ChatResponse, error) {
	var zero T
	resp, err := provider.ChatJSON(ctx, req)
	if err != nil {
		return zero, resp, err
	}
	val, decErr := DecodeStrictJSON[T](resp.Content)
	if decErr == nil {
		return val, resp, nil
	}
	// Retry 1x dengan umpan balik error skema
	retryReq := req
	retryReq.UserPrompt = req.UserPrompt + "\n\nPerbaikan skema: output sebelumnya gagal validasi JSON (" + decErr.Error() + "). Kembalikan JSON valid sesuai skema tanpa field tambahan."
	resp2, err2 := provider.ChatJSON(ctx, retryReq)
	if err2 != nil {
		return zero, resp2, err2
	}
	val2, decErr2 := DecodeStrictJSON[T](resp2.Content)
	if decErr2 != nil {
		return zero, resp2, decErr2
	}
	return val2, resp2, nil
}
