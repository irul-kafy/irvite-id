import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  getCanonicalInvitationOrigin,
  getInternalApiBaseUrl,
  isPreviewApiUnconfiguredError,
  PREVIEW_API_UNCONFIGURED_MESSAGE,
} from '@/utils/url';

export type SystemCheckStatus = 'pass' | 'warn' | 'fail';

export interface SystemCheckResult {
  label: string;
  category: 'Infrastruktur' | 'Modul Admin' | 'Web Publik & Preview';
  ok: boolean;
  status: SystemCheckStatus;
  httpStatus?: number;
  latencyMs?: number;
  target?: string;
  detail: string;
}

interface ProbeOutcome {
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  body: unknown;
  errorMessage?: string;
}

async function probeEndpoint(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 10000,
): Promise<ProbeOutcome> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const text = await res.text().catch(() => '');
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    return {
      ok: res.ok,
      httpStatus: res.status,
      latencyMs,
      body,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      body: null,
      errorMessage: err instanceof Error ? err.message : 'Koneksi gagal',
    };
  }
}

function formatFailureDetail(prefix: string, outcome: ProbeOutcome): string {
  if (outcome.httpStatus) {
    const msg =
      typeof outcome.body === 'object' &&
      outcome.body !== null &&
      'message' in outcome.body &&
      typeof (outcome.body as { message?: unknown }).message === 'string'
        ? ` — ${(outcome.body as { message: string }).message}`
        : '';
    return `${prefix} (HTTP ${outcome.httpStatus}${msg}).`;
  }
  return `${prefix} (${outcome.errorMessage || 'tidak dapat dijangkau'}).`;
}

export async function GET() {
  const token = (await cookies()).get('auth_token')?.value;
  const json = (body: unknown, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store' },
    });
  if (!token) return json({ message: 'Unauthorized' }, 401);

  try {
    const base = getInternalApiBaseUrl();
    const authHeaders = { Authorization: `Bearer ${token}` };

    const meStart = Date.now();
    const me = await fetch(base + '/api/v1/auth/me', {
      headers: authHeaders,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    const meLatency = Date.now() - meStart;

    if (me.status === 401) {
      const response = json({ message: 'Unauthorized' }, 401);
      response.cookies.delete('auth_token');
      return response;
    }
    if (!me.ok) return json({ message: 'Authentication service unavailable' }, 503);
    const user = await me.json();
    if (user.role !== 'SUPER_ADMIN') return json({ message: 'Forbidden' }, 403);

    const invitationOrigin = getCanonicalInvitationOrigin();

    const [
      healthOutcome,
      dbOutcome,
      ordersOutcome,
      eventsOutcome,
      templatesOutcome,
      showcaseOutcome,
      storiesOutcome,
      pricingOutcome,
      publicUndanganOutcome,
      previewTemplateOutcome,
    ] = await Promise.all([
      probeEndpoint(`${base}/health`),
      probeEndpoint(`${base}/health/db`),
      probeEndpoint(`${base}/api/v1/orders?limit=10`, authHeaders),
      probeEndpoint(`${base}/api/v1/events?limit=1`, authHeaders),
      probeEndpoint(`${base}/api/v1/templates`, authHeaders),
      probeEndpoint(`${base}/api/v1/showcase/hero`, authHeaders),
      probeEndpoint(`${base}/api/v1/showcase/stories`, authHeaders),
      probeEndpoint(`${base}/api/v1/orders/public/pricing-config`),
      probeEndpoint(`${invitationOrigin}/undangan`),
      probeEndpoint(`${invitationOrigin}/preview/template`),
    ]);

    const dbBody = dbOutcome.body as { status?: string } | null;
    const dbOk = dbOutcome.ok && dbBody?.status === 'ok';

    const ordersList =
      ordersOutcome.body &&
      typeof ordersOutcome.body === 'object' &&
      Array.isArray((ordersOutcome.body as { data?: unknown[] }).data)
        ? ((ordersOutcome.body as { data: Array<{ event?: unknown }> }).data)
        : [];
    const orphanedOrdersCount = ordersList.filter((o) => !o?.event).length;
    const ordersStatus: SystemCheckStatus = !ordersOutcome.ok
      ? 'fail'
      : orphanedOrdersCount > 0
        ? 'warn'
        : 'pass';

    const showcaseOk = showcaseOutcome.ok && storiesOutcome.ok;

    const checks: SystemCheckResult[] = [
      {
        label: 'Sesi admin',
        category: 'Infrastruktur',
        ok: true,
        status: 'pass',
        httpStatus: me.status,
        latencyMs: meLatency,
        detail: 'Token dan role SUPER_ADMIN terverifikasi oleh API IRVITE.',
      },
      {
        label: 'API',
        category: 'Infrastruktur',
        ok: healthOutcome.ok,
        status: healthOutcome.ok ? 'pass' : 'fail',
        httpStatus: healthOutcome.httpStatus,
        latencyMs: healthOutcome.latencyMs,
        detail: healthOutcome.ok
          ? 'Backend merespons pemeriksaan kesehatan.'
          : formatFailureDetail('Backend gagal merespons pemeriksaan kesehatan', healthOutcome),
      },
      {
        label: 'Database',
        category: 'Infrastruktur',
        ok: dbOk,
        status: dbOk ? 'pass' : 'fail',
        httpStatus: dbOutcome.httpStatus,
        latencyMs: dbOutcome.latencyMs,
        detail: dbOk
          ? 'Koneksi database PostgreSQL berhasil.'
          : formatFailureDetail('Koneksi database belum berhasil', dbOutcome),
      },
      {
        label: 'Pesanan (/orders)',
        category: 'Modul Admin',
        ok: ordersStatus === 'pass',
        status: ordersStatus,
        httpStatus: ordersOutcome.httpStatus,
        latencyMs: ordersOutcome.latencyMs,
        detail: !ordersOutcome.ok
          ? formatFailureDetail('Endpoint daftar pesanan gagal dimuat', ordersOutcome)
          : orphanedOrdersCount > 0
            ? `Endpoint normal, tetapi ditemukan ${orphanedOrdersCount} pesanan tanpa relasi event.`
            : `Endpoint daftar pesanan normal (${ordersList.length} sampel diperiksa).`,
      },
      {
        label: 'Events (/events)',
        category: 'Modul Admin',
        ok: eventsOutcome.ok,
        status: eventsOutcome.ok ? 'pass' : 'fail',
        httpStatus: eventsOutcome.httpStatus,
        latencyMs: eventsOutcome.latencyMs,
        detail: eventsOutcome.ok
          ? 'Query daftar event berjalan normal.'
          : formatFailureDetail('Endpoint daftar event gagal dimuat', eventsOutcome),
      },
      {
        label: 'Templates Katalog (/templates)',
        category: 'Modul Admin',
        ok: templatesOutcome.ok,
        status: templatesOutcome.ok ? 'pass' : 'fail',
        httpStatus: templatesOutcome.httpStatus,
        latencyMs: templatesOutcome.latencyMs,
        detail: templatesOutcome.ok
          ? 'Daftar template studio & katalog dapat diakses.'
          : formatFailureDetail('Endpoint katalog template bermasalah', templatesOutcome),
      },
      {
        label: 'Showcase & Stories (/showcase)',
        category: 'Modul Admin',
        ok: showcaseOk,
        status: showcaseOk ? 'pass' : 'fail',
        httpStatus: !showcaseOutcome.ok ? showcaseOutcome.httpStatus : storiesOutcome.httpStatus,
        latencyMs: Math.max(showcaseOutcome.latencyMs, storiesOutcome.latencyMs),
        detail: showcaseOk
          ? 'Data showcase dan ulasan klien termuat normal.'
          : !showcaseOutcome.ok
            ? formatFailureDetail('Endpoint showcase gagal dimuat', showcaseOutcome)
            : formatFailureDetail('Endpoint stories gagal dimuat', storiesOutcome),
      },
      {
        label: 'Master Pricing (/pricing)',
        category: 'Modul Admin',
        ok: pricingOutcome.ok,
        status: pricingOutcome.ok ? 'pass' : 'fail',
        httpStatus: pricingOutcome.httpStatus,
        latencyMs: pricingOutcome.latencyMs,
        detail: pricingOutcome.ok
          ? 'Konfigurasi tarif & katalog paket aktif merespons normal.'
          : formatFailureDetail('Endpoint konfigurasi harga gagal dimuat', pricingOutcome),
      },
      {
        label: 'Web Publik (/undangan)',
        category: 'Web Publik & Preview',
        ok: publicUndanganOutcome.ok,
        status: publicUndanganOutcome.ok ? 'pass' : 'fail',
        httpStatus: publicUndanganOutcome.httpStatus,
        latencyMs: publicUndanganOutcome.latencyMs,
        target: `${invitationOrigin}/undangan`,
        detail: publicUndanganOutcome.ok
          ? 'Halaman utama katalog & pemesanan publik dapat diakses.'
          : formatFailureDetail('Halaman publik /undangan gagal diakses', publicUndanganOutcome),
      },
      {
        label: 'Live Preview Template (/preview/template)',
        category: 'Web Publik & Preview',
        ok: previewTemplateOutcome.ok,
        status: previewTemplateOutcome.ok ? 'pass' : 'fail',
        httpStatus: previewTemplateOutcome.httpStatus,
        latencyMs: previewTemplateOutcome.latencyMs,
        target: `${invitationOrigin}/preview/template`,
        detail: previewTemplateOutcome.ok
          ? 'Frame pratinjau langsung Template Studio merespons normal.'
          : formatFailureDetail('Frame pratinjau Template Studio bermasalah', previewTemplateOutcome),
      },
    ];

    return json({ checks });
  } catch (error: unknown) {
    if (isPreviewApiUnconfiguredError(error)) {
      return json(
        {
          message: PREVIEW_API_UNCONFIGURED_MESSAGE,
          error: PREVIEW_API_UNCONFIGURED_MESSAGE,
        },
        503,
      );
    }
    return json({ message: 'Service unavailable' }, 503);
  }
}
