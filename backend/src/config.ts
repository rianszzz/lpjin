export interface Config {
  port: number;
  appEnv: string;
  databaseUrl: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  supabaseJwtSecret: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekModel: string;
  allowedOrigins: string[];
  ocrWorkerConcurrency: number;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const port = Number.parseInt(env.PORT || "8080", 10);
  const concurrency = Number.parseInt(env.OCR_WORKER_CONCURRENCY || "4", 10);
  const originsRaw =
    env.ALLOWED_ORIGINS || "https://lpjin-app.pages.dev,http://localhost:5173";
  const allowedOrigins = originsRaw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    appEnv: env.APP_ENV || "development",
    databaseUrl: (env.DATABASE_URL || "").trim(),
    supabaseUrl: (env.SUPABASE_URL || "").trim().replace(/\/+$/, ""),
    supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
    supabaseJwtSecret: (env.SUPABASE_JWT_SECRET || "").trim(),
    deepseekApiKey: (env.DEEPSEEK_API_KEY || "").trim(),
    deepseekBaseUrl: (env.DEEPSEEK_BASE_URL || "https://api.zrouter.dev/v1")
      .trim()
      .replace(/\/+$/, ""),
    deepseekModel: (env.DEEPSEEK_MODEL || "deepseek-v4.1-flash").trim(),
    allowedOrigins,
    ocrWorkerConcurrency:
      Number.isFinite(concurrency) && concurrency >= 1 && concurrency <= 16
        ? concurrency
        : 4,
  };
}
