import type { NextRequest } from 'next/server';
import { updateSession } from '@/data/supabase/middleware';

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    '/admin',
    '/admin/((?!login/?$).*)',
    '/appointments/:path*',
    '/cart/:path*',
    '/notifications/:path*',
    '/orders/:path*',
    '/profile/:path*',
    '/settings/:path*',
    '/checkout/:path*',
    '/register',
    '/verify-email',
    '/forgot-password',
    '/reset-password',
    '/verify-authenticator',
    '/auth/callback',
    '/auth/confirm',
    '/chat',
    '/api/admin/order-document',
    '/api/admin/crm/follow-ups',
    '/api/support-chat/messenger-image',
    {
      source: '/((?!login/?$|admin/login/?$|api/|_next/|.*\\.[^/]+$).*)',
      has: [{ type: 'header', key: 'next-action' }],
    },
  ],
};
