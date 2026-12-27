import { NextResponse, type NextRequest } from 'next/server';

const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 دقائق
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function clearAuthAndContextCookies(res: NextResponse) {
  const cookieNames = [
    'aior_active_restaurant_id',
    'aior_last_activity',
    'sb-access-token',
    'sb-refresh-token',
  ];

  for (const name of cookieNames) {
    res.cookies.set(name, '', { path: '/', maxAge: 0 });
  }
}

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

  const lastActivityRaw = req.cookies.get('aior_last_activity')?.value;
  const lastActivity = lastActivityRaw ? Number(lastActivityRaw) : NaN;
  const now = Date.now();

  if (Number.isFinite(lastActivity) && now - lastActivity > IDLE_TIMEOUT_MS) {
    const homeUrl = new URL('/', req.url);
    homeUrl.searchParams.set('reason', 'idle_timeout');
    if (targetRestaurantId && UUID_REGEX.test(targetRestaurantId)) {
      homeUrl.searchParams.set('restaurantId', targetRestaurantId);
    }
    const res = NextResponse.redirect(homeUrl);
    clearAuthAndContextCookies(res);
    return res;
  }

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
        maxAge: 60 * 60 * 24,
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
    maxAge: 60 * 60 * 24,
  });

  response.cookies.set('aior_last_activity', String(now), {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24,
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