import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import { remainingSessionSeconds } from '@/utils/session-expiry';
import {
  getInternalApiBaseUrl,
  isPreviewApiUnconfiguredError,
  PREVIEW_API_UNCONFIGURED_MESSAGE,
} from '@/utils/url';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return NextResponse.json(
        { message: 'Unsupported Media Type' },
        { status: 415 },
      );
    }

    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const internalUrl = getInternalApiBaseUrl();

    const res = await fetch(`${internalUrl}/api/v1/auth/account`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    const data = await res
      .json()
      .catch(() => ({ message: 'Gagal memproses respons server.' }));

    if (!res.ok) {
      const msg = Array.isArray(data?.message)
        ? data.message.join(', ')
        : data?.message || 'Gagal memperbarui pengaturan akun.';

      // Only clear auth_token if the JWT session itself is unauthorized, NOT when currentPassword input was wrong
      if (
        res.status === 401 &&
        msg !== 'Kata sandi saat ini tidak sesuai.'
      ) {
        const unauthorized = NextResponse.json(
          { message: 'Sesi Anda telah berakhir. Silakan login kembali.' },
          { status: 401 },
        );
        unauthorized.cookies.delete('auth_token');
        return unauthorized;
      }

      return NextResponse.json(
        { message: msg },
        { status: res.status === 401 ? 400 : res.status },
      );
    }

    const { accessToken, user } = data as {
      accessToken?: string;
      user?: { id: string; email: string; role: string };
    };

    const response = NextResponse.json({
      user,
      message: 'Pengaturan akun Super Admin berhasil diperbarui.',
    });

    const maxAge =
      typeof accessToken === 'string' ? remainingSessionSeconds(accessToken) : 0;
    if (accessToken && maxAge > 0) {
      response.cookies.set({
        name: 'auth_token',
        value: accessToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge,
      });
    }

    return response;
  } catch (error: unknown) {
    if (isPreviewApiUnconfiguredError(error)) {
      return NextResponse.json(
        {
          message: PREVIEW_API_UNCONFIGURED_MESSAGE,
          error: PREVIEW_API_UNCONFIGURED_MESSAGE,
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { message: 'Gagal memperbarui pengaturan akun Super Admin.' },
      { status: 500 },
    );
  }
}
