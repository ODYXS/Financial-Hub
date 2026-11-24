// Upstream fetch with one jittered retry on 429/5xx, plus the sanitized error type providers throw.

// Only ProviderError messages may reach a client: they never contain URLs, keys or upstream bodies.
export class ProviderError extends Error {}

const RETRY_BASE_MS = 250; // retry waits 250-500 ms
const ATTEMPT_TIMEOUT_MS = 4000; // worst case total: 2 x 4 s + 0.5 s

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const retryable = (status: number) => status === 429 || status >= 500;

export const fetchWithRetry = async (url: string, init: RequestInit = {}): Promise<Response> => {
  const attempt = async () => {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS) });
    } catch {
      throw new ProviderError('network error or timeout');
    }
  };
  const first = await attempt();
  if (!retryable(first.status)) return first;
  await first.body?.cancel();
  await sleep(RETRY_BASE_MS + Math.random() * RETRY_BASE_MS);
  return attempt();
};

export const fetchText = async (url: string, init: RequestInit = {}): Promise<string> => {
  const res = await fetchWithRetry(url, init);
  if (!res.ok) throw new ProviderError(`HTTP ${res.status}`);
  return res.text();
};

// One POST of a JSON body, no retry: the Ask AI chain moves on to the next provider instead. The caller's signal carries the timeout.
export const postJson = async (url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<unknown> => {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch {
    throw new ProviderError('network error or timeout');
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new ProviderError(`HTTP ${res.status}`);
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError('invalid JSON or timeout');
  }
};

export const fetchJson = async (url: string, init: RequestInit = {}): Promise<unknown> => {
  const text = await fetchText(url, init);
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError('invalid JSON');
  }
};
