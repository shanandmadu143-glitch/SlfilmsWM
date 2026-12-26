/**
 * Automatic network / fetch timeout retry helper.
 * Retries transient network/fetch/timeout failures up to 2 times by default
 * (initial attempt + 2 automatic retries) with short backoff delays.
 */

export const MAX_NETWORK_RETRIES = 2;
export const DEFAULT_NETWORK_RETRY_DELAYS_MS = [550, 1200] as const;

export const SIMPLE_NETWORK_ERROR_SI =
  'අන්තර්ජාල සම්බන්ධතාවය පරීක්ෂා කරන්න. ස්වයංක්‍රීයව 2 වතාවක් උත්සාහ කළත් සම්බන්ධ වීමට නොහැකි වුණා. Wi-Fi හෝ Mobile Data සක්‍රිය දැයි බලා "නැවත උත්සාහ කරන්න" බොත්තම ඔබන්න.';

export const SIMPLE_NETWORK_ERROR_EN =
  'Could not connect after 2 automatic retries. Please check your Wi-Fi or mobile data connection and tap Retry.';

const RETRYABLE_NETWORK_MSG_RX =
  /failed to fetch|networkerror|network\s*error|network\s*request\s*failed|load failed|fetch failed|timeout|timed\s*out|etimedout|econnreset|econnrefused|err_internet|err_network|err_connection|socket hang up/i;

/**
 * Returns true when an error represents a transient network or fetch timeout failure
 * that should be retried automatically. Never retries explicit caller cancellations.
 */
export function isRetryableNetworkError(err: unknown, callerSignal?: AbortSignal): boolean {
  if (callerSignal?.aborted) return false;
  if (!err) return false;

  if (typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name || '');
    if (name === 'TimeoutError') return true;
    // Internal timeout AbortError (caller did not abort) is retryable
    if (name === 'AbortError' && callerSignal && !callerSignal.aborted) {
      return true;
    }
    if (name === 'AbortError') return false;
  }

  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';

  if (RETRYABLE_NETWORK_MSG_RX.test(msg)) return true;

  // Browser fetch throws TypeError on offline/DNS/CORS-network disconnects
  if (err instanceof TypeError) return true;

  return false;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface FetchWithRetryOptions {
  maxRetries?: number;
  delaysMs?: readonly number[];
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  onRetry?: (retryNumber: number, maxRetries: number, error: unknown) => void;
}

/**
 * Executes `fetch` with automatic retries on network/fetch timeout errors.
 * Defaults to 2 automatic retries (3 total attempts). Respects caller AbortSignal immediately.
 */
export async function fetchWithNetworkRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  options?: FetchWithRetryOptions
): Promise<Response> {
  const maxRetries = Math.max(0, options?.maxRetries ?? MAX_NETWORK_RETRIES);
  const delays = options?.delaysMs ?? DEFAULT_NETWORK_RETRY_DELAYS_MS;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const callerSignal = init?.signal ?? undefined;
  const timeoutMs = options?.timeoutMs;

  let attempt = 0;
  while (true) {
    if (callerSignal?.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let attemptController: AbortController | null = null;
    let onCallerAbort: (() => void) | null = null;
    let requestSignal = callerSignal;

    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      attemptController = new AbortController();
      requestSignal = attemptController.signal;
      if (callerSignal) {
        onCallerAbort = () => attemptController?.abort(callerSignal.reason);
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
      timeoutId = setTimeout(() => {
        attemptController?.abort(new DOMException('Request timed out.', 'TimeoutError'));
      }, timeoutMs);
    }

    try {
      const response = await fetchImpl(input, {
        ...init,
        ...(requestSignal ? { signal: requestSignal } : {}),
      });
      return response;
    } catch (err) {
      const normalizedErr =
        attemptController?.signal.aborted &&
        !callerSignal?.aborted &&
        attemptController.signal.reason instanceof DOMException
          ? attemptController.signal.reason
          : err;

      if (attempt < maxRetries && isRetryableNetworkError(normalizedErr, callerSignal)) {
        attempt += 1;
        options?.onRetry?.(attempt, maxRetries, normalizedErr);
        const delayMs = delays[Math.min(attempt - 1, delays.length - 1)] ?? 500;
        await waitWithSignal(delayMs, callerSignal);
        continue;
      }
      throw normalizedErr;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      if (callerSignal && onCallerAbort) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  }
}
