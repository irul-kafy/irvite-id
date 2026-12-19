import { getInternalApiBaseUrl } from '@/utils/url';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isValidAdminOrigin } from '@/utils/origin';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  context: { params: Promise<{ templateId: string; assetId: string }> },
) {
  try {
    if (!isValidAdminOrigin(request)) {
      return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
    }
    const { templateId: id, assetId } = await context.params;
    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(assetId)) {
      return NextResponse.json({ message: 'Invalid ID' }, { status: 400 });
    }
    const token = (await cookies()).get('auth_token')?.value;
    if (!token) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const internalUrl = getInternalApiBaseUrl();
    const response = await fetch(`${internalUrl}/templates/${id}/assets/${assetId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({ message: 'Invalid API response' }));
    if (response.status === 401) {
      const unauthorized = NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
      unauthorized.cookies.delete('auth_token');
      return unauthorized;
    }
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json({ message: 'Failed to delete asset' }, { status: 500 });
  }
}
