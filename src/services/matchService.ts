import { fetchWithNetworkRetry } from '../utils/networkRetry';
import type { LiveMatchFeedData } from '../utils/matchHelpers';

export async function fetchLiveCricketMatches(params: {
  query?: string;
  force?: boolean;
  signal?: AbortSignal;
}): Promise<LiveMatchFeedData> {
  const qs = new URLSearchParams();
  if (params.query?.trim()) qs.set('q', params.query.trim());
  if (params.force) qs.set('force', '1');

  const res = await fetchWithNetworkRetry(
    `/api/matches/live${qs.toString() ? `?${qs.toString()}` : ''}`,
    {
      method: 'GET',
      signal: params.signal,
    },
    {
      maxRetries: 2,
      timeoutMs: 14_000,
    }
  );

  if (!res.ok) {
    throw new Error(`Live match API returned HTTP ${res.status}`);
  }

  return (await res.json()) as LiveMatchFeedData;
}
