import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import {
  getInternalApiBaseUrl,
  isPreviewApiUnconfiguredError,
  PREVIEW_API_UNCONFIGURED_MESSAGE,
} from '@/utils/url';

export async function POST(request: Request) {
  try {
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    const internalUrl = getInternalApiBaseUrl();
    const res = await fetch(`${internalUrl}/showcase/hero/reset`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (res.status === 401) {
      const response = NextResponse.json(
        { message: 'Unauthorized' },
        { status: 401 },
      );
      response.cookies.delete('auth_token');
      return response;
    }

    const data = await res
      .json()
      .catch(() => ({ message: 'Gagal memproses respons reset' }));

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    return NextResponse.json(data);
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
      { message: 'Gagal mengembalikan Showcase ke standar awal' },
      { status: 500 },
    );
  }
}
