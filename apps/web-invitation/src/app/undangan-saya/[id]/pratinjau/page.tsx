import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { RenderTheme } from '@/renderers/registry';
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
export default async function InvitationPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const answer = await fetchAsClient<PublicEventResponse>(
    await cookies(),
    `client/events/${encodeURIComponent(id)}/preview`,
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
  return (
    <main>
      <RenderTheme themeCode={data.template.themeCode} data={data} uniqueCode="" mode="PUBLIC" />
    </main>
  );
}
