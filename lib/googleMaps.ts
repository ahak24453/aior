export interface LatLng {
  lat: number;
  lng: number;
}

export type ParsedCoords = LatLng;

const ALLOWED_GOOGLE_MAPS_HOSTS = new Set([
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.app.goo.gl',
  'goo.gl',
]);

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function isAllowedGoogleMapsUrl(
  rawUrl: string | null | undefined
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_GOOGLE_MAPS_HOSTS.has(host) || host.endsWith('.google.com')
    );
  } catch {
    return false;
  }
}

export function buildCanonicalMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function extractCoordsFromMapsUrl(
  rawUrl: string | null | undefined
): ParsedCoords | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  try {
    candidates.push(decodeURIComponent(trimmed));
  } catch {
    // ignore invalid percent-encoding
  }

  const patterns: RegExp[] = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|center|destination|sll)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /\/place\/[^/]+\/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
  ];

  for (const text of candidates) {
    for (const re of patterns) {
      const match = text.match(re);
      if (match) {
        const lat = Number(match[1]);
        const lng = Number(match[2]);
        if (isValidLatLng(lat, lng)) {
          return { lat, lng };
        }
      }
    }
  }

  return null;
}

export const extractCoordsFromGoogleMapsUrl = extractCoordsFromMapsUrl;

export async function resolveGoogleMapsCoords(
  rawUrl: string | null | undefined
): Promise<ParsedCoords | null> {
  const direct = extractCoordsFromMapsUrl(rawUrl);
  if (direct) return direct;
  if (!rawUrl || !rawUrl.trim()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch('/api/resolve-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl.trim() }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      lat?: number;
      lng?: number;
      resolvedUrl?: string;
    };
    if (typeof data.lat === 'number' && typeof data.lng === 'number') {
      if (isValidLatLng(data.lat, data.lng)) {
        return { lat: data.lat, lng: data.lng };
      }
    }
    return extractCoordsFromMapsUrl(data.resolvedUrl);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function normalizeGoogleMapsUrlToCoordsLink(
  rawUrl: string | null | undefined
): Promise<{
  url: string;
  coords: ParsedCoords | null;
  converted: boolean;
}> {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { url: '', coords: null, converted: false };
  }

  const direct = extractCoordsFromMapsUrl(trimmed);
  if (direct) {
    return {
      url: buildCanonicalMapsUrl(direct.lat, direct.lng),
      coords: direct,
      converted: true,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch('/api/resolve-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { url: trimmed, coords: null, converted: false };
    }

    const data = (await res.json()) as {
      lat?: number | null;
      lng?: number | null;
      canonicalUrl?: string | null;
      resolvedUrl?: string | null;
    };

    if (
      typeof data.lat === 'number' &&
      typeof data.lng === 'number' &&
      isValidLatLng(data.lat, data.lng)
    ) {
      return {
        url: data.canonicalUrl || buildCanonicalMapsUrl(data.lat, data.lng),
        coords: { lat: data.lat, lng: data.lng },
        converted: true,
      };
    }

    const fallbackCoords = extractCoordsFromMapsUrl(data.resolvedUrl);
    if (fallbackCoords) {
      return {
        url: buildCanonicalMapsUrl(fallbackCoords.lat, fallbackCoords.lng),
        coords: fallbackCoords,
        converted: true,
      };
    }

    return { url: trimmed, coords: null, converted: false };
  } catch {
    return { url: trimmed, coords: null, converted: false };
  } finally {
    clearTimeout(timer);
  }
}

export function haversineDistanceMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}