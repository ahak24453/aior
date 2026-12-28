import { NextResponse, type NextRequest } from 'next/server';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;

  if (!pathname.startsWith('/admin')) {
    return NextResponse.next();
  }

  const segments = pathname.split('/').filter(Boolean);
  const pathRestaurantId = segments[1] ?? '';
  const queryRestaurantId =
    searchParams.get('restaurantId') ?? searchParams.get('id') ?? '';
  const targetRestaurantId = pathRestaurantId || queryRestaurantId;
  const now = Date.now();

  if (!targetRestaurantId || !UUID_REGEX.test(targetRestaurantId)) {
    const savedRestaurantId =
      req.cookies.get('aior_active_restaurant_id')?.value ?? '';
    if (savedRestaurantId && UUID_REGEX.test(savedRestaurantId)) {
      const fixedUrl = new URL(req.url);
      if (!pathRestaurantId) {
        fixedUrl.pathname = `/admin/${savedRestaurantId}`;
      }
      const res = NextResponse.redirect(fixedUrl);
      res.cookies.set('aior_last_activity', String(now), {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    const homeUrl = new URL('/', req.url);
    homeUrl.searchParams.set('reason', 'missing_restaurant');
    return NextResponse.redirect(homeUrl);
  }

  const response = NextResponse.next();

  response.cookies.set('aior_active_restaurant_id', targetRestaurantId, {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
  });

  response.cookies.set('aior_last_activity', String(now), {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
  });

  response.headers.set(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, private'
  );

  return response;
}

export const config = {
  matcher: ['/admin/:path*'],
};