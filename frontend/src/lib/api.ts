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

const SSE_EVENT_NAMES = new Set([
  'run.started',
  'tool.started',
  'tool.completed',
  'tool.failed',
  'gate.waiting',
  'run.completed',
]);

export function subscribeAgentRunEvents(
  runId: string,
  token: string,
  onEvent: (eventName: string, payload: Record<string, unknown>) => void,
  onFallbackChange?: (usingPolling: boolean) => void,
): () => void {
  let closed = false;
  let pollTimer: number | null = null;
  const controller = new AbortController();
  const url = `${API_BASE}/agent/runs/${encodeURIComponent(runId)}/events`;

  const startPolling = () => {
    if (closed) return;
    onFallbackChange?.(true);
    if (pollTimer !== null) return;
    pollTimer = window.setInterval(async () => {
      try {
        const data = await apiFetch<{ sesi: { status: string; tahap_aktif?: string } }>(
          `/agent/runs/${encodeURIComponent(runId)}`,
          { token },
        );
        if (data.sesi.status === 'waiting_gate' || data.sesi.status === 'completed') {
          onEvent('gate.waiting', { status_kegiatan: data.sesi.tahap_aktif });
        }
      } catch {
        // keep polling gently every 3s
      }
    }, 3000);
  };

  const dispatchBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (!rawLine || rawLine.startsWith(':')) continue;
      if (rawLine.startsWith('event:')) {
        eventName = rawLine.slice(6).trim();
      } else if (rawLine.startsWith('data:')) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (!SSE_EVENT_NAMES.has(eventName) || dataLines.length === 0) return;
    try {
      onEvent(eventName, JSON.parse(dataLines.join('\n')) as Record<string, unknown>);
    } catch {
      // ignore malformed chunk
    }
  };

  void (async () => {
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        startPolling();
        return;
      }
      onFallbackChange?.(false);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          if (part.trim()) dispatchBlock(part);
        }
      }
      if (!closed && buffer.trim()) {
        dispatchBlock(buffer);
      }
      if (!closed) {
        startPolling();
      }
    } catch {
      if (!closed) startPolling();
    }
  })();

  return () => {
    closed = true;
    controller.abort();
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
    }
  };
}
