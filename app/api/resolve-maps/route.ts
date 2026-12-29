import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_HOSTS = [
  'maps.app.goo.gl',
  'goo.gl',
  'www.google.com',
  'google.com',
  'maps.google.com',
];

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function extractCoordsFromText(input: string): { lat: number; lng: number } | null {
  if (!input) return null;
  let decoded = input;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    decoded = input;
  }

  // 1) @lat,lng
  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2) ?q=lat,lng or query=lat,lng or ll=lat,lng or center=lat,lng
  const qMatch = decoded.match(
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3) !3dLAT!4dLNG in Google Maps data URLs
  const d34Match = decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (d34Match) {
    const lat = Number(d34Match[1]);
    const lng = Number(d34Match[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4) Fallback coordinate pair inside URL/HTML
  const pairMatch = decoded.match(
    /\[null,null,(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})\]/
  );
  if (pairMatch) {
    const lat = Number(pairMatch[1]);
    const lng = Number(pairMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

function isAllowedMapsHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: string };
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json({ error: 'Missing url' }, { status: 400 });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return NextResponse.json({ error: 'Invalid URL' }, { status: 400 });
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return NextResponse.json({ error: 'Unsupported URL protocol' }, { status: 400 });
    }

    if (!isAllowedMapsHost(parsed.hostname)) {
      return NextResponse.json(
        { error: 'Unsupported Google Maps host' },
        { status: 400 }
      );
    }

    let coords = extractCoordsFromText(rawUrl);
    let finalUrl = rawUrl;

    if (!coords) {
      const response = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        cache: 'no-store',
      });

      finalUrl = response.url || rawUrl;
      coords = extractCoordsFromText(finalUrl);

      if (!coords) {
        const html = await response.text();
        coords = extractCoordsFromText(html.slice(0, 250_000));
      }
    }

    if (coords) {
      const canonicalUrl = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
      return NextResponse.json({
        url: canonicalUrl,
        resolvedUrl: finalUrl,
        coords,
      });
    }

    return NextResponse.json({
      url: finalUrl,
      resolvedUrl: finalUrl,
      coords: null,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to resolve Google Maps URL' },
      { status: 500 }
    );
  }
}