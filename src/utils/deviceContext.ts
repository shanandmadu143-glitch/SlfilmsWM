import type { DeviceContextSnapshot } from '../types/builder';

export function buildLocalTimeSnapshot(): Pick<
  DeviceContextSnapshot,
  'dateTimeLabel' | 'dateIso' | 'timeLabel' | 'timeZone'
> {
  const now = new Date();
  let timeZone = 'Asia/Colombo';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Colombo';
  } catch {
    timeZone = 'Asia/Colombo';
  }

  const dateTimeLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const timeLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const dateIso = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  return {
    dateTimeLabel,
    dateIso,
    timeLabel,
    timeZone,
  };
}

const LOCATION_CACHE_TTL_MS = 180_000;

interface CachedGeoSnapshot {
  timestamp: number;
  latitude: number;
  longitude: number;
  locationLabel?: string;
  city?: string;
  country?: string;
}

let cachedGeoSnapshot: CachedGeoSnapshot | null = null;

export async function gatherLiveDeviceContext(
  includeLocation: boolean
): Promise<DeviceContextSnapshot> {
  const timeInfo = buildLocalTimeSnapshot();

  if (!includeLocation || typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      ...timeInfo,
      locationStatus: includeLocation ? 'unavailable' : 'skipped',
    };
  }

  if (cachedGeoSnapshot && Date.now() - cachedGeoSnapshot.timestamp < LOCATION_CACHE_TTL_MS) {
    return {
      ...timeInfo,
      latitude: cachedGeoSnapshot.latitude,
      longitude: cachedGeoSnapshot.longitude,
      locationLabel: cachedGeoSnapshot.locationLabel,
      city: cachedGeoSnapshot.city,
      country: cachedGeoSnapshot.country,
      locationStatus: 'granted',
    };
  }

  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 1000,
        maximumAge: 600_000,
      });
    });

    const latitude = Number(position.coords.latitude.toFixed(5));
    const longitude = Number(position.coords.longitude.toFixed(5));

    try {
      const res = await fetch(
        `/api/geocode?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`,
        { signal: AbortSignal.timeout(1000) }
      );
      if (res.ok) {
        const geo = (await res.json()) as {
          locationLabel?: string;
          city?: string;
          country?: string;
        };
        cachedGeoSnapshot = {
          timestamp: Date.now(),
          latitude,
          longitude,
          locationLabel: geo.locationLabel,
          city: geo.city,
          country: geo.country,
        };
        return {
          ...timeInfo,
          latitude,
          longitude,
          locationLabel: geo.locationLabel,
          city: geo.city,
          country: geo.country,
          locationStatus: 'granted',
        };
      }
    } catch {
      // fallback to coordinates only
    }

    cachedGeoSnapshot = {
      timestamp: Date.now(),
      latitude,
      longitude,
      locationLabel: `${latitude}, ${longitude}`,
    };

    return {
      ...timeInfo,
      latitude,
      longitude,
      locationLabel: `${latitude}, ${longitude}`,
      locationStatus: 'granted',
    };
  } catch (err) {
    const denied =
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 1;
    return {
      ...timeInfo,
      locationStatus: denied ? 'denied' : 'unavailable',
    };
  }
}
