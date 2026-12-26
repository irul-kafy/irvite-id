import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { remainingSessionSeconds } from './utils/session-expiry';
import {
  isPreviewApiUnconfigured,
  PREVIEW_API_UNCONFIGURED_MESSAGE,
} from './utils/url';

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    if (isPreviewApiUnconfigured()) {
      return NextResponse.json(
        {
          message: PREVIEW_API_UNCONFIGURED_MESSAGE,
          error: PREVIEW_API_UNCONFIGURED_MESSAGE,
        },
        { status: 503 },
      );
    }
    return NextResponse.next();
  }

  // Static assets (like template thumbnails .webp/.png) under any path must never be intercepted
  const isStaticFile = /\.(webp|png|jpg|jpeg|svg|ico|css|js|woff|woff2)$/i.test(request.nextUrl.pathname);
  if (isStaticFile) {
    return NextResponse.next();
  }

  const token = request.cookies.get('auth_token')?.value;
  const hasSession = !!token && remainingSessionSeconds(token) > 0;
  const isLoginPage = request.nextUrl.pathname.startsWith('/login');

  // Protect /dashboard, /events, /events/[eventId]/*, /templates, /templates/*, /showcase, /showcase/*, /account, /account/*, /staff, /staff/*, /client-accounts, /client-accounts/*, /orders, /orders/*, /pricing, /pricing/*, /activity-logs, /activity-logs/*
  const isProtectedPath =
    request.nextUrl.pathname.startsWith('/dashboard') ||
    request.nextUrl.pathname.startsWith('/events') ||
    request.nextUrl.pathname.startsWith('/templates') ||
    request.nextUrl.pathname.startsWith('/showcase') ||
    request.nextUrl.pathname.startsWith('/account') ||
    request.nextUrl.pathname.startsWith('/staff') ||
    request.nextUrl.pathname.startsWith('/client-accounts') ||
    request.nextUrl.pathname.startsWith('/orders') ||
    request.nextUrl.pathname.startsWith('/pricing') ||
    request.nextUrl.pathname.startsWith('/activity-logs');

  if (isProtectedPath && !hasSession) {
    const response = NextResponse.redirect(new URL('/login', request.url));
    if (token) response.cookies.delete('auth_token');
    return response;
  }

  if (isLoginPage && hasSession) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Every /api route except the studio upload routes: Next buffers the request body of a
    // matched route in memory (10 MB proxyClientMaxBodySize). Those routes take up to 36 MB / ~151 MB
    // and do this proxy's /api work (the preview-unconfigured 503) themselves.
    '/api/:path((?!templates/package/?$|templates/[^/]+/assets/?$|events/[^/]+/design/assets/?$).*)?',
    '/dashboard/:path*',
    '/events/:path*',
    '/templates/:path*',
    '/showcase/:path*',
    '/account/:path*',
    '/staff/:path*',
    '/client-accounts/:path*',
    '/orders/:path*',
    '/pricing/:path*',
    '/activity-logs/:path*',
    '/login',
  ],
};
