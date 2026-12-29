import { RequestError } from '@/lib/user-errors';

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid API response.');
  return value as Record<string, unknown>;
}
export function text(value: unknown): string { if (typeof value !== 'string') throw new Error('Invalid API response.'); return value; }
export function uint(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(value) || BigInt(value) >= BigInt(2) ** BigInt(256)) throw new Error('Invalid amount.');
  return BigInt(value);
}
export async function api(path: string, body?: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return (await timedApi(path, body, signal)).data;
}

export type ResponseClock = { serverMs: number; localMs: number };

export function responseClock(headers: Headers, elapsedMs: number): ResponseClock | undefined {
  const server = headers.get('X-Cadinal-Time-Ms');
  const processing = headers.get('X-Cadinal-Processing-Ms');
  // Older deployments have neither header. Keep the original local checks for them.
  if (server === null && processing === null) return undefined;
  const localMs = Date.now();
  const serverMs = Number(server);
  const processingMs = Number(processing);
  if (!server || !processing || !Number.isSafeInteger(serverMs) || !Number.isSafeInteger(processingMs)
    || !Number.isFinite(elapsedMs) || elapsedMs < 0 || processingMs < 0 || processingMs > elapsedMs + 5
    || Math.abs(serverMs - localMs) > 30_000) {
    throw new Error('Invalid response timing.');
  }
  // Conservatively charge the entire network round trip against the remaining lifetime.
  const transitMs = Math.max(0, Math.ceil(elapsedMs - processingMs));
  return { serverMs, localMs: localMs - transitMs };
}

export async function timedApi(path: string, body?: unknown, signal?: AbortSignal) {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) throw new Error('API is not configured. Set NEXT_PUBLIC_API_BASE_URL.');
  const timeout = AbortSignal.timeout(35_000);
  const started = performance.now();
  const response = await fetch(`${base.replace(/\/$/, '')}${path}`, { method: body === undefined ? 'GET' : 'POST',
    ...(body === undefined ? {} : {headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)}),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout, credentials: 'omit', cache: 'no-store' });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    throw new RequestError(code, response.status);
  }
  return { data: object(data), clock: responseClock(response.headers, performance.now() - started) };
}
