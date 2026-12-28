'use client';

function IconArchive() {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="3" width="16" height="4" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4 7v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7" stroke="currentColor" strokeWidth="1.6" />
      <line x1="8" y1="11" x2="12" y2="11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 5h12M8 5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2M6 5v11a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="9" y1="9" x2="9" y2="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="11" y1="9" x2="11" y2="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

import { useState, useEffect, use } from 'react';
import { createPortal } from 'react-dom';
import { useRouter, useSearchParams } from 'next/navigation';
import { getPublicAvailabilityState } from '@/utils/event-availability';
import { buildWhatsAppShareUrl } from '@/utils/whatsapp-share';
import { TemplateContentEditor } from './components/template-content-editor';
import { MediaManager } from './components/media-manager';
import { EventDesignTab } from './components/event-design-tab';
import { EventPreviewTab } from './components/event-preview-tab';
import { QrisStandeeDisplay } from './components/qris-standee-display';
import { WishesModerationTab } from './components/wishes-moderation-tab';
import { ClientOwnerCard } from './components/client-owner-card';
import { FamilyScannerCard } from './components/family-scanner-card';
import type { ClientContact } from '../../client-accounts/client-accounts';

type EventTab = 'overview' | 'design' | 'content' | 'media' | 'qris' | 'wishes' | 'preview';

interface InvitationStatsSummary {
  totalInvitations: number;
  totalEverOpened: number;
  openRatePercent: number;
  rsvpRatePercent: number;
  pendingCount: number;
  sentCount: number;
  openedCount: number;
  rsvpYesCount: number;
  rsvpNoCount: number;
  totalPaxConfirmed: number;
  unopenedCount: number;
}

interface UnopenedGuestItem {
  invitationId: string;
  guestId: string;
  guestName: string;
  phoneNumber: string | null;
  category: string | null;
  uniqueCode: string;
  status: string;
  createdAt: string;
  canonicalUrl?: string | null;
}

interface InvitationStatsData {
  summary: InvitationStatsSummary;
  unopenedGuests: UnopenedGuestItem[];
  recentlyOpened: Array<{
    invitationId: string;
    guestName: string;
    uniqueCode: string;
    openCount: number;
    firstOpenedAt: string | null;
    lastOpenedAt: string | null;
    status: string;
    canonicalUrl?: string | null;
  }>;
}

interface EventData {
  id: string;
  userId: string;
  templateId?: string | null;
  usesOwnDesign?: boolean;
  title: string;
  slug: string;
  canonicalUrl?: string | null;
  clientPortalUrl?: string | null;
  clientKey?: string | null;
  description?: string | null;
  eventDate: string;
  locationDetails?: string | null;
  content?: Record<string, unknown> | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  qrCheckInEnabled?: boolean;
  familyScannerEnabled?: boolean;
  familyScannerOpenedAt?: string | null;
  familyScannerClosedAt?: string | null;
  familyScannerUpdatedBy?: { id: string; email: string } | null;
  order?: {
    id: string;
    referenceCode?: string | null;
    packageCode?: string | null;
    priceAmount?: number | null;
    status?: string | null;
  } | null;
  user?: {
    id: string;
    email: string;
    role: string;
  } | null;
  clientAccount?: ClientContact | null;
}

interface SupervisorOption {
  id: string;
  email: string;
  role: string;
}

interface TemplateData {
  id: string;
  name: string;
  themeCode?: string;
}

function IconArrowLeft() {
  return (
    <svg className="btn-icon" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M16 10H4M9 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="4" width="14" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M3 8h14M7 2v3M13 2v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconLocation() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M10 18C10 18 4 12.5 4 8a6 6 0 1 1 12 0c0 4.5-6 10-6 10z" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <circle cx="10" cy="8" r="2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="8" cy="6" r="3" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2 18c0-3.314 2.686-6 6-6s6 2.686 6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M14 3.5c1.5.5 2.5 1.8 2.5 3.5s-1 3-2.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M18 18c0-2.5-1.5-4.5-4-5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconEnvelope() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="4" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="M3 6l7 5 7-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconScan() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M2 6V4.5A1.5 1.5 0 0 1 3.5 3H5M15 3h1.5A1.5 1.5 0 0 1 18 4.5V6M2 14v1.5A1.5 1.5 0 0 0 3.5 17H5M15 17h1.5A1.5 1.5 0 0 0 18 15.5V14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="4" y1="10" x2="16" y2="10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function IconStaff() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="10" cy="7" r="4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4 17c0-3.314 2.686-6 6-6s6 2.686 6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M15 10l2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconEdit() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M13.5 3.5l3 3L6 17H3v-3L13.5 3.5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

function IconDocument() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 3h8l4 4v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 3v4h4M7 9h6M7 13h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconPhoto() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="7.5" cy="7.5" r="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M17 13l-4-4-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconEye() {
  return (
    <svg width="22" height="22" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M1 10s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="10" cy="10" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export default function EventDetailPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { eventId } = use(params);

  const [event, setEvent] = useState<EventData | null>(null);
  const [templateName, setTemplateName] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [permanentDeleting, setPermanentDeleting] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [invitationStats, setInvitationStats] = useState<InvitationStatsData | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [copiedLinkCode, setCopiedLinkCode] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [canManageDesign, setCanManageDesign] = useState(false);
  const [supervisors, setSupervisors] = useState<SupervisorOption[]>([]);
  const [selectedSupervisorId, setSelectedSupervisorId] = useState('');
  const [savingSupervisor, setSavingSupervisor] = useState(false);
  const [supervisorFeedback, setSupervisorFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Pure URL-derived activeTab without state cascade
  const tabParam = searchParams.get('tab');
  const activeTab: EventTab =
    (tabParam === 'design' && canManageDesign) ||
      tabParam === 'content' ||
      tabParam === 'media' ||
      tabParam === 'qris' ||
      tabParam === 'wishes' ||
      tabParam === 'preview'
      ? tabParam
      : 'overview';

  useEffect(() => {
    const fetchEventData = async () => {
      try {
        const res = await fetch(`/api/events/${eventId}`);
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || 'Gagal memuat data event');
        }
        const data = await res.json();
        setEvent(data);
        setSelectedSupervisorId(data.userId || data.user?.id || '');

        // Check if current actor is SUPER_ADMIN & load available supervisors
        try {
          const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
          if (meRes.ok) {
            const meData = await meRes.json().catch(() => null);
            setCanManageDesign(['SUPER_ADMIN', 'ADMIN'].includes(meData?.user?.role));
            if (meData?.user?.role === 'SUPER_ADMIN') {
              setIsSuperAdmin(true);
              const supRes = await fetch('/api/staff/supervisors', { cache: 'no-store' });
              if (supRes.ok) {
                const supData = await supRes.json().catch(() => null);
                setSupervisors(supData?.data || []);
              }
            }
          }
        } catch {
          // Non-blocking
        }

        // Fetch template details if templateId is set
        if (data.templateId) {
          try {
            const tplRes = await fetch(`/api/templates/${data.templateId}`);
            if (tplRes.ok) {
              const tplData: TemplateData = await tplRes.json();
              setTemplateName(tplData.name);
            }
          } catch {
            // Non-blocking
          }
        }

        // Fetch invitation funnel & open tracking statistics
        try {
          setLoadingStats(true);
          const statsRes = await fetch(`/api/events/${eventId}/invitations/stats`);
          if (statsRes.ok) {
            const statsData = await statsRes.json();
            setInvitationStats(statsData);
          }
        } catch {
          // Non-blocking
        } finally {
          setLoadingStats(false);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
      } finally {
        setLoading(false);
      }
    };

    void fetchEventData();
  }, [eventId, router]);

  const handlePublishEvent = async () => {
    if (!confirm('Publikasikan acara ini? Setelah dipublikasikan, tautan publik (/e/:slug) dan tautan undangan personal (/i/:code) dapat dibuka oleh tamu.')) {
      return;
    }
    setPublishing(true);
    try {
      const res = await fetch(`/api/events/${eventId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PUBLISHED' }),
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal mempublikasikan acara');
      }
      setEvent((prev) => (prev ? { ...prev, status: 'PUBLISHED' } : null));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mempublikasikan acara');
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublishEvent = async () => {
    if (!confirm('Kembalikan acara ke status DRAFT? Akses publik dan undangan personal tamu akan ditutup sementara.')) {
      return;
    }
    setPublishing(true);
    try {
      const res = await fetch(`/api/events/${eventId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DRAFT' }),
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal mengubah status acara');
      }
      setEvent((prev) => (prev ? { ...prev, status: 'DRAFT' } : null));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengubah status acara');
    } finally {
      setPublishing(false);
    }
  };


  const handleArchiveEvent = async () => {
    if (!confirm('Apakah Anda yakin ingin mengarsipkan acara ini? Undangan publik dan tautan personal tidak akan dapat diakses lagi, namun seluruh data historis tamu, undangan, kehadiran, dan media tetap tersimpan.')) {
      return;
    }
    setArchiving(true);
    try {
      const res = await fetch(`/api/events/${eventId}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal mengarsipkan acara');
      }
      setEvent((prev) => prev ? { ...prev, status: 'ARCHIVED' } : null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengarsipkan acara');
    } finally {
      setArchiving(false);
    }
  };

  const handleRestoreEvent = async () => {
    if (!confirm('Apakah Anda yakin ingin memulihkan acara ini? Status akan dikembalikan ke DRAFT.')) {
      return;
    }
    setRestoring(true);
    try {
      const res = await fetch(`/api/events/${eventId}/restore`, {
        method: 'POST',
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal memulihkan acara');
      }
      setEvent((prev) => prev ? { ...prev, status: 'DRAFT' } : null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal memulihkan acara');
    } finally {
      setRestoring(false);
    }
  };

  const handlePermanentDelete = async () => {
    if (!event) return;
    if (confirmationInput.trim() !== 'DELETE' && confirmationInput.trim() !== event.title) {
      return;
    }
    setPermanentDeleting(true);
    setDeleteModalError('');
    try {
      const res = await fetch(`/api/events/${eventId}/permanent`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal menghapus acara secara permanen');
      }
      setShowDeleteModal(false);
      router.push('/events');
    } catch (err: unknown) {
      setDeleteModalError(err instanceof Error ? err.message : 'Gagal menghapus acara secara permanen');
    } finally {
      setPermanentDeleting(false);
    }
  };

  const handleTabChange = (tab: EventTab) => {
    router.replace(`/events/${eventId}?tab=${tab}`, { scroll: false });
  };

  const handleSaveSupervisor = async () => {
    if (!selectedSupervisorId || !event) return;
    setSavingSupervisor(true);
    setSupervisorFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/supervisor`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: selectedSupervisorId }),
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Gagal menyimpan penugasan Supervisor');
      }
      setEvent((prev) =>
        prev
          ? {
            ...prev,
            userId: data.userId || selectedSupervisorId,
            user: data.user || prev.user,
          }
          : null,
      );
      setSupervisorFeedback({
        type: 'success',
        message: `Penanggung jawab acara berhasil diperbarui ke ${data.user?.email || 'akun terpilih'}.`,
      });
    } catch (err: unknown) {
      setSupervisorFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memperbarui Supervisor acara',
      });
    } finally {
      setSavingSupervisor(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="card-body flex-center gap-2" style={{ padding: '3rem' }}>
          <span className="spinner" style={{ width: 20, height: 20 }} />
          <span className="text-sm text-muted">Memuat data acara...</span>
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="card">
        <div className="card-body" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
            Data Acara Tidak Ditemukan
          </h2>
          <p className="text-sm text-muted" style={{ maxWidth: '400px', margin: '0 auto 1.5rem auto' }}>
            {error || 'Acara yang Anda cari tidak tersedia atau Anda tidak memiliki hak akses.'}
          </p>
          <button
            type="button"
            onClick={() => router.push('/events')}
            className="btn btn-secondary btn-sm"
          >
            &larr; Kembali ke Daftar Acara
          </button>
        </div>
      </div>
    );
  }

  const availability = getPublicAvailabilityState(event.status, event.eventDate);
  const isQrCheckInEnabled =
    event.qrCheckInEnabled !== undefined
      ? event.qrCheckInEnabled
      : event.order?.packageCode !== 'SACRED';
  const formattedDate = new Date(event.eventDate).toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div>
      {/* Top Breadcrumb & Actions Bar */}
      <div className="flex-between mb-4" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
        <div className="flex-center gap-3" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => router.push('/events')}
            className="btn btn-secondary btn-sm flex-center gap-1"
            title="Kembali ke Daftar Acara"
          >
            <IconArrowLeft />
            <span>Kembali</span>
          </button>
          <div>
            <div className="flex-center gap-2" style={{ flexWrap: 'wrap' }}>
              <h1 className="page-title" style={{ margin: 0, fontSize: '1.375rem', wordBreak: 'break-word' }}>
                {event.title}
              </h1>
              <span className={`badge ${event.status === 'PUBLISHED' ? 'badge--success' : event.status === 'ARCHIVED' ? 'badge--danger' : 'badge--warning'}`}>
                {event.status}
              </span>
            </div>
          </div>
        </div>

        <div className="flex-center gap-2" style={{ flexWrap: 'wrap' }}>
          {event.status === 'DRAFT' && (
            <button
              type="button"
              onClick={handlePublishEvent}
              disabled={publishing || archiving}
              className="btn btn-primary btn-sm flex-center gap-1"
              id="btn-publish-event"
            >
              <span>{publishing ? 'Mempublikasikan...' : 'Publikasikan Acara'}</span>
            </button>
          )}

          {event.status === 'PUBLISHED' && (
            <button
              type="button"
              onClick={handleUnpublishEvent}
              disabled={publishing || archiving}
              className="btn btn-secondary btn-sm flex-center gap-1"
              id="btn-unpublish-event"
              title="Kembalikan ke status DRAFT untuk menutup akses sementara"
            >
              <span>{publishing ? 'Menyimpan...' : 'Jadikan Draft'}</span>
            </button>
          )}

          {event.status !== 'ARCHIVED' && (
            <button
              type="button"
              onClick={() => router.push(`/events/${event.id}/edit`)}
              className="btn btn-secondary btn-sm flex-center gap-1"
              id="btn-edit-event"
            >
              <IconEdit />
              <span>Edit Detail Acara</span>
            </button>
          )}

          {event.status !== 'ARCHIVED' && (
            <button
              type="button"
              onClick={handleArchiveEvent}
              disabled={archiving}
              className="btn btn-secondary btn-sm flex-center gap-1"
              id="btn-archive-event"
              style={{ color: 'var(--status-danger, #dc2626)', borderColor: 'rgba(220,38,38,0.2)' }}
            >
              <IconArchive />
              <span>{archiving ? 'Mengarsipkan...' : 'Arsipkan Acara'}</span>
            </button>
          )}

          {event.status === 'ARCHIVED' && (
            <>
              <button
                type="button"
                onClick={handleRestoreEvent}
                disabled={restoring || permanentDeleting}
                className="btn btn-primary btn-sm flex-center gap-1"
                id="btn-restore-event"
              >
                <span>{restoring ? 'Memulihkan...' : 'Pulihkan Acara'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmationInput('');
                  setDeleteModalError('');
                  setShowDeleteModal(true);
                }}
                disabled={restoring || permanentDeleting}
                className="btn btn-danger btn-sm flex-center gap-1"
                id="btn-permanent-delete-event"
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: '1px solid #b91c1c',
                }}
              >
                <IconTrash />
                <span>Hapus Permanen</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Segmented Sub-Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '1px solid var(--admin-border)',
          marginBottom: '1.5rem',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: '0.25rem',
        }}
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`btn btn-sm ${activeTab === 'overview' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('overview')}
          id="tab-overview-btn"
        >
          Ringkasan
        </button>
        {canManageDesign && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'design'}
            className={`btn btn-sm ${activeTab === 'design' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => handleTabChange('design')}
            id="tab-design-btn"
          >
            Desain
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'content'}
          className={`btn btn-sm ${activeTab === 'content' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('content')}
          id="tab-content-btn"
        >
          Konten Template
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'media'}
          className={`btn btn-sm ${activeTab === 'media' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('media')}
          id="tab-media-btn"
        >
          Media Template
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'qris'}
          className={`btn btn-sm ${activeTab === 'qris' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('qris')}
          id="tab-qris-btn"
        >
          Pajangan QRIS Meja
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'wishes'}
          className={`btn btn-sm ${activeTab === 'wishes' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('wishes')}
          id="tab-wishes-btn"
        >
          Doa &amp; Ucapan
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => router.push(`/events/${event.id}/guests`)}
        >
          Tamu Undangan &rarr;
        </button>
        {isQrCheckInEnabled && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => router.push(`/events/${event.id}/monitor`)}
            style={{ color: 'var(--status-success, #059669)', fontWeight: 600 }}
          >
            Live Monitor
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'preview'}
          className={`btn btn-sm ${activeTab === 'preview' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => handleTabChange('preview')}
          id="tab-preview-btn"
        >
          Pratinjau
        </button>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <>
          {/* Availability Advisory Banner */}
          {availability === 'EXPIRED' && (
            <div
              className="card mb-4"
              style={{
                background: 'var(--danger-soft, #fef2f2)',
                borderColor: 'var(--danger-border, #fecaca)',
                borderLeft: '4px solid var(--danger, #ef4444)',
              }}
            >
              <div className="card-body" style={{ padding: '1rem 1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                  <span className="badge badge--danger">Tautan Kadaluarsa</span>
                  <strong style={{ color: 'var(--danger, #b91c1c)', fontSize: '0.875rem' }}>
                    Masa Berlaku Akses Publik Telah Berakhir
                  </strong>
                </div>
                <p className="text-sm" style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  Halaman publik undangan acara ini tidak lagi dapat diakses tamu karena telah melewati batas masa aktif 30 hari sejak pelaksanaan acara.
                </p>
              </div>
            </div>
          )}

          {event.status === 'DRAFT' && (
            <div
              className="card mb-4"
              id="overview-draft-banner"
              style={{
                background: 'var(--status-warning-bg, #fffbeb)',
                borderColor: 'var(--status-warning-border, #fde68a)',
                borderLeft: '4px solid var(--status-warning, #d97706)',
              }}
              role="status"
            >
              <div
                className="card-body"
                style={{
                  padding: '1rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                    <span className="badge badge--warning">DRAFT</span>
                    <strong style={{ color: 'var(--text-primary)', fontSize: '0.875rem' }}>
                      Status Acara Masih DRAFT
                    </strong>
                  </div>
                  <p className="text-sm" style={{ margin: 0, color: 'var(--text-secondary)' }}>
                    Tautan publik (<code>/e/{event.slug}</code>) dan undangan personal tamu (<code>/i/:code</code>) belum dapat dibuka tamu sampai Anda mempublikasikan acara ini.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePublishEvent}
                  disabled={publishing}
                  className="btn btn-primary btn-sm"
                  id="btn-publish-from-overview-banner"
                >
                  {publishing ? 'Mempublikasikan...' : 'Publikasikan Sekarang'}
                </button>
              </div>
            </div>
          )}

          {/* Core Summary Card */}
          <div className="card mb-6">
            <div className="card-header">
              <h2 className="card-header__title">Ringkasan Informasi Acara</h2>
            </div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '1.25rem' }}>
                <div>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                    Waktu Pelaksanaan
                  </span>
                  <div className="flex-center gap-2 mt-1" style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: '0.9375rem' }}>
                    <IconCalendar />
                    <span>{formattedDate}</span>
                  </div>
                </div>

                <div>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                    Lokasi / Tempat
                  </span>
                  <div className="flex-center gap-2 mt-1" style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: '0.9375rem' }}>
                    <IconLocation />
                    <span>{event.locationDetails || '-'}</span>
                  </div>
                </div>

                <div>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                    URL Slug Publik
                  </span>
                  <div className="flex-center gap-2 mt-1">
                    <code style={{ fontSize: '0.875rem', padding: '0.25rem 0.5rem', background: 'var(--admin-bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--admin-border)' }}>
                      /e/{event.slug}
                    </code>
                  </div>
                </div>

                <div>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                    Template Digunakan
                  </span>
                  <div className="mt-1" style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: '0.9375rem' }}>
                    {templateName || (event.templateId
                      ? 'Template Kustom'
                      : event.usesOwnDesign
                        ? 'Desain sendiri (tanpa template)'
                        : 'Tema Standar (Default)')}
                  </div>
                </div>

                {event.user?.email && (
                  <div>
                    <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                      Supervisor / PIC Acara
                    </span>
                    <div className="mt-1 flex-center gap-2" style={{ flexWrap: 'wrap' }}>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.9375rem' }}>
                        {event.user.email}
                      </span>
                      <span
                        className="badge"
                        style={{
                          fontSize: '0.6875rem',
                          background:
                            event.user.role === 'ADMIN'
                              ? 'rgba(79, 70, 229, 0.12)'
                              : 'var(--admin-bg)',
                          color:
                            event.user.role === 'ADMIN'
                              ? '#4338ca'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {event.user.role === 'ADMIN' ? 'Supervisor' : 'Super Admin'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {event.description && (
                <div style={{ marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid var(--admin-border)' }}>
                  <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                    Pesan / Deskripsi Pembuka
                  </span>
                  <p style={{ margin: '0.375rem 0 0 0', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {event.description}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card: Penugasan Supervisor / PIC Acara (Khusus SUPER_ADMIN) */}
          {isSuperAdmin && (
            <div className="card mb-6" id="card-supervisor-assignment">
              <div className="card-header flex-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h2 className="card-header__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span>Penugasan Supervisor / PIC Acara</span>
                  </h2>
                  <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
                    Tugaskan acara pernikahan ini ke akun Admin (Supervisor / WO) untuk penyiapan pra-acara (konten, galeri, tamu, undangan) hingga pengawasan hari-H.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/staff')}
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--admin-accent)' }}
                >
                  Kelola Akun Supervisor &rarr;
                </button>
              </div>
              <div className="card-body">
                {supervisorFeedback && (
                  <div
                    className={`alert ${supervisorFeedback.type === 'success' ? 'alert--success' : 'alert--error'} mb-4`}
                    role="status"
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      marginBottom: '1rem',
                      fontSize: '0.875rem',
                      background: supervisorFeedback.type === 'success' ? '#ecfdf5' : '#fef2f2',
                      border: `1px solid ${supervisorFeedback.type === 'success' ? '#10b981' : '#ef4444'}`,
                      color: supervisorFeedback.type === 'success' ? '#065f46' : '#b91c1c',
                    }}
                  >
                    {supervisorFeedback.type === 'success' ? '✓ ' : ''}
                    {supervisorFeedback.message}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
                  <div className="form-group" style={{ flex: '1 1 280px', marginBottom: 0 }}>
                    <label htmlFor="supervisor-select" className="form-label">
                      Pilih Penanggung Jawab (Supervisor / Super Admin)
                    </label>
                    <select
                      id="supervisor-select"
                      className="form-select"
                      value={selectedSupervisorId}
                      onChange={(e) => setSelectedSupervisorId(e.target.value)}
                      disabled={savingSupervisor}
                    >
                      {supervisors.map((sup) => (
                        <option key={sup.id} value={sup.id}>
                          {sup.role === 'ADMIN'
                            ? `Supervisor (Admin) — ${sup.email}`
                            : `Super Admin — ${sup.email}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    id="btn-save-supervisor"
                    className="btn btn-primary"
                    onClick={handleSaveSupervisor}
                    disabled={
                      savingSupervisor ||
                      !selectedSupervisorId ||
                      selectedSupervisorId === event.userId
                    }
                  >
                    {savingSupervisor ? 'Menyimpan...' : 'Simpan Penugasan'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isSuperAdmin && <ClientOwnerCard eventId={event.id} initialOwner={event.clientAccount ?? null} />}

          <FamilyScannerCard
            eventId={event.id}
            eventStatus={event.status}
            initialEnabled={Boolean(event.familyScannerEnabled)}
            initialOpenedAt={event.familyScannerOpenedAt ?? null}
            initialClosedAt={event.familyScannerClosedAt ?? null}
            initialUpdatedBy={event.familyScannerUpdatedBy ?? null}
          />

          {/* Card: Statistik Undangan & Corong Tamu (Dibuka vs Belum Dibuka) */}
          <div className="card mb-6" id="card-invitation-stats">
            <div className="card-header flex-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h2 className="card-header__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>Statistik Undangan &amp; Aktivitas Tamu</span>
                  {loadingStats && <span className="text-xs text-muted font-normal">(Memperbarui...)</span>}
                </h2>
                <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
                  Pantau konversi pembukaan tautan undangan personal serta tindak lanjuti tamu yang belum membuka.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push(`/events/${event.id}/invitations`)}
                className="btn btn-secondary btn-sm"
              >
                Kelola Distribusi &rarr;
              </button>
            </div>
            <div className="card-body">
              {invitationStats ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                    {/* Stat 1: Total Undangan */}
                    <div style={{ padding: '1rem', background: 'var(--admin-bg)', borderRadius: 'var(--radius-md)', border: '1px solid var(--admin-border)' }}>
                      <span className="text-xs text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
                        Total Undangan
                      </span>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.25rem' }}>
                        {invitationStats.summary.totalInvitations}
                      </div>
                      <span className="text-xs text-muted">
                        {invitationStats.summary.pendingCount} Draf / {invitationStats.summary.sentCount} Terkirim
                      </span>
                    </div>

                    {/* Stat 2: Undangan Dibuka */}
                    <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.06)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                      <span className="text-xs" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, color: '#059669' }}>
                        Sudah Dibuka
                      </span>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', marginTop: '0.25rem' }}>
                        {invitationStats.summary.totalEverOpened}
                        <span style={{ fontSize: '0.875rem', fontWeight: 500, marginLeft: '0.375rem' }}>
                          ({invitationStats.summary.openRatePercent}%)
                        </span>
                      </div>
                      <span className="text-xs text-muted">
                        Tamu telah mengakses tautan
                      </span>
                    </div>

                    {/* Stat 3: Belum Dibuka */}
                    <div style={{ padding: '1rem', background: invitationStats.summary.unopenedCount > 0 ? 'rgba(239, 68, 68, 0.05)' : 'var(--admin-bg)', borderRadius: 'var(--radius-md)', border: `1px solid ${invitationStats.summary.unopenedCount > 0 ? 'rgba(239, 68, 68, 0.25)' : 'var(--admin-border)'}` }}>
                      <span className="text-xs" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, color: invitationStats.summary.unopenedCount > 0 ? '#dc2626' : 'var(--text-secondary)' }}>
                        Belum Dibuka
                      </span>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: invitationStats.summary.unopenedCount > 0 ? '#dc2626' : 'var(--text-primary)', marginTop: '0.25rem' }}>
                        {invitationStats.summary.unopenedCount}
                      </div>
                      <span className="text-xs text-muted">
                        Perlu pengingat / follow-up
                      </span>
                    </div>

                    {/* Stat 4: RSVP Hadir */}
                    <div style={{ padding: '1rem', background: 'rgba(99, 102, 241, 0.06)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(99, 102, 241, 0.25)' }}>
                      <span className="text-xs" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, color: '#4f46e5' }}>
                        Konfirmasi Hadir (RSVP)
                      </span>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#4f46e5', marginTop: '0.25rem' }}>
                        {invitationStats.summary.rsvpYesCount} Tamu
                      </div>
                      <span className="text-xs text-muted">
                        Total {invitationStats.summary.totalPaxConfirmed} Pax diestimasi hadir
                      </span>
                    </div>
                  </div>

                  {/* Section: Tamu Belum Membuka Undangan */}
                  {invitationStats.unopenedGuests.length > 0 ? (
                    <div style={{ borderTop: '1px solid var(--admin-border)', paddingTop: '1rem' }}>
                      <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <h3 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                            Tamu yang Belum Membuka Undangan ({invitationStats.unopenedGuests.length})
                          </h3>
                          <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
                            Kirimkan pengingat personal satu-klik via WhatsApp agar mereka segera membuka undangan.
                          </p>
                        </div>
                      </div>

                      <div style={{ overflowX: 'auto', border: '1px solid var(--admin-border)', borderRadius: 'var(--radius-sm)' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                          <thead>
                            <tr style={{ background: 'var(--admin-bg)', borderBottom: '1px solid var(--admin-border)', textAlign: 'left' }}>
                              <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Nama Tamu</th>
                              <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Nomor WhatsApp</th>
                              <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Kategori</th>
                              <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textAlign: 'right' }}>Aksi Tindak Lanjut</th>
                            </tr>
                          </thead>
                          <tbody>
                            {invitationStats.unopenedGuests.map((guest) => {
                              const waUrl = buildWhatsAppShareUrl(
                                guest.guestName,
                                event.title,
                                guest.canonicalUrl || `https://irvite.id/i/${guest.uniqueCode}`,
                                guest.phoneNumber
                              );
                              return (
                                <tr key={guest.invitationId} style={{ borderBottom: '1px solid var(--admin-border)' }}>
                                  <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                                    {guest.guestName}
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-secondary)' }}>
                                    {guest.phoneNumber || <span className="text-muted">—</span>}
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem' }}>
                                    <span className="badge" style={{ fontSize: '0.6875rem' }}>
                                      {guest.category || 'REGULAR'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                                    <div style={{ display: 'inline-flex', gap: '0.375rem' }}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const link = guest.canonicalUrl || `https://irvite.id/i/${guest.uniqueCode}`;
                                          navigator.clipboard?.writeText(link);
                                          setCopiedLinkCode(guest.uniqueCode);
                                          setTimeout(() => setCopiedLinkCode(null), 2000);
                                        }}
                                        className="btn btn-ghost btn-sm"
                                        style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                        title="Salin Tautan Undangan"
                                      >
                                        {copiedLinkCode === guest.uniqueCode ? '✓ Tersalin' : 'Salin'}
                                      </button>
                                      <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="btn btn-secondary btn-sm"
                                        style={{
                                          fontSize: '0.75rem',
                                          padding: '0.25rem 0.5rem',
                                          color: '#15803d',
                                          borderColor: 'rgba(22, 163, 74, 0.3)',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.25rem',
                                          textDecoration: 'none',
                                        }}
                                      >
                                        <span>Kirim WA</span>
                                      </a>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div style={{ borderTop: '1px solid var(--admin-border)', paddingTop: '1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      {invitationStats.summary.totalInvitations > 0
                        ? 'Semua tamu yang memiliki undangan personal telah membuka tautan mereka.'
                        : 'Belum ada undangan personal yang dibuat untuk acara ini. Buat undangan di menu Tamu & Undangan.'}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                  {loadingStats ? 'Memuat statistik undangan...' : 'Statistik undangan belum tersedia.'}
                </div>
              )}
            </div>
          </div>

          {/* Operational Modules Section */}
          <div className="mb-4">
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              Modul Operasional Acara
            </h2>
            <p className="text-sm text-muted">
              Pusat kendali operasional untuk mengelola konten template, media, tamu, staff, scanner, dan konfigurasi acara.
            </p>
          </div>

          <div className="grid-2" style={{ gap: '1rem' }}>
            {/* Module: Template Content */}
            <div
              className="action-card"
              onClick={() => handleTabChange('content')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTabChange('content'); }}
              id="hub-content-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--amber">
                <IconDocument />
              </div>
              <div>
                <div className="action-card__title">Konten Spesifik Template</div>
                <div className="action-card__desc">
                  Isi data mempelai, nama orang tua, jadwal rangkaian acara, peta lokasi, dan rekening hadiah sesuai template.
                </div>
              </div>
              <div className="action-card__arrow">
                Edit Konten Template &rarr;
              </div>
            </div>

            {/* Module: Media Manager */}
            <div
              className="action-card"
              onClick={() => handleTabChange('media')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTabChange('media'); }}
              id="hub-media-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--rose">
                <IconPhoto />
              </div>
              <div>
                <div className="action-card__title">Media Foto & Musik Latar</div>
                <div className="action-card__desc">
                  Kelola foto utama (hero), galeri foto rangkaian acara, serta musik latar (background music).
                </div>
              </div>
              <div className="action-card__arrow">
                Kelola Media &rarr;
              </div>
            </div>

            {/* Module: Guests & Invitations */}
            <div
              className="action-card"
              onClick={() => router.push(`/events/${event.id}/guests`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/events/${event.id}/guests`); }}
              id="hub-guests-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--indigo">
                <IconUsers />
              </div>
              <div>
                <div className="action-card__title">Kelola Tamu & Undangan</div>
                <div className="action-card__desc">
                  Input data tamu undangan, atur kategori, kuota kehadiran (max pax), dan generate tautan undangan personal ber-QR unik.
                </div>
              </div>
              <div className="action-card__arrow">
                Buka Daftar Tamu &rarr;
              </div>
            </div>

            {/* Module: Invitation Distribution */}
            <div
              className="action-card"
              onClick={() => router.push(`/events/${event.id}/invitations`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/events/${event.id}/invitations`); }}
              id="hub-distribution-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--rose">
                <IconEnvelope />
              </div>
              <div>
                <div className="action-card__title">Undangan & Distribusi</div>
                <div className="action-card__desc">
                  Kelola tautan undangan personal dan respons tamu.
                </div>
              </div>
              <div className="action-card__arrow">
                Buka Distribusi Undangan &rarr;
              </div>
            </div>

            {/* Module: Client Self-Service Portal */}
            <div
              className="action-card"
              style={{ border: '1px solid rgba(16, 185, 129, 0.4)', background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.04) 0%, rgba(6, 95, 70, 0.02) 100%)' }}
              id="hub-client-portal-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--emerald">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                  <line x1="12" y1="18" x2="12.01" y2="18" />
                </svg>
              </div>
              <div style={{ flex: 1 }}>
                <div className="action-card__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  Portal Mandiri Klien (Self-Service)
                  <span className="badge badge--success" style={{ fontSize: '0.6875rem' }}>KHUSUS PENGANTIN</span>
                </div>
                <div className="action-card__desc">
                  Berikan tautan ini kepada calon pengantin / klien agar mereka bisa mengelola tamu, menyebarkan undangan via WhatsApp, dan memoderasi doa secara mandiri tanpa memerlukan akses admin.
                </div>
                {event.clientPortalUrl && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      id="btn-copy-portal-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (event.clientPortalUrl && navigator.clipboard?.writeText) {
                          navigator.clipboard.writeText(event.clientPortalUrl);
                          alert('Tautan Portal Mandiri Klien berhasil disalin ke clipboard!');
                        }
                      }}
                    >
                      Salin Tautan Portal
                    </button>
                    <a
                      href={event.clientPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm"
                      id="btn-open-portal"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Buka Portal ↗
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Module: QR Scanner */}
            <div
              className="action-card"
              onClick={() => {
                if (!isQrCheckInEnabled) {
                  alert(
                    'Fitur Scanner Kehadiran QR hanya aktif untuk pemesanan Paket Buku Tamu Digital. Acara ini menggunakan Paket Undangan Digital (tanpa scan QR di lokasi).',
                  );
                  return;
                }
                router.push(`/events/${event.id}/scanner`);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (!isQrCheckInEnabled) return;
                  router.push(`/events/${event.id}/scanner`);
                }
              }}
              id="hub-scanner-card"
              style={!isQrCheckInEnabled ? { opacity: 0.65 } : undefined}
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--emerald">
                <IconScan />
              </div>
              <div>
                <div className="action-card__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span>Scanner Kehadiran QR</span>
                  {!isQrCheckInEnabled && (
                    <span className="badge badge--warning" style={{ fontSize: '0.6875rem' }}>
                      KHUSUS BUKU TAMU
                    </span>
                  )}
                </div>
                <div className="action-card__desc">
                  {isQrCheckInEnabled
                    ? 'Buka kamera scanner check-in untuk memverifikasi QR Code tamu undangan di pintu masuk acara secara real-time.'
                    : 'Tidak aktif pada Paket Undangan Digital. Upgrade ke Paket Buku Tamu Digital untuk mengaktifkan tiket QR & scanner check-in.'}
                </div>
              </div>
              <div className="action-card__arrow">
                {isQrCheckInEnabled ? 'Buka Scanner QR →' : 'Khusus Paket Buku Tamu'}
              </div>
            </div>

            {/* Module: Live Attendance Monitor */}
            <div
              className="action-card"
              onClick={() => {
                if (!isQrCheckInEnabled) {
                  alert(
                    'Fitur Live Monitor Kehadiran hanya aktif untuk pemesanan Paket Buku Tamu Digital.',
                  );
                  return;
                }
                router.push(`/events/${event.id}/monitor`);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (!isQrCheckInEnabled) return;
                  router.push(`/events/${event.id}/monitor`);
                }
              }}
              id="hub-monitor-card"
              style={!isQrCheckInEnabled ? { opacity: 0.65 } : undefined}
            >
              <div className="action-card__icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#059669' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <div>
                <div className="action-card__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  Live Monitor &amp; WO Hub
                  <span className={`badge ${isQrCheckInEnabled ? 'badge--success' : 'badge--warning'}`} style={{ fontSize: '0.6875rem' }}>
                    {isQrCheckInEnabled ? 'LIVE SYNC' : 'KHUSUS BUKU TAMU'}
                  </span>
                </div>
                <div className="action-card__desc">
                  {isQrCheckInEnabled
                    ? 'Pantau tamu yang sudah hadir secara realtime di HP/tablet, counter kuota porsi pax, dan integrasikan sinkronisasi otomatis ke Google Sheets.'
                    : 'Pemantauan check-in lokasi dan sinkronisasi kehadiran buku tamu hanya aktif untuk Paket Buku Tamu Digital.'}
                </div>
              </div>
              <div className="action-card__arrow">
                {isQrCheckInEnabled ? 'Buka Live Monitor →' : 'Khusus Paket Buku Tamu'}
              </div>
            </div>

            {/* Module: Staff Assignment */}
            <div
              className="action-card"
              onClick={() => router.push(`/events/${event.id}/staff`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/events/${event.id}/staff`); }}
              id="hub-staff-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--amber">
                <IconStaff />
              </div>
              <div>
                <div className="action-card__title">Tim Staff Acara</div>
                <div className="action-card__desc">
                  Tugaskan akun operator / staff scanner yang berwenang melakukan pemindaian kehadiran pada acara ini.
                </div>
              </div>
              <div className="action-card__arrow">
                Kelola Tim Staff &rarr;
              </div>
            </div>

            {/* Module: QRIS Acrylic Standee Display */}
            <div
              className="action-card"
              onClick={() => handleTabChange('qris')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTabChange('qris'); }}
              id="hub-qris-standee-card"
            >
              <div className="action-card__icon-wrap" style={{ background: 'rgba(217, 119, 6, 0.14)', color: '#b45309' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
              </div>
              <div>
                <div className="action-card__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  Pajangan QRIS Meja (Standee)
                  <span className="badge badge--warning" style={{ fontSize: '0.6875rem' }}>AKRILIK &amp; DIGITAL</span>
                </div>
                <div className="action-card__desc">
                  Unggah barcode QRIS mempelai untuk Amplop Digital sekaligus cetak desain pajangan akrilik meja penerima tamu (A5 / A6 / 5R).
                </div>
              </div>
              <div className="action-card__arrow">
                Atur &amp; Cetak QRIS &rarr;
              </div>
            </div>

            {/* Module: Wishes Moderation */}
            <div
              className="action-card"
              onClick={() => handleTabChange('wishes')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTabChange('wishes'); }}
              id="hub-wishes-card"
            >
              <div className="action-card__icon-wrap" style={{ background: 'rgba(99, 102, 241, 0.14)', color: '#6366f1' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <div>
                <div className="action-card__title">
                  Moderasi Doa &amp; Ucapan
                </div>
                <div className="action-card__desc">
                  Pantau ucapan selamat dari tamu, cari pengirim, dan hapus pesan spam atau typo secara langsung.
                </div>
              </div>
              <div className="action-card__arrow">
                Buka Moderasi &rarr;
              </div>
            </div>

            {/* Module: Post-Event Official Report */}
            <a
              href={`/api/events/${event.id}/attendance/post-event-report`}
              target="_blank"
              rel="noopener noreferrer"
              className="action-card"
              id="hub-post-event-report-card"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <div className="action-card__icon-wrap" style={{ background: 'rgba(59, 130, 246, 0.14)', color: '#2563eb' }}>
                <IconDocument />
              </div>
              <div>
                <div className="action-card__title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  Laporan Resmi Pasca-Acara
                  <span className="badge badge--success" style={{ fontSize: '0.6875rem' }}>A4 SIAP CETAK</span>
                </div>
                <div className="action-card__desc">
                  Unduh dan cetak rekapitulasi eksekutif kehadiran tamu berformat A4 (distribusi kedatangan per jam, tamu VIP, walk-in, dan buku doa tamu).
                </div>
              </div>
              <div className="action-card__arrow">
                Buka &amp; Cetak Laporan &rarr;
              </div>
            </a>

            {/* Module: Preview */}
            <div
              className="action-card"
              onClick={() => handleTabChange('preview')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') handleTabChange('preview'); }}
              id="hub-preview-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--indigo">
                <IconEye />
              </div>
              <div>
                <div className="action-card__title">Pratinjau Undangan</div>
                <div className="action-card__desc">
                  Lihat kesiapan data dan buka tautan halaman publik acara yang telah dipublikasikan.
                </div>
              </div>
              <div className="action-card__arrow">
                Buka Pratinjau &rarr;
              </div>
            </div>

            {/* Module: Edit Event */}
            <div
              className="action-card"
              onClick={() => router.push(`/events/${event.id}/edit`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/events/${event.id}/edit`); }}
              id="hub-edit-card"
            >
              <div className="action-card__icon-wrap stat-card__icon-wrap--violet">
                <IconEdit />
              </div>
              <div>
                <div className="action-card__title">Edit Detail Acara</div>
                <div className="action-card__desc">
                  Perbarui judul acara, waktu pelaksanaan, detail lokasi, template yang digunakan, atau status publikasi undangan.
                </div>
              </div>
              <div className="action-card__arrow">
                Edit Acara &rarr;
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 1B: DESIGN OF THIS EVENT */}
      {activeTab === 'design' && (
        <EventDesignTab
          key={event.status === 'ARCHIVED' ? 'archived' : 'open'}
          eventId={event.id}
          onChanged={() => setEvent((prev) => (prev ? { ...prev, usesOwnDesign: !prev.templateId } : prev))}
        />
      )}

      {/* TAB 2: TEMPLATE CONTENT */}
      {activeTab === 'content' && (
        <TemplateContentEditor
          eventId={event.id}
          templateId={event.templateId}
          usesOwnDesign={event.usesOwnDesign}
          initialContent={event.content}
          onContentSaved={(saved) => {
            setEvent((prev) => (prev ? { ...prev, content: saved } : prev));
          }}
        />
      )}

      {/* TAB 3: MEDIA MANAGER */}
      {activeTab === 'media' && (
        <MediaManager
          eventId={event.id}
          templateId={event.templateId}
          usesOwnDesign={event.usesOwnDesign}
        />
      )}

      {/* TAB 3B: QRIS STANDEE DISPLAY */}
      {activeTab === 'qris' && (
        <QrisStandeeDisplay
          eventId={event.id}
          eventTitle={event.title}
          eventDate={event.eventDate}
          content={event.content}
          templateName={templateName}
        />
      )}

      {/* TAB 3C: WISHES MODERATION */}
      {activeTab === 'wishes' && (
        <WishesModerationTab eventId={event.id} />
      )}

      {/* TAB 4: PREVIEW */}
      {activeTab === 'preview' && (
        <EventPreviewTab
          eventId={event.id}
          status={event.status}
          slug={event.slug}
          canonicalUrl={event.canonicalUrl}
          hasTemplate={Boolean(event.templateId || event.usesOwnDesign)}
          hasContent={Boolean(event.content && Object.keys(event.content).length > 0)}
        />
      )}
      {/* Destructive Confirmation Modal for Permanent Event Deletion */}
      {showDeleteModal && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="permanent-delete-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            backdropFilter: 'blur(4px)',
            padding: '1rem',
          }}
          onClick={() => {
            if (!permanentDeleting) {
              setShowDeleteModal(false);
              setConfirmationInput('');
              setDeleteModalError('');
            }
          }}
        >
          <div
            style={{
              background: 'var(--admin-surface, #ffffff)',
              borderRadius: 'var(--radius-lg, 12px)',
              padding: '1.75rem',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              border: '1px solid var(--admin-border, #e2e8f0)',
              color: 'var(--text-primary)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(220, 38, 38, 0.1)',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <IconTrash />
              </div>
              <div>
                <h3 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
                  Hapus Acara Secara Permanen
                </h3>
                <p className="text-xs text-muted" style={{ margin: 0 }}>
                  Konfirmasi tindakan destruktif
                </p>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(220, 38, 38, 0.08)',
                border: '1px solid rgba(220, 38, 38, 0.25)',
                borderRadius: '8px',
                padding: '0.875rem 1rem',
                marginBottom: '1.25rem',
                fontSize: '0.875rem',
                lineHeight: 1.5,
                color: 'var(--text-primary)',
              }}
            >
              <strong style={{ color: '#dc2626' }}>Peringatan:</strong>
              <p style={{ margin: '0.375rem 0 0 0' }}>
                This action permanently deletes the event, guests, invitations, RSVP data, attendance data, media records, and staff assignments and cannot be undone.
              </p>
              <p style={{ margin: '0.375rem 0 0 0', fontSize: '0.8125rem', opacity: 0.85 }}>
                Tindakan ini menghapus acara, tamu, undangan, data RSVP, data kehadiran, catatan media, dan penugasan staf secara permanen dan tidak dapat dibatalkan.
              </p>
            </div>

            {deleteModalError && (
              <div
                className="alert alert--error mb-4"
                style={{
                  padding: '0.625rem 0.875rem',
                  fontSize: '0.875rem',
                  marginBottom: '1rem',
                }}
              >
                {deleteModalError}
              </div>
            )}

            <div style={{ marginBottom: '1.25rem' }}>
              <label
                htmlFor="confirm-delete-input"
                style={{
                  display: 'block',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  marginBottom: '0.5rem',
                  color: 'var(--text-secondary)',
                }}
              >
                Ketik <strong>DELETE</strong> atau <strong>{event.title}</strong> untuk mengonfirmasi:
              </label>
              <input
                id="confirm-delete-input"
                type="text"
                value={confirmationInput}
                onChange={(e) => setConfirmationInput(e.target.value)}
                placeholder={`DELETE atau ${event.title}`}
                disabled={permanentDeleting}
                style={{
                  width: '100%',
                  padding: '0.625rem 0.75rem',
                  borderRadius: '6px',
                  border: '1px solid var(--admin-border, #cbd5e1)',
                  background: 'var(--admin-surface-raised, var(--admin-bg))',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                id="cancel-delete-btn"
                className="btn btn-secondary btn-sm"
                disabled={permanentDeleting}
                onClick={() => {
                  setShowDeleteModal(false);
                  setConfirmationInput('');
                  setDeleteModalError('');
                }}
              >
                Batal
              </button>
              <button
                type="button"
                id="confirm-permanent-delete-btn"
                className="btn btn-danger btn-sm"
                disabled={
                  permanentDeleting ||
                  (confirmationInput.trim() !== 'DELETE' && confirmationInput.trim() !== event.title)
                }
                onClick={handlePermanentDelete}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  opacity:
                    confirmationInput.trim() === 'DELETE' || confirmationInput.trim() === event.title
                      ? 1
                      : 0.5,
                }}
              >
                {permanentDeleting ? 'Menghapus Permanen...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
