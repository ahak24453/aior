export interface LatLng {
  lat: number;
  lng: number;
}

export type ParsedCoords = LatLng;

const ALLOWED_HOSTS = [
  'maps.app.goo.gl',
  'goo.gl',
  'www.google.com',
  'google.com',
  'maps.google.com',
];

export function isAllowedGoogleMapsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    return ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export function extractCoordsFromMapsUrl(rawUrl: string): LatLng | null {
  if (!rawUrl) return null;
  let decoded = rawUrl;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    decoded = rawUrl;
  }

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }

  const qMatch = decoded.match(
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }

  const d34Match = decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (d34Match) {
    const lat = Number(d34Match[1]);
    const lng = Number(d34Match[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }

  return null;
}

export async function normalizeGoogleMapsUrlToCoordsLink(
  rawUrl: string
): Promise<{ url: string; coords: LatLng | null }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { url: '', coords: null };

  const localCoords = extractCoordsFromMapsUrl(trimmed);
  if (localCoords) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${localCoords.lat},${localCoords.lng}`,
      coords: localCoords,
    };
  }

  try {
    const res = await fetch('/api/resolve-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    });
    if (!res.ok) return { url: trimmed, coords: null };
    const data = (await res.json()) as {
      url?: string;
      coords?: LatLng | null;
    };
    const coords = data.coords ?? extractCoordsFromMapsUrl(data.url || '');
    const finalUrl = coords
      ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
      : data.url || trimmed;
    return { url: finalUrl, coords };
  } catch {
    return { url: trimmed, coords: null };
  }
}

export async function resolveGoogleMapsCoords(
  rawUrl: string
): Promise<LatLng | null> {
  const { coords } = await normalizeGoogleMapsUrlToCoordsLink(rawUrl);
  return coords;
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