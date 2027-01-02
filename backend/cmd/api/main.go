package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"lpjin/backend/internal/ai"
	"lpjin/backend/internal/config"
	"lpjin/backend/internal/handler"
	"lpjin/backend/internal/orchestrator"
	"lpjin/backend/internal/repo"
	"lpjin/backend/internal/service"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("config_load_failed", "error", err.Error())
		os.Exit(1)
	}

	ctx := context.Background()
	var pool *pgxpool.Pool
	if cfg.DatabaseURL != "" {
		pool, err = repo.NewPool(ctx, cfg.DatabaseURL)
		if err != nil {
			logger.Error("db_pool_init_failed", "error", err.Error())
			os.Exit(1)
		}
		defer pool.Close()
	} else {
		logger.Warn("db_url_empty_dev_mode", "msg", "DATABASE_URL kosong; /readyz akan mengembalikan 503 sampai DB dikonfigurasi.")
	}

	pgRepo := repo.NewPostgresRepo(pool)
	storage := repo.NewSupabaseStorage(cfg.SupabaseURL, cfg.SupabaseServiceKey)
	if cfg.DeepSeekAPIKey == "" {
		logger.Warn("deepseek_api_key_empty", "msg", "DEEPSEEK_API_KEY kosong; ekstraksi otomatis akan jatuh ke jalur Isi Manual sampai API key diisi.")
	}
	aiClient := ai.NewDeepSeekClient(cfg.DeepSeekAPIKey, cfg.DeepSeekBaseURL)
	orch := orchestrator.New(pgRepo, storage, aiClient, logger, cfg.OCRWorkerConcurrency)
	svc := service.New(pgRepo, storage, orch)

	if pool != nil {
		orch.ResumeStuckJobs(ctx)
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler.NewRouter(cfg, svc, logger),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		logger.Info("lpjin_api_started", "port", cfg.Port, "env", cfg.AppEnv)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("http_server_failed", "error", err.Error())
			os.Exit(1)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	logger.Info("lpjin_api_shutting_down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	orch.Wait()
	logger.Info("lpjin_api_stopped")
}
