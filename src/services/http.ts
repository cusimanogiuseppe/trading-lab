export class DataError extends Error {
  constructor(message: string, readonly retryable = false) { super(message); }
}

export async function getJson(url: string, source: string, timeoutMs = 12000): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new DataError(`${source} non raggiungibile: controlla la connessione o eventuali blocchi del browser.`, true);
  }
  try {
    return { status: res.status, body: await res.json() };
  } catch {
    throw new DataError(`${source}: risposta non valida (HTTP ${res.status}).`, res.status >= 500);
  }
}
