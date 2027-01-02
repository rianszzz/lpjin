package handler

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"lpjin/backend/internal/config"
	"lpjin/backend/internal/middleware"
	"lpjin/backend/internal/service"
)

func TestSecurityHeadersAndJWTAuth(t *testing.T) {
	cfg := &config.Config{
		Port:              "8080",
		AppEnv:            "test",
		AllowedOrigins:    []string{"http://localhost:5173"},
		SupabaseJWTSecret: "test-super-secret-signing-key-32bytes",
	}
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	router := NewRouter(cfg, &service.Service{}, logger)

	// 1. /healthz mengembalikan 200 dan header keamanan SEC-15
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /healthz, got %d", rec.Code)
	}
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" || rec.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatalf("missing SEC-15 security headers: %+v", rec.Header())
	}

	// 2. Endpoint /api/v1/me tanpa JWT wajib 401 UNAUTHORIZED (SEC-01)
	reqNoAuth := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	recNoAuth := httptest.NewRecorder()
	router.ServeHTTP(recNoAuth, reqNoAuth)
	if recNoAuth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without JWT, got %d", recNoAuth.Code)
	}

	// 3. JWT kedaluwarsa wajib 401 UNAUTHORIZED (SEC-01)
	expiredTok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":   "user-123",
		"email": "rania@example.com",
		"exp":   time.Now().Add(-5 * time.Minute).Unix(),
	})
	signedExpired, _ := expiredTok.SignedString([]byte(cfg.SupabaseJWTSecret))
	reqExp := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	reqExp.Header.Set("Authorization", "Bearer "+signedExpired)
	recExp := httptest.NewRecorder()
	router.ServeHTTP(recExp, reqExp)
	if recExp.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for expired JWT, got %d", recExp.Code)
	}

	// 4. Rate limiter memblokir permintaan ke-6 (SEC-12)
	rl := middleware.NewRateLimiter(5, time.Hour)
	for i := 0; i < 5; i++ {
		if !rl.Allow("agent:keg-1") {
			t.Fatalf("expected attempt %d allowed", i+1)
		}
	}
	if rl.Allow("agent:keg-1") {
		t.Fatal("expected 6th agent run to be rate limited (429)")
	}
}
