import { NextRequest, NextResponse } from 'next/server';
import {
  extractCoordsFromMapsUrl,
  isAllowedGoogleMapsUrl,
  isValidLatLng,
} from '@/lib/googleMaps';

export function buildCanonicalMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

function extractCoordsFromHtml(html: string) {
  if (!html) return null;

  // Patterns commonly found in Google Maps redirect/place HTML pages
  const patterns: RegExp[] = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /\[null,null,(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)\]/,
    /"lat"\s*:\s*(-?\d{1,2}\.\d+)\s*,\s*"lng"\s*:\s*(-?\d{1,3}\.\d+)/,
  ];

  for (const re of patterns) {
    const match = html.match(re);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (isValidLatLng(lat, lng)) {
        return { lat, lng };
      }
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: unknown };
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl || !isAllowedGoogleMapsUrl(rawUrl)) {
      return NextResponse.json(
        { error: 'Invalid or unsupported Google Maps URL' },
        { status: 400 }
      );
    }

    const directCoords = extractCoordsFromMapsUrl(rawUrl);
    if (directCoords) {
      return NextResponse.json({
        lat: directCoords.lat,
        lng: directCoords.lng,
        resolvedUrl: rawUrl,
        canonicalUrl: buildCanonicalMapsUrl(directCoords.lat, directCoords.lng),
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
          Accept: 'text/html,application/xhtml+xml,*/*',
        },
      });

      const finalUrl = response.url || rawUrl;
      let coords = extractCoordsFromMapsUrl(finalUrl);

      if (!coords) {
        const html = await response.text().catch(() => '');
        coords = extractCoordsFromHtml(html);
      }

      if (!coords) {
        return NextResponse.json(
          {
            lat: null,
            lng: null,
            resolvedUrl: finalUrl,
            canonicalUrl: null,
          },
          { status: 200 }
        );
      }

      return NextResponse.json({
        lat: coords.lat,
        lng: coords.lng,
        resolvedUrl: finalUrl,
        canonicalUrl: buildCanonicalMapsUrl(coords.lat, coords.lng),
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return NextResponse.json(
      {
        lat: null,
        lng: null,
        canonicalUrl: null,
        error: 'Timed out resolving Google Maps URL',
      },
      { status: 200 }
    );
  }
}