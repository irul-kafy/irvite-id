import React from 'react';
import Link from 'next/link';
import { getCatalogTemplates } from '@/catalog';
import { orderDetailLine, orderStatusLabel, type ClientOrder } from '../client-orders';
import { DraftDeleteButton } from '../draft-delete-button';
import {
  draftHref,
  invitationStatus,
  longDate,
  type ClientDraftItem,
  type ClientEventItem,
  type InvitationStatus,
  type MyInvitations,
} from './my-invitations';

interface MyInvitationsViewProps {
  state: MyInvitations | { phase: 'loading' };
  onSignIn: () => void;
  onRetry: () => void;
  onDeleteDraft: (id: string) => Promise<boolean>;
}

function StatusPill({ status }: { status: InvitationStatus }) {
  return <span className={`ca-pill ca-pill--${status.tone}`}>{status.label}</span>;
}

function OrderLine({ order }: { order: ClientOrder }) {
  return (
    <p className="ca-card__note">
      {order.referenceCode} · {orderDetailLine(order)}
    </p>
  );
}

function findDesignThumb(templateName: string | null): string | null {
  if (!templateName) return null;
  const lower = templateName.trim().toLowerCase();
  const match = getCatalogTemplates().find(
    (t) => t.displayName.toLowerCase() === lower || t.slug.toLowerCase() === lower || t.themeCode.toLowerCase() === lower,
  );
  return match?.thumbnailPath ?? null;
}

function InvitationCard({ item }: { item: ClientEventItem }) {
  const thumb = findDesignThumb(item.templateName);
  const status = invitationStatus(item);
  return (
    <li className="pub-und">
      <div className="pub-und__phone">
        {thumb ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={thumb} alt={item.templateName ?? item.title} loading="lazy" decoding="async" />
        ) : (
          <div className="pub-und__placeholder" aria-hidden="true" />
        )}
      </div>
      <div className="pub-und__body">
        <div className="pub-und__top">
          <h2>{item.title}</h2>
          <StatusPill status={status} />
        </div>
        <p className="pub-und__meta">
          {[longDate(item.eventDate), item.templateName ?? (item.hasStudioDesign ? 'Desain Studio' : null)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {item.order ? <OrderLine order={item.order} /> : null}
        {item.isLive && item.activeUntil ? (
          <p className="ca-card__note">Aktif sampai {longDate(item.activeUntil)}</p>
        ) : null}
        <div className="pub-und__actions">
          {item.canOpenStudio && item.hasStudioDesign ? (
            <>
              <Link href={`/undangan-saya/${item.id}/studio`} className="pub-btn pub-btn--primary">
                Lanjutkan di Studio
              </Link>
              <Link href={`/undangan-saya/${item.id}`} className="pub-btn">
                Dasbor
              </Link>
            </>
          ) : (
            <>
              <Link href={`/undangan-saya/${item.id}`} className="pub-btn pub-btn--primary">
                Lanjutkan
              </Link>
              {item.canOpenStudio ? (
                <Link href={`/undangan-saya/${item.id}/studio`} className="pub-btn">
                  Buka Studio
                </Link>
              ) : null}
            </>
          )}
          {/* Plain links: both pages live outside this area and load their own data */}
          {item.managePath ? (
            <a href={item.managePath} className="pub-btn">
              Kelola tamu
            </a>
          ) : null}
          {item.isLive ? (
            <a href={`/e/${item.slug}`} target="_blank" rel="noopener" className="pub-btn">
              Buka undangan
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function DraftRow({ draft, onDelete }: { draft: ClientDraftItem; onDelete: () => Promise<boolean> }) {
  return (
    <li className="ca-row">
      <div className="ca-row__text">
        <strong>{draft.title}</strong>
        <span>Diubah {longDate(draft.updatedAt)}</span>
      </div>
      <div className="ca-row__actions">
        <Link href={draftHref(draft)} className="ca-btn ca-btn--small">
          Lanjutkan
        </Link>
        <DraftDeleteButton title={draft.title} onDelete={onDelete} />
      </div>
    </li>
  );
}

export function MyInvitationsView({ state, onSignIn, onRetry, onDeleteDraft }: MyInvitationsViewProps) {
  if (state.phase === 'loading') {
    return (
      <p className="ca-panel" role="status">
        Memuat undangan…
      </p>
    );
  }
  if (state.phase === 'signed-out') {
    return (
      <section className="ca-panel">
        <h2>Masuk untuk melihat undangan Anda</h2>
        <p>Undangan, tamu, dan pesanan Anda tersimpan di akun. Mendaftar gratis.</p>
        <button type="button" className="ca-btn ca-btn--primary" onClick={onSignIn}>
          Masuk / Daftar
        </button>
      </section>
    );
  }
  if (state.phase === 'failed') {
    return (
      <section className="ca-panel" role="alert">
        <h2>Undangan belum bisa dimuat</h2>
        <p>Periksa koneksi internet Anda, lalu coba lagi.</p>
        <button type="button" className="ca-btn ca-btn--primary" onClick={onRetry}>
          Coba lagi
        </button>
      </section>
    );
  }

  const { events, orphanOrders, drafts } = state;
  return (
    <>
      {events.length > 0 ? (
        <ul className="ca-list">
          {events.map((item) => (
            <InvitationCard key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <section className="ca-panel">
          <h2>Belum ada undangan</h2>
          <p>Isi nama dan tanggal, pilih desain, lalu lengkapi isinya. Gratis sampai Anda mengaktifkannya.</p>
          <Link href="/undangan-saya/baru" className="ca-btn ca-btn--primary">
            Buat undangan
          </Link>
        </section>
      )}

      {drafts === null ? (
        <p className="ca-error" role="alert">
          Simpanan template belum bisa dimuat. Muat ulang halaman ini.
        </p>
      ) : drafts.length > 0 ? (
        <section className="ca-section">
          <h2>Draft template</h2>
          <p>Isian yang Anda simpan dari template. Buka untuk melanjutkannya.</p>
          <ul className="ca-rows">
            {drafts.map((draft) => (
              <DraftRow key={draft.id} draft={draft} onDelete={() => onDeleteDraft(draft.id)} />
            ))}
          </ul>
        </section>
      ) : null}

      {orphanOrders.length > 0 ? (
        <section className="ca-section">
          <h2>Pesanan lain</h2>
          <p>Undangan dari pesanan ini sudah tidak ada.</p>
          <ul className="ca-rows">
            {orphanOrders.map((order) => (
              <li key={order.referenceCode} className="ca-row">
                <div className="ca-row__text">
                  <strong>{order.referenceCode}</strong>
                  <span>{orderDetailLine(order)}</span>
                </div>
                <span className="ca-pill ca-pill--off">{orderStatusLabel(order.status)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
