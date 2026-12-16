import { NextRequest, NextResponse } from 'next/server';
import { extractCoordsFromGoogleMapsUrl } from '@/lib/googleMaps';

const ALLOWED_HOSTS = new Set([
  'maps.google.com',
  'www.google.com',
  'google.com',
  'maps.app.goo.gl',
  'goo.gl',
]);

function isAllowedMapsUrl(input: string): boolean {
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    return (
      ALLOWED_HOSTS.has(parsed.hostname.toLowerCase()) ||
      parsed.hostname.toLowerCase().endsWith('.google.com')
    );
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: unknown };
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl || !isAllowedMapsUrl(rawUrl)) {
      return NextResponse.json(
        { error: 'Invalid or unsupported Google Maps URL' },
        { status: 400 }
      );
    }

    const directCoords = extractCoordsFromGoogleMapsUrl(rawUrl);
    if (directCoords) {
      return NextResponse.json({
        ...directCoords,
        resolvedUrl: rawUrl,
      });
    }

    const response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });

    const finalUrl = response.url || rawUrl;
    const coords = extractCoordsFromGoogleMapsUrl(finalUrl);

    return NextResponse.json({
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      resolvedUrl: finalUrl,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to resolve Google Maps URL' },
      { status: 500 }
    );
  }
}