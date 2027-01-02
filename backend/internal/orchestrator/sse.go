package orchestrator

import (
	"encoding/json"
	"sync"
)

type SSEEvent struct {
	Event string `json:"event"`
	Data  any    `json:"data"`
}

// SSEBroker mengelola pelanggan streaming SSE per run_id (TRD Bab 7.1).
type SSEBroker struct {
	mu   sync.RWMutex
	subs map[string]map[chan SSEEvent]struct{}
}

func NewSSEBroker() *SSEBroker {
	return &SSEBroker{
		subs: make(map[string]map[chan SSEEvent]struct{}),
	}
}

func (b *SSEBroker) Subscribe(runID string) (chan SSEEvent, func()) {
	ch := make(chan SSEEvent, 32)
	b.mu.Lock()
	if b.subs[runID] == nil {
		b.subs[runID] = make(map[chan SSEEvent]struct{})
	}
	b.subs[runID][ch] = struct{}{}
	b.mu.Unlock()

	cancel := func() {
		b.mu.Lock()
		if m, ok := b.subs[runID]; ok {
			delete(m, ch)
			if len(m) == 0 {
				delete(b.subs, runID)
			}
		}
		b.mu.Unlock()
		close(ch)
	}
	return ch, cancel
}

func (b *SSEBroker) Publish(runID, eventName string, payload any) {
	b.mu.RLock()
	clients := b.subs[runID]
	for ch := range clients {
		select {
		case ch <- SSEEvent{Event: eventName, Data: payload}:
		default:
			// Drop jika klien lambat agar orkestrator tidak terblokir
		}
	}
	b.mu.RUnlock()
}

func MarshalSSEData(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return "{}"
	}
	return string(b)
}
