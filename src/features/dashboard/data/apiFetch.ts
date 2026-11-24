// Thin fetch for our own /api routes: timeout, caller abort, typed JSON, plain error messages.
export const apiFetch = async <T>(path: string, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> => {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 10000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const res = await fetch(path, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Request failed (${res.status}).`);
  return (await res.json()) as T;
};
