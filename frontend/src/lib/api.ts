const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    formData?: FormData;
    idempotent?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.idempotent) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body,
  });

  if (res.status === 401) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sesi Anda telah berakhir. Silakan masuk kembali.');
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const errObj = json?.error;
    throw new ApiError(
      res.status,
      errObj?.code || 'INTERNAL_ERROR',
      errObj?.message || `Permintaan gagal (HTTP ${res.status})`,
      errObj?.details,
    );
  }
  return json.data as T;
}

export function subscribeAgentRunEvents(
  runId: string,
  token: string,
  onEvent: (eventName: string, payload: Record<string, unknown>) => void,
  onFallbackChange?: (usingPolling: boolean) => void,
): () => void {
  let closed = false;
  let pollTimer: number | null = null;
  const url = `${API_BASE}/agent/runs/${encodeURIComponent(runId)}/events?access_token=${encodeURIComponent(token)}`;
  const es = new EventSource(url);

  const eventNames = ['run.started', 'tool.started', 'tool.completed', 'tool.failed', 'gate.waiting', 'run.completed'];
  for (const name of eventNames) {
    es.addEventListener(name, (ev) => {
      try {
        onEvent(name, JSON.parse((ev as MessageEvent).data));
      } catch {
        // ignore malformed chunk
      }
    });
  }

  es.onerror = () => {
    if (closed) return;
    onFallbackChange?.(true);
    if (pollTimer === null) {
      pollTimer = window.setInterval(async () => {
        try {
          const data = await apiFetch<{ sesi: { status: string; tahap_aktif?: string } }>(`/agent/runs/${runId}`, { token });
          if (data.sesi.status === 'waiting_gate' || data.sesi.status === 'completed') {
            onEvent('gate.waiting', { status_kegiatan: data.sesi.tahap_aktif });
          }
        } catch {
          // keep polling gently every 3s
        }
      }, 3000);
    }
  };

  es.onopen = () => {
    onFallbackChange?.(false);
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  return () => {
    closed = true;
    es.close();
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
    }
  };
}
