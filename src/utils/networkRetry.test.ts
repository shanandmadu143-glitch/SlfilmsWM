import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchWithNetworkRetry,
  isRetryableNetworkError,
  MAX_NETWORK_RETRIES,
} from './networkRetry';

test('isRetryableNetworkError detects network and timeout failures and ignores user aborts', () => {
  assert.equal(isRetryableNetworkError(new TypeError('Failed to fetch')), true);
  assert.equal(isRetryableNetworkError(new Error('Network request failed')), true);
  assert.equal(isRetryableNetworkError(new Error('Request timed out')), true);
  assert.equal(isRetryableNetworkError(new DOMException('Timed out', 'TimeoutError')), true);

  const abortedController = new AbortController();
  abortedController.abort();
  assert.equal(
    isRetryableNetworkError(new DOMException('Aborted', 'AbortError'), abortedController.signal),
    false
  );
  assert.equal(isRetryableNetworkError(new Error('Invalid JSON payload')), false);
});

test('fetchWithNetworkRetry retries automatically up to 2 times and succeeds on 3rd attempt', async () => {
  let calls = 0;
  const retries: number[] = [];

  const mockFetch: typeof fetch = async () => {
    calls += 1;
    if (calls < 3) {
      throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await fetchWithNetworkRetry('/api/test', undefined, {
    fetchImpl: mockFetch,
    delaysMs: [5, 5],
    onRetry: (retryNum) => retries.push(retryNum),
  });

  assert.equal(res.status, 200);
  assert.equal(calls, 1 + MAX_NETWORK_RETRIES);
  assert.deepEqual(retries, [1, 2]);
});

test('fetchWithNetworkRetry stops after 2 automatic retries on persistent network failure', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    throw new Error('Request timeout');
  };

  await assert.rejects(
    () =>
      fetchWithNetworkRetry('/api/fail', undefined, {
        fetchImpl: mockFetch,
        delaysMs: [5, 5],
      }),
    /timeout/i
  );
  assert.equal(calls, 3);
});

test('fetchWithNetworkRetry does not retry when caller aborts', async () => {
  let calls = 0;
  const controller = new AbortController();

  const mockFetch: typeof fetch = async () => {
    calls += 1;
    controller.abort();
    throw new DOMException('The operation was aborted.', 'AbortError');
  };

  await assert.rejects(
    () =>
      fetchWithNetworkRetry('/api/abort', { signal: controller.signal }, {
        fetchImpl: mockFetch,
        delaysMs: [5, 5],
      }),
    { name: 'AbortError' }
  );
  assert.equal(calls, 1);
});

test('fetchWithNetworkRetry returns HTTP error responses directly without retrying', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: 'bad request' }), { status: 400 });
  };

  const res = await fetchWithNetworkRetry('/api/bad', undefined, {
    fetchImpl: mockFetch,
    delaysMs: [5, 5],
  });
  assert.equal(res.status, 400);
  assert.equal(calls, 1);
});
