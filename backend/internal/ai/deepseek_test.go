package ai

import (
	"context"
	"testing"
	"time"
)

func TestCircuitBreakerLifecycle(t *testing.T) {
	now := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)
	cb := NewCircuitBreaker()
	cb.nowFn = func() time.Time { return now }

	if !cb.Allow() {
		t.Fatal("expected initial Allow=true")
	}
	cb.RecordFailure()
	cb.RecordFailure()
	if cb.State() != StateClosed {
		t.Fatalf("expected Closed after 2 failures, got %v", cb.State())
	}
	cb.RecordFailure()
	if cb.State() != StateOpen {
		t.Fatalf("expected Open after 3 failures, got %v", cb.State())
	}
	if cb.Allow() {
		t.Fatal("expected Allow=false while circuit Open")
	}

	// Setelah 120 detik -> Half-Open (izinkan 1 probe saja)
	now = now.Add(121 * time.Second)
	if !cb.Allow() {
		t.Fatal("expected single Half-Open probe allowed after 120s")
	}
	if cb.Allow() {
		t.Fatal("expected second concurrent Half-Open call rejected")
	}
	cb.RecordSuccess()
	if cb.State() != StateClosed {
		t.Fatalf("expected Closed after Half-Open success, got %v", cb.State())
	}
}

type stubProvider struct {
	replies []string
	calls   int
}

func (s *stubProvider) Name() string { return ModelDeepSeekFlash }
func (s *stubProvider) ChatJSON(ctx context.Context, req ChatRequest) (ChatResponse, error) {
	idx := s.calls
	if idx >= len(s.replies) {
		idx = len(s.replies) - 1
	}
	s.calls++
	return ChatResponse{Content: s.replies[idx], Model: ModelDeepSeekFlash}, nil
}

func TestCallAndDecodeStrictRetryOnUnknownField(t *testing.T) {
	prov := &stubProvider{
		replies: []string{
			`{"pendahuluan":"ok","penutup":"ok","extra_hallucinated":true}`,
			`{"pendahuluan":"Ringkasan sah.","penutup":"Penutup sah."}`,
		},
	}
	out, _, err := CallAndDecodeStrict[NarasiLPJOutput](context.Background(), prov, ChatRequest{UserPrompt: "test"})
	if err != nil {
		t.Fatalf("expected retry to succeed, got %v", err)
	}
	if prov.calls != 2 || out.Pendahuluan != "Ringkasan sah." {
		t.Fatalf("expected 2 calls and valid output, got calls=%d out=%+v", prov.calls, out)
	}
}
