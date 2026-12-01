import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';
import {
  getInternalApiBaseUrl,
  isPreviewApiUnconfiguredError,
  PREVIEW_API_UNCONFIGURED_MESSAGE,
} from '@/utils/url';

const MAX_UPLOAD_REQUEST_BYTES = Math.round(2.5 * 1024 * 1024);
const MAX_IMAGE_FILE_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }

    const contentLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_REQUEST_BYTES) {
      return NextResponse.json(
        { message: 'Ukuran gambar melebihi batas maksimal 2 MB' },
        { status: 413 },
      );
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { message: 'Unsupported Media Type' },
        { status: 415 },
      );
    }

    const token = (await cookies()).get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { message: 'Data multipart tidak valid' },
        { status: 400 },
      );
    }

    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { message: 'File gambar wajib dipilih' },
        { status: 400 },
      );
    }

    if (file.size > MAX_IMAGE_FILE_BYTES) {
      return NextResponse.json(
        { message: 'Ukuran gambar melebihi batas maksimal 2 MB' },
        { status: 413 },
      );
    }

    const upstream = new FormData();
    upstream.append('file', file, file.name);

    const internalUrl = getInternalApiBaseUrl();
    const res = await fetch(`${internalUrl}/showcase/hero/assets`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: upstream,
      signal: AbortSignal.timeout(30000),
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
      .catch(() => ({ message: 'Gagal mengunggah gambar showcase' }));

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    return NextResponse.json(data, { status: 201 });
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
      { message: 'Gagal mengunggah gambar showcase' },
      { status: 500 },
    );
  }
}
