import { Container } from '@cloudflare/containers';

export interface Env {
  ASSETS: Fetcher;
  GO_CONTAINER: DurableObjectNamespace<GoContainer>;
  APP_ENV?: string;
  ALLOWED_ORIGINS?: string;
  DATABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_JWT_SECRET?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  OCR_WORKER_CONCURRENCY?: string;
}

/**
 * GoContainer mengelola siklus hidup container Go 1.27 pada Cloudflare Containers.
 * sleepAfter = "120s" menjaga container hangat saat sesi demo aktif tanpa biaya idle panjang.
 */
export class GoContainer extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = '120s';

  constructor(ctx: DurableObjectState<Record<string, never>>, env: Env) {
    super(ctx, env);
    this.envVars = {
      PORT: '8080',
      APP_ENV: env.APP_ENV || 'production',
      ALLOWED_ORIGINS: env.ALLOWED_ORIGINS || 'https://lpjin-app.workers.dev',
      DATABASE_URL: env.DATABASE_URL || '',
      SUPABASE_URL: env.SUPABASE_URL || '',
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY || '',
      SUPABASE_JWT_SECRET: env.SUPABASE_JWT_SECRET || '',
      DEEPSEEK_API_KEY: env.DEEPSEEK_API_KEY || '',
      DEEPSEEK_BASE_URL: env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      OCR_WORKER_CONCURRENCY: env.OCR_WORKER_CONCURRENCY || '4',
    };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Teruskan /api/v1/*, /healthz, dan /readyz secara streaming langsung ke Container Go (SSE-safe).
    if (
      url.pathname.startsWith('/api/v1/') ||
      url.pathname === '/healthz' ||
      url.pathname === '/readyz'
    ) {
      const id = env.GO_CONTAINER.idFromName('lpjin-primary');
      const stub = env.GO_CONTAINER.get(id);
      return stub.fetch(request);
    }

    // Layani React PWA + SPA fallback dari Cloudflare Workers Static Assets
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
