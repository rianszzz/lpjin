package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                 string
	AppEnv               string
	AllowedOrigins       []string
	DatabaseURL          string
	SupabaseURL          string
	SupabaseServiceKey   string
	SupabaseJWTSecret    string
	SupabaseJWKSURL      string
	DeepSeekAPIKey       string
	DeepSeekBaseURL      string
	OCRWorkerConcurrency int
}

func Load() (*Config, error) {
	cfg := &Config{
		Port:                 getEnvDefault("PORT", "8080"),
		AppEnv:               getEnvDefault("APP_ENV", "development"),
		AllowedOrigins:       splitCSV(getEnvDefault("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:8787")),
		DatabaseURL:          strings.TrimSpace(os.Getenv("DATABASE_URL")),
		SupabaseURL:          strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/"),
		SupabaseServiceKey:   strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		SupabaseJWTSecret:    strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET")),
		SupabaseJWKSURL:      strings.TrimSpace(os.Getenv("SUPABASE_JWKS_URL")),
		DeepSeekAPIKey:       strings.TrimSpace(os.Getenv("DEEPSEEK_API_KEY")),
		DeepSeekBaseURL:      strings.TrimRight(getEnvDefault("DEEPSEEK_BASE_URL", "https://api.deepseek.com"), "/"),
		OCRWorkerConcurrency: getEnvInt("OCR_WORKER_CONCURRENCY", 4),
	}

	if cfg.OCRWorkerConcurrency < 1 || cfg.OCRWorkerConcurrency > 16 {
		cfg.OCRWorkerConcurrency = 4
	}

	if cfg.AppEnv == "production" {
		missing := []string{}
		if cfg.DatabaseURL == "" {
			missing = append(missing, "DATABASE_URL")
		}
		if cfg.SupabaseURL == "" {
			missing = append(missing, "SUPABASE_URL")
		}
		if cfg.SupabaseServiceKey == "" {
			missing = append(missing, "SUPABASE_SERVICE_ROLE_KEY")
		}
		if cfg.SupabaseJWTSecret == "" && cfg.SupabaseJWKSURL == "" {
			missing = append(missing, "SUPABASE_JWT_SECRET atau SUPABASE_JWKS_URL")
		}
		if len(missing) > 0 {
			return nil, fmt.Errorf("konfigurasi produksi belum lengkap: %s", strings.Join(missing, ", "))
		}
	}

	return cfg, nil
}

func getEnvDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return v
}

func splitCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
