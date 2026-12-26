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

  const isAdminRoute = pathname.startsWith('/admin');
  const isLoginRoute = pathname.startsWith('/login') || pathname.startsWith('/auth');

  if (!isAdminRoute) {
    return NextResponse.next();
  }

  // استخراج restaurantId من المسار /admin/[restaurantId]/... أو query
  const segments = pathname.split('/').filter(Boolean);
  const pathRestaurantId = segments[1] ?? '';
  const queryRestaurantId =
    searchParams.get('restaurantId') ?? searchParams.get('id') ?? '';
  const targetRestaurantId = pathRestaurantId || queryRestaurantId;

  // التحقق من انتهاء مهلة 10 دقائق من عدم النشاط
  const lastActivityRaw = req.cookies.get('aior_last_activity')?.value;
  const lastActivity = lastActivityRaw ? Number(lastActivityRaw) : NaN;
  const now = Date.now();

  if (Number.isFinite(lastActivity) && now - lastActivity > IDLE_TIMEOUT_MS) {
    const loginUrl = new URL('/login', req.url);
    loginUrl.searchParams.set('reason', 'idle_timeout');
    if (targetRestaurantId && UUID_REGEX.test(targetRestaurantId)) {
      loginUrl.searchParams.set('restaurantId', targetRestaurantId);
    }
    const res = NextResponse.redirect(loginUrl);
    clearAuthAndContextCookies(res);
    return res;
  }

  // منع الدخول لـ /admin بدون معرف مطعم صالح (باش ما يطيحش فـ limit(1) ويلخبط المطاعم)
  if (!targetRestaurantId || !UUID_REGEX.test(targetRestaurantId)) {
    const savedRestaurantId = req.cookies.get('aior_active_restaurant_id')?.value ?? '';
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

    if (!isLoginRoute) {
      return NextResponse.redirect(new URL('/login?reason=missing_restaurant', req.url));
    }
  }

  const response = NextResponse.next();

  // ربط الكوكي بالمطعم المطلوب فعلياً في الرابط (وليس مطعم عشوائي)
  if (targetRestaurantId && UUID_REGEX.test(targetRestaurantId)) {
    response.cookies.set('aior_active_restaurant_id', targetRestaurantId, {
      path: '/',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24,
    });
  }

  response.cookies.set('aior_last_activity', String(now), {
    path: '/',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24,
  });

  // منع الكاش ديال الصفحة باش refresh ما يرجعش بيانات مطعم قديم
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  return response;
}

export const config = {
  matcher: ['/admin/:path*'],
};