import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { LivePreviewFrame } from '@/components/portal/live-preview-frame';
import { shouldShowPreviewWatermark } from '@/components/preview-watermark';
import type { PublicEventResponse } from '@/types/public-event';
import { fetchAsClient } from '@/utils/client-session';
import '@/components/client-area/client-area.css';

export const metadata: Metadata = {
  title: 'Pratinjau Undangan | IRVITE',
  robots: { index: false, follow: false },
};

function Message({ title, text, href, label }: { title: string; text: string; href: string; label: string }) {
  return (
    <main className="ca">
      <div className="ca-main">
        <section className="ca-panel">
          <h1>{title}</h1>
          <p>{text}</p>
          {/* The portal shows this page in a frame; the link leaves it. */}
          <a href={href} target="_top" className="ca-btn ca-btn--primary">
            {label}
          </a>
        </section>
      </div>
    </main>
  );
}

/** The invitation as guests will see it, for its owner only. */
export default async function InvitationPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ templateId?: string }>;
}) {
  const { id } = await params;
  const { templateId } = await searchParams;
  const validTemplateId =
    typeof templateId === 'string' && /^[0-9a-f-]{36}$/i.test(templateId)
      ? templateId
      : null;
  const cookieStore = await cookies();
  const previewPath = validTemplateId
    ? `client/events/${encodeURIComponent(id)}/preview?templateId=${encodeURIComponent(validTemplateId)}`
    : `client/events/${encodeURIComponent(id)}/preview`;
  const answer = await fetchAsClient<PublicEventResponse>(
    cookieStore,
    previewPath,
  );
  if (answer.status === 401) {
    return (
      <Message
        title="Masuk dulu"
        text="Pratinjau hanya bisa dilihat pemilik undangan."
        href={`/undangan-saya/${encodeURIComponent(id)}`}
        label="Masuk"
      />
    );
  }
  if (answer.status === 404 || answer.status === 400) notFound();
  if (answer.status >= 400) {
    return (
      <Message
        title="Pratinjau belum bisa dimuat"
        text="Coba muat ulang halaman ini sebentar lagi."
        href={`/undangan-saya/${encodeURIComponent(id)}/pratinjau`}
        label="Muat ulang"
      />
    );
  }
  const { data } = answer;
  if (!data.template) {
    return (
      <Message
        title="Belum ada desain"
        text="Pilih desain dulu, lalu lihat hasilnya di sini."
        href={`/undangan-saya/${encodeURIComponent(id)}/tampilan`}
        label="Pilih desain"
      />
    );
  }
  // Rolling-deploy fallback: read isActivated from portal summary if API preview hasn't rolled out yet.
  let isActivated = typeof data.isActivated === 'boolean' ? data.isActivated : false;
  if (typeof data.isActivated !== 'boolean') {
    const summary = await fetchAsClient<{ isActivated?: boolean }>(
      cookieStore,
      `client/events/${encodeURIComponent(id)}`,
    );
    isActivated = summary.status < 400 && summary.data.isActivated === true;
  }
  const showWatermark = shouldShowPreviewWatermark({
    kind: 'owner-preview',
    isActivated,
  });
  return (
    <main>
      <LivePreviewFrame initialData={data} showWatermark={showWatermark} />
    </main>
  );
}
