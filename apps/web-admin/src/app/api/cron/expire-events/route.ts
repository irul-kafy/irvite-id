import { NextResponse } from 'next/server';
import { getInternalApiBaseUrl } from '@/utils/url';
import { checkCronRequest } from '@/utils/cron-secret';

async function handleExpireCron(request: Request) {
  try {
    const check = checkCronRequest(process.env, request.headers);
    if (!check.ok) {
      return NextResponse.json(
        {
          message:
            check.status === 503
              ? 'Cron belum dikonfigurasi.'
              : 'Unauthorized: Invalid cron secret',
        },
        { status: check.status },
      );
    }
    const configuredSecret = check.secret;

    const internalUrl = getInternalApiBaseUrl();
    const res = await fetch(`${internalUrl}/orders/cron/expire-events`, {
      method: 'POST',
      headers: {
        'x-cron-secret': configuredSecret,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return NextResponse.json(
        { message: data.message || 'Error executing expire-events cron' },
        { status: res.status },
      );
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { message: 'Internal Server Error' },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handleExpireCron(request);
}

export async function POST(request: Request) {
  return handleExpireCron(request);
}

