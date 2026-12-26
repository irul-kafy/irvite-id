'use client';

import React, { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  buildWhatsAppShareUrl,
  buildPublicCustomInvitationUrl,
  buildPublicGroupWhatsAppShareUrl,
  generatePublicBroadcastMessage,
  generateGuestsCsv,
  generateSpintaxMessage,
  normalizeWhatsAppPhone,
  type PublicBroadcastTone,
} from '@/utils/whatsapp-share';
import { WhatsAppAutoSenderModal } from './whatsapp-auto-sender-modal';
import { formatCeremonyDate } from '../../../renderers/datetime-formatter';
import {
  PortalReviewModal,
  type PortalReviewStateData,
  type SubmittedPortalReview,
} from './portal-review-modal';
import {
  IconArrowUpRight,
  IconCalendar,
  IconCheck,
  IconClose,
  IconCopy,
  IconDownload,
  IconEdit,
  IconGlobe,
  IconInfo,
  IconLink,
  IconMapPin,
  IconPrinter,
  IconSearch,
  IconSend,
  IconStar,
  IconTrash,
} from './portal-icons';

export interface PortalInvitation {
  id: string;
  uniqueCode: string;
  status: 'PENDING' | 'SENT' | 'OPENED' | 'RSVP_YES' | 'RSVP_NO';
  rsvpPax: number | null;
  updatedAt: string;
}

export interface PortalGuest {
  id: string;
  name: string;
  category: string;
  phoneNumber: string | null;
  email: string | null;
  tableNumber: string | null;
  maxPax: number;
  customGreeting: string | null;
  createdAt: string;
  invitation: PortalInvitation | null;
  isWaSent: boolean;
  hasAttended: boolean;
}

export interface PortalEvent {
  id: string;
  title: string;
  slug: string;
  eventDate: string;
  status: string;
  locationDetails: string | null;
  clientKey: string;
}

export interface PortalWish {
  id: string;
  name: string;
  message: string;
  createdAt: string;
}

export interface PortalStats {
  totalGuests: number;
  totalPax: number;
  waSentCount: number;
  waPendingCount: number;
  rsvpYesCount: number;
  rsvpYesPax: number;
  rsvpNoCount: number;
  rsvpPendingCount: number;
  attendedCount: number;
  wishesCount?: number;
}

interface ClientPortalViewProps {
  initialEvent: PortalEvent;
  initialStats: PortalStats;
  initialGuests: PortalGuest[];
  initialWishes?: PortalWish[];
  initialReviewState?: PortalReviewStateData | null;
  accessKey: string;
}

type FilterTab = 'all' | 'wa_unsent' | 'wa_sent' | 'rsvp_yes' | 'rsvp_pending';

const noSubscription = () => () => undefined;

export function ClientPortalView({
  initialEvent,
  initialGuests,
  initialWishes = [],
  initialReviewState = null,
  accessKey,
}: ClientPortalViewProps) {
  const [event] = useState<PortalEvent>(initialEvent);
  const [guests, setGuests] = useState<PortalGuest[]>(initialGuests);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [publicRecipientLabel, setPublicRecipientLabel] = useState('');
  const [publicBroadcastTone, setPublicBroadcastTone] = useState<PublicBroadcastTone>('formal');
  const [customBroadcastText, setCustomBroadcastText] = useState<string | null>(null);
  const [wishes, setWishes] = useState<PortalWish[]>(initialWishes);
  const [deletingWish, setDeletingWish] = useState<PortalWish | null>(null);
  const [isDeletingWish, setIsDeletingWish] = useState(false);
  const [wishSearchQuery, setWishSearchQuery] = useState('');
  // The address never changes; the server does not know it, so the first drawing leaves it out too.
  const clientOrigin = useSyncExternalStore(
    noSubscription,
    () => window.location.origin,
    () => '',
  );

  const filteredWishes = useMemo(() => {
    if (!wishSearchQuery.trim()) return wishes;
    const q = wishSearchQuery.toLowerCase();
    return wishes.filter(
      (w) =>
        w.name.toLowerCase().includes(q) || w.message.toLowerCase().includes(q),
    );
  }, [wishes, wishSearchQuery]);

  const handlePrintQrisSheet = useCallback(async () => {
    if (typeof window === 'undefined') return;
    let qrisSrc: string | null = null;
    if (event.slug) {
      try {
        const res = await fetch(`/api-proxy/events/public/${event.slug}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as {
            mediaBySlot?: { qris?: Array<{ src?: string }> };
            media?: Array<{ slot?: string; src?: string }>;
          };
          const rawSrc =
            data.mediaBySlot?.qris?.[0]?.src ||
            data.media?.find((m) => m.slot === 'qris')?.src ||
            null;
          if (rawSrc) {
            qrisSrc = rawSrc.startsWith('/events/')
              ? `/api-proxy${rawSrc}`
              : rawSrc;
          }
        }
      } catch {
        // Ignore network errors and render template sheet
      }
    }

    const printWin = window.open('', '_blank', 'width=680,height=860');
    if (!printWin) return;
    const safeTitle = (event.title || 'Pernikahan Kami')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const qrisBlock = qrisSrc
      ? `<img src="${qrisSrc}" alt="QRIS ${safeTitle}" style="width:260px;height:260px;object-fit:contain;border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fff;" />`
      : `<div style="width:260px;height:260px;border:2px dashed #94a3b8;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:14px;padding:16px;text-align:center;">Tempel / Tempatkan Kode QRIS Anda di Sini</div>`;

    printWin.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Lembar Akrilik QRIS Meja — ${safeTitle}</title>
  <style>
    body { font-family: Georgia, serif; background: #f8fafc; margin: 0; padding: 24px; display: flex; flex-direction: column; align-items: center; }
    .sheet { width: 105mm; min-height: 148mm; background: #fffdf9; border: 2px solid #c5a880; border-radius: 16px; padding: 28px 22px; box-sizing: border-box; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: space-between; box-shadow: 0 10px 25px rgba(0,0,0,0.06); }
    .eyebrow { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #8c6d46; margin-bottom: 6px; }
    h1 { font-size: 22px; margin: 4px 0 8px; color: #1e293b; }
    p { font-size: 12px; color: #475569; margin: 0 0 16px; line-height: 1.5; }
    .footer { font-size: 11px; color: #8c6d46; margin-top: 16px; letter-spacing: 0.08em; }
    .actions { margin-bottom: 16px; }
    @media print { .actions { display: none; } body { background: #fff; padding: 0; } .sheet { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="actions">
    <button onclick="window.print()" style="padding:8px 18px;border-radius:8px;border:none;background:#1b4332;color:#fff;font-weight:700;cursor:pointer;">Cetak / Simpan PDF (Ukuran A6 Stand Akrilik)</button>
  </div>
  <div class="sheet">
    <div>
      <div class="eyebrow">Tanda Kasih Digital (QRIS)</div>
      <h1>${safeTitle}</h1>
      <p>Pindai kode QRIS di bawah ini menggunakan aplikasi Mobile Banking atau e-Wallet pilihan Anda.</p>
    </div>
    ${qrisBlock}
    <div class="footer">Terima kasih atas doa restu &amp; kehadiran Anda • IRVITE</div>
  </div>
</body>
</html>`);
    printWin.document.close();
  }, [event.slug, event.title]);

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingGuest, setEditingGuest] = useState<PortalGuest | null>(null);
  const [deletingGuest, setDeletingGuest] = useState<PortalGuest | null>(null);
  const [isAutoSenderOpen, setIsAutoSenderOpen] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [submittedReview, setSubmittedReview] =
    useState<SubmittedPortalReview | null>(
      initialReviewState?.existingReview ?? null,
    );
  const [isSaving, setIsSaving] = useState(false);

  // Auto-open review popup once per session when the wedding date has passed and no review exists yet
  useEffect(() => {
    if (submittedReview) return;
    const eventTime = new Date(event.eventDate).getTime();
    const completed =
      initialReviewState?.isEventCompleted === true ||
      (!isNaN(eventTime) && eventTime <= new Date().getTime());
    if (!completed) return;

    const storageKey = `irvite_portal_review_prompted_${event.id}`;
    try {
      if (window.sessionStorage.getItem(storageKey) === '1') return;
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage access errors
    }

    const timer = window.setTimeout(() => {
      setIsReviewModalOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [event.eventDate, event.id, initialReviewState?.isEventCompleted, submittedReview]);

  const handleGuestStatusUpdated = useCallback((guestId: string, isSent: boolean) => {
    setGuests((prev) =>
      prev.map((g) =>
        g.id === guestId
          ? {
              ...g,
              isWaSent: isSent,
              invitation: g.invitation
                ? {
                    ...g.invitation,
                    status:
                      g.invitation.status === 'PENDING'
                        ? 'SENT'
                        : g.invitation.status,
                  }
                : null,
            }
          : g,
      ),
    );
  }, []);

  // Form states
  const [formData, setFormData] = useState({
    name: '',
    category: 'REGULAR',
    phoneNumber: '',
    tableNumber: '',
    maxPax: 1,
    customGreeting: '',
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Recalculate stats live
  const stats = useMemo(() => {
    let totalPax = 0;
    let waSentCount = 0;
    let waPendingCount = 0;
    let rsvpYesCount = 0;
    let rsvpYesPax = 0;
    let rsvpNoCount = 0;
    let rsvpPendingCount = 0;
    let attendedCount = 0;

    for (const g of guests) {
      totalPax += g.maxPax || 1;
      if (g.isWaSent) {
        waSentCount++;
      } else {
        waPendingCount++;
      }

      const invStatus = g.invitation?.status;
      if (invStatus === 'RSVP_YES') {
        rsvpYesCount++;
        rsvpYesPax += g.invitation?.rsvpPax || g.maxPax || 1;
      } else if (invStatus === 'RSVP_NO') {
        rsvpNoCount++;
      } else {
        rsvpPendingCount++;
      }

      if (g.hasAttended) attendedCount++;
    }

    return {
      totalGuests: guests.length,
      totalPax,
      waSentCount,
      waPendingCount,
      rsvpYesCount,
      rsvpYesPax,
      rsvpNoCount,
      rsvpPendingCount,
      attendedCount,
    };
  }, [guests]);

  // Filter & Search
  const filteredGuests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return guests.filter((g) => {
      // Search
      if (q) {
        const matchName = g.name.toLowerCase().includes(q);
        const matchPhone = g.phoneNumber && g.phoneNumber.includes(q);
        const matchTable = g.tableNumber && g.tableNumber.toLowerCase().includes(q);
        const matchCat = g.category.toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchTable && !matchCat) {
          return false;
        }
      }

      // Filter tabs
      if (activeFilter === 'wa_unsent') return !g.isWaSent;
      if (activeFilter === 'wa_sent') return g.isWaSent;
      if (activeFilter === 'rsvp_yes') return g.invitation?.status === 'RSVP_YES';
      if (activeFilter === 'rsvp_pending') {
        const s = g.invitation?.status;
        return s === 'PENDING' || s === 'SENT' || s === 'OPENED';
      }

      return true;
    });
  }, [guests, searchQuery, activeFilter]);

  const getInvitationUrl = (uniqueCode: string): string => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/i/${encodeURIComponent(uniqueCode)}`;
    }
    return `/i/${encodeURIComponent(uniqueCode)}`;
  };

  const getBasePublicEventUrl = () => {
    const path = `/e/${encodeURIComponent(event.slug)}`;
    return clientOrigin ? `${clientOrigin}${path}` : path;
  };

  const customPublicUrl = buildPublicCustomInvitationUrl(
    getBasePublicEventUrl(),
    publicRecipientLabel,
  );

  const generatedPublicBroadcastMessage = useMemo(
    () =>
      generatePublicBroadcastMessage(
        publicRecipientLabel,
        event.title,
        getBasePublicEventUrl(),
        publicBroadcastTone,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [publicRecipientLabel, event.title, event.slug, clientOrigin, publicBroadcastTone],
  );

  const activePublicBroadcastMessage =
    customBroadcastText !== null ? customBroadcastText : generatedPublicBroadcastMessage;

  const handleCopyPublicCustomUrl = async () => {
    try {
      await navigator.clipboard.writeText(customPublicUrl);
      showToast(
        publicRecipientLabel.trim()
          ? `Link publik untuk "${publicRecipientLabel.trim()}" berhasil disalin!`
          : 'Link publik undangan berhasil disalin!',
      );
    } catch {
      showToast('Gagal menyalin link otomatis. Silakan salin manual.');
    }
  };

  const handleCopyPublicBroadcastMessage = async () => {
    try {
      await navigator.clipboard.writeText(activePublicBroadcastMessage);
      showToast('Kata-kata pengantar beserta link undangan berhasil disalin!');
    } catch {
      showToast('Gagal menyalin pesan otomatis. Silakan salin manual dari kotak pesan.');
    }
  };

  const handleSharePublicGroupWa = () => {
    const waUrl = buildPublicGroupWhatsAppShareUrl(
      publicRecipientLabel,
      event.title,
      getBasePublicEventUrl(),
      publicBroadcastTone,
      customBroadcastText,
    );
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // WhatsApp Share Action
  const handleShareWhatsApp = async (guest: PortalGuest) => {
    if (!guest.invitation?.uniqueCode) {
      showToast('Undangan tamu belum siap.');
      return;
    }

    const invitationUrl = getInvitationUrl(guest.invitation.uniqueCode);
    const waUrl = buildWhatsAppShareUrl(
      guest.name,
      event.title,
      invitationUrl,
      guest.phoneNumber,
      guest.customGreeting,
    );

    // Open WhatsApp in new tab / app
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    // Immediately mark as sent in UI
    setGuests((prev) =>
      prev.map((g) =>
        g.id === guest.id
          ? {
              ...g,
              isWaSent: true,
              invitation: g.invitation
                ? {
                    ...g.invitation,
                    status:
                      g.invitation.status === 'PENDING'
                        ? 'SENT'
                        : g.invitation.status,
                  }
                : null,
            }
          : g,
      ),
    );

    showToast(`WhatsApp untuk ${guest.name} dibuka! Status ditandai terkirim.`);

    // Persist to backend
    try {
      await fetch(
        `/api-proxy/api/v1/client-portal/${event.id}/guests/${guest.id}/wa-status`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client-portal-key': accessKey,
          },
          body: JSON.stringify({ isSent: true }),
        },
      );
    } catch {
      // Background failure ignored
    }
  };

  // Copy Link Action
  const handleCopyLink = async (guest: PortalGuest) => {
    if (!guest.invitation?.uniqueCode) return;
    const url = getInvitationUrl(guest.invitation.uniqueCode);
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Tautan undangan untuk ${guest.name} berhasil disalin!`);
    } catch {
      // Fallback
      prompt('Salin tautan berikut:', url);
    }
  };

  // Copy Full Invitation Message Action
  const handleCopyMessage = async (guest: PortalGuest) => {
    if (!guest.invitation?.uniqueCode) return;
    const url = getInvitationUrl(guest.invitation.uniqueCode);
    const msg = generateSpintaxMessage(
      guest.name,
      event.title,
      url,
      0,
      guest.customGreeting,
    );
    try {
      await navigator.clipboard.writeText(msg);
      showToast(`Pesan undangan untuk ${guest.name} berhasil disalin!`);
    } catch {
      prompt('Salin pesan berikut:', msg);
    }
  };

  // Export CSV Action
  const handleExportCsv = () => {
    const csvRows = guests.map((g) => {
      let rsvpStatus = 'Belum Respon';
      if (g.invitation?.status === 'RSVP_YES') rsvpStatus = 'Hadir';
      if (g.invitation?.status === 'RSVP_NO') rsvpStatus = 'Tidak Hadir';

      return {
        name: g.name,
        category: g.category,
        phoneNumber: g.phoneNumber,
        tableNumber: g.tableNumber,
        maxPax: g.maxPax,
        isWaSent: g.isWaSent,
        rsvpStatus,
        rsvpPax: g.invitation?.rsvpPax,
        invitationUrl: g.invitation ? getInvitationUrl(g.invitation.uniqueCode) : '',
      };
    });

    const csvContent = generateGuestsCsv(csvRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Daftar_Tamu_${event.slug || 'undangan'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Berkas CSV berhasil diunduh!');
  };

  // Open Modal Create
  const handleOpenAddModal = () => {
    setFormData({
      name: '',
      category: 'REGULAR',
      phoneNumber: '',
      tableNumber: '',
      maxPax: 1,
      customGreeting: '',
    });
    setIsAddModalOpen(true);
  };

  // Open Modal Edit
  const handleOpenEditModal = (guest: PortalGuest) => {
    setEditingGuest(guest);
    setFormData({
      name: guest.name,
      category: guest.category || 'REGULAR',
      phoneNumber: guest.phoneNumber || '',
      tableNumber: guest.tableNumber || '',
      maxPax: guest.maxPax || 1,
      customGreeting: guest.customGreeting || '',
    });
  };

  // Submit Save Guest (Add or Edit)
  const handleSubmitGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('Nama tamu wajib diisi.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingGuest) {
        // PATCH
        const res = await fetch(
          `/api-proxy/api/v1/client-portal/${event.id}/guests/${editingGuest.id}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'x-client-portal-key': accessKey,
            },
            body: JSON.stringify({
              name: formData.name.trim(),
              category: formData.category,
              phoneNumber: formData.phoneNumber.trim() || null,
              tableNumber: formData.tableNumber.trim() || null,
              maxPax: Number(formData.maxPax) || 1,
              customGreeting: formData.customGreeting.trim() || null,
            }),
          },
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || 'Gagal memperbarui tamu');
        }

        const updated: PortalGuest = await res.json();
        setGuests((prev) =>
          prev.map((g) => (g.id === updated.id ? { ...g, ...updated } : g)),
        );
        showToast(`Tamu "${updated.name}" berhasil diperbarui.`);
        setEditingGuest(null);
      } else {
        // POST
        const res = await fetch(
          `/api-proxy/api/v1/client-portal/${event.id}/guests`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-client-portal-key': accessKey,
            },
            body: JSON.stringify({
              name: formData.name.trim(),
              category: formData.category,
              phoneNumber: formData.phoneNumber.trim() || null,
              tableNumber: formData.tableNumber.trim() || null,
              maxPax: Number(formData.maxPax) || 1,
              customGreeting: formData.customGreeting.trim() || null,
            }),
          },
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || 'Gagal menambahkan tamu');
        }

        const created: PortalGuest = await res.json();
        setGuests((prev) => [created, ...prev]);
        showToast(`Tamu "${created.name}" berhasil ditambahkan!`);
        setIsAddModalOpen(false);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setIsSaving(false);
    }
  };

  // Submit Delete Guest
  const handleConfirmDelete = async () => {
    if (!deletingGuest) return;
    setIsSaving(true);

    try {
      const res = await fetch(
        `/api-proxy/api/v1/client-portal/${event.id}/guests/${deletingGuest.id}`,
        {
          method: 'DELETE',
          headers: {
            'x-client-portal-key': accessKey,
          },
        },
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Gagal menghapus tamu');
      }

      setGuests((prev) => prev.filter((g) => g.id !== deletingGuest.id));
      showToast(`Tamu "${deletingGuest.name}" dihapus.`);
      setDeletingGuest(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus');
    } finally {
      setIsSaving(false);
    }
  };

  // Submit Delete Wish
  const handleConfirmDeleteWish = async () => {
    if (!deletingWish) return;
    setIsDeletingWish(true);
    try {
      const res = await fetch(
        `/api-proxy/api/v1/client-portal/${event.id}/wishes/${deletingWish.id}`,
        {
          method: 'DELETE',
          headers: {
            'x-client-portal-key': accessKey,
          },
        },
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Gagal menghapus ucapan');
      }

      setWishes((prev) => prev.filter((w) => w.id !== deletingWish.id));
      showToast(`Ucapan dari "${deletingWish.name}" berhasil dihapus.`);
      setDeletingWish(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus ucapan');
    } finally {
      setIsDeletingWish(false);
    }
  };

  // Format event date
  // The portal does not get the event's zone; WIB gives the same day for WITA and WIT mornings
  const eventDateFormatted = formatCeremonyDate(event.eventDate, 'Asia/Jakarta') || event.eventDate;

  return (
    <div className="portal-root">
      {/* Top Navigation Bar */}
      <header className="portal-topbar">
        <div className="portal-topbar-brand">
          <span className="portal-brand-title">IRVITE</span>
          <span className="portal-brand-badge">Portal Pengantin</span>
        </div>
        <div className="portal-topbar-actions">
          {event.slug && (
            <Link
              href={`/e/${event.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="portal-preview-link"
            >
              <span>Lihat Undangan</span>
              <IconArrowUpRight size={14} />
            </Link>
          )}
        </div>
      </header>

      <main className="portal-container">
        {/* Hero / Event Card */}
        <section className="portal-hero">
          <div className="portal-hero-header">
            <div>
              <span className="portal-hero-tag">Kelola Undangan Pernikahan</span>
              <h1 className="portal-hero-title">{event.title}</h1>
              <div className="portal-hero-meta">
                <span className="portal-hero-meta-item">
                  <IconCalendar size={15} />
                  <span>{eventDateFormatted}</span>
                </span>
                {event.locationDetails && (
                  <span className="portal-hero-meta-item">
                    <IconMapPin size={15} />
                    <span>{event.locationDetails}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <p className="portal-hero-desc">
            Bagikan undangan langsung ke WhatsApp tamu Anda hanya dengan satu sentuhan.
            Tamu akan menerima salam pembuka yang ramah beserta tautan undangan pribadi mereka.
          </p>
          <div className="portal-hero-actions">
            <button
              type="button"
              onClick={handlePrintQrisSheet}
              className="portal-hero-btn"
              title="Unduh atau cetak lembar QRIS untuk stand akrilik meja"
            >
              <IconPrinter size={15} />
              <span>Lembar QRIS Akrilik</span>
            </button>
            <button
              type="button"
              id="btn-portal-open-review"
              onClick={() => setIsReviewModalOpen(true)}
              className={`portal-hero-btn ${submittedReview ? 'portal-hero-btn--submitted' : ''}`}
              title={
                submittedReview
                  ? 'Lihat ulasan pernikahan Anda'
                  : 'Bagikan ulasan pengalaman pernikahan Anda bersama IRVITE'
              }
            >
              {submittedReview ? (
                <IconCheck size={15} />
              ) : (
                <IconStar size={15} filled={false} />
              )}
              <span>{submittedReview ? 'Ulasan Terkirim' : 'Beri Ulasan'}</span>
            </button>
          </div>
        </section>

        {/* Custom Public Link Generator for Groups / Social Media / Communities */}
        {event.slug && (
          <section
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '14px',
              padding: '1.25rem 1.35rem',
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              marginBottom: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <strong style={{ fontSize: '0.95rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <IconGlobe size={16} />
                  <span>Generator Link Publik Custom (Grup WA / Followers / Komunitas)</span>
                </strong>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.45 }}>
                  Ubah sapaan <em>&ldquo;Bapak / Ibu / Saudara / i&rdquo;</em> pada sampul link publik menjadi nama grup, alumni, rekan kantor, atau followers media sosial (tanpa tiket QR/RSVP personal).
                </p>
              </div>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '999px',
                  background: '#f1f5f9',
                  color: '#334155',
                  fontWeight: 600,
                }}
              >
                Sapaan Sampul: {publicRecipientLabel.trim() || 'Bapak / Ibu / Saudara/i'}
              </span>
            </div>

            {/* Preset Chips */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {[
                { label: 'Default (Bapak/Ibu)', value: '' },
                { label: 'Keluarga Besar & Kerabat', value: 'Keluarga Besar & Kerabat' },
                { label: 'Sahabat & Teman-teman', value: 'Sahabat & Teman-teman' },
                { label: 'Followers & Sahabat Online', value: 'Followers & Sahabat Online' },
                { label: 'Rekan Kerja & Kolega', value: 'Rekan Kerja & Kolega' },
                { label: 'Keluarga Besar Alumni', value: 'Keluarga Besar Alumni' },
              ].map((preset) => {
                const isSelected = publicRecipientLabel === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPublicRecipientLabel(preset.value)}
                    style={{
                      padding: '0.3rem 0.7rem',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      border: isSelected ? '1px solid #0f172a' : '1px solid #cbd5e1',
                      background: isSelected ? '#0f172a' : '#f8fafc',
                      color: isSelected ? '#ffffff' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Input + Action Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <input
                type="text"
                maxLength={60}
                value={publicRecipientLabel}
                onChange={(e) => setPublicRecipientLabel(e.target.value)}
                placeholder="Ketik nama grup / penerima (misal: Grup Alumni SMAN 8, Tim Finance, Followers IG)..."
                style={{
                  flex: '1 1 260px',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.875rem',
                  color: '#0f172a',
                }}
              />
              <button
                type="button"
                className="btn-portal-secondary"
                onClick={handleCopyPublicCustomUrl}
              >
                <IconLink size={14} />
                <span>Salin Link</span>
              </button>
              <a
                href={customPublicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-portal-secondary"
                style={{ textDecoration: 'none' }}
              >
                <IconArrowUpRight size={14} />
                <span>Lihat Sampul</span>
              </a>
            </div>

            {/* Kata-kata Pengantar Undangan (Editable Broadcast Copy) */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '0.9rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b' }}>
                  Kata-kata Pengantar Undangan (Bisa Diedit)
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                  {(
                    [
                      { id: 'formal', label: 'Formal' },
                      { id: 'casual', label: 'Santai Grup' },
                      { id: 'social', label: 'Sosmed / Followers' },
                      { id: 'islamic', label: 'Islami' },
                    ] as const
                  ).map((toneOption) => {
                    const active = publicBroadcastTone === toneOption.id && customBroadcastText === null;
                    return (
                      <button
                        key={toneOption.id}
                        type="button"
                        onClick={() => {
                          setPublicBroadcastTone(toneOption.id);
                          setCustomBroadcastText(null);
                        }}
                        style={{
                          padding: '0.25rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          border: active ? '1px solid #0f172a' : '1px solid #cbd5e1',
                          background: active ? '#0f172a' : '#ffffff',
                          color: active ? '#ffffff' : '#475569',
                          cursor: 'pointer',
                        }}
                      >
                        {toneOption.label}
                      </button>
                    );
                  })}
                  {customBroadcastText !== null && (
                    <button
                      type="button"
                      onClick={() => setCustomBroadcastText(null)}
                      style={{
                        padding: '0.25rem 0.55rem',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#b91c1c',
                        cursor: 'pointer',
                      }}
                    >
                      Reset Teks
                    </button>
                  )}
                </div>
              </div>

              <textarea
                rows={7}
                value={activePublicBroadcastMessage}
                onChange={(e) => setCustomBroadcastText(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.7rem 0.85rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.8125rem',
                  lineHeight: 1.5,
                  color: '#0f172a',
                  background: '#ffffff',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                }}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-portal-primary"
                  onClick={handleCopyPublicBroadcastMessage}
                >
                  <IconCopy size={14} />
                  <span>Salin Kata-kata + Link</span>
                </button>
                <button
                  type="button"
                  className="btn-portal-wa-auto"
                  onClick={handleSharePublicGroupWa}
                >
                  <IconSend size={14} />
                  <span>Share ke Grup WA</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Offline / Draft Status Notice for Couple */}
        {event.status === 'DRAFT' && (
          <div
            style={{
              padding: '1rem 1.25rem',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '12px',
              color: '#92400e',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              marginBottom: '1.5rem',
            }}
          >
            <span style={{ flexShrink: 0, display: 'inline-flex' }}>
              <IconInfo size={20} />
            </span>
            <div>
              <strong style={{ fontSize: '0.9375rem', display: 'block', marginBottom: '0.125rem' }}>
                Tautan Undangan Tamu Sedang Offline (Draf)
              </strong>
              <span style={{ fontSize: '0.8125rem', color: '#b45309', lineHeight: 1.4 }}>
                Admin belum mengaktifkan tautan undangan digital secara online. Anda tetap leluasa menambahkan dan menyusun daftar tamu di sini, namun tautan undangan pribadi tamu belum dapat dibuka oleh tamu sampai admin mengaktifkannya.
              </span>
            </div>
          </div>
        )}

        {/* Stats Grid */}
        <section className="portal-stats-grid">
          <div className="portal-stat-card">
            <span className="portal-stat-label">Total Undangan</span>
            <span className="portal-stat-value">{stats.totalGuests}</span>
            <span className="portal-stat-sub">
              Total Pax: {stats.totalPax} orang (1 undangan bisa untuk keluarga)
            </span>
          </div>

          <div className="portal-stat-card stat-success">
            <span className="portal-stat-label">Sudah Kirim WA</span>
            <span className="portal-stat-value">{stats.waSentCount}</span>
            <span className="portal-stat-sub">
              {stats.totalGuests > 0
                ? `${Math.round((stats.waSentCount / stats.totalGuests) * 100)}% selesai`
                : '0%'}
            </span>
          </div>

          <div
            className={`portal-stat-card ${
              stats.waPendingCount > 0 ? 'stat-urgent' : ''
            }`}
          >
            <span className="portal-stat-label">Belum Kirim WA</span>
            <span className="portal-stat-value">{stats.waPendingCount}</span>
            <span className="portal-stat-sub">Perlu dibagikan</span>
          </div>

          <div className="portal-stat-card stat-success">
            <span className="portal-stat-label">Konfirmasi Hadir</span>
            <span className="portal-stat-value">{stats.rsvpYesCount}</span>
            <span className="portal-stat-sub">{stats.rsvpYesPax} Pax hadir</span>
          </div>

          <div className="portal-stat-card">
            <span className="portal-stat-label">Belum Respon</span>
            <span className="portal-stat-value">{stats.rsvpPendingCount}</span>
            <span className="portal-stat-sub">Menunggu RSVP</span>
          </div>

          <div className="portal-stat-card">
            <span className="portal-stat-label">Doa &amp; Ucapan</span>
            <span className="portal-stat-value">{wishes.length}</span>
            <span className="portal-stat-sub">Pesan dari tamu</span>
          </div>
        </section>

        {/* Toolbar: Search, Filters, Actions */}
        <section className="portal-toolbar">
          {/* Top Row: Search (Left) & Actions (Right) */}
          <div className="portal-toolbar-top">
            <div className="portal-search-wrap">
              <span className="portal-search-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>
                <IconSearch size={15} />
              </span>
              <input
                type="text"
                className="portal-search-input"
                placeholder="Cari nama, nomor WA, atau meja..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="portal-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="Hapus pencarian"
                  aria-label="Hapus pencarian"
                  style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                  <IconClose size={13} />
                </button>
              )}
            </div>

            <div className="portal-toolbar-actions">
              <button
                type="button"
                className="btn-portal-secondary"
                onClick={handleExportCsv}
                title="Unduh daftar tamu ke format CSV / Excel"
              >
                <IconDownload size={14} />
                <span>Unduh CSV</span>
              </button>

              <button
                type="button"
                id="btn-open-auto-sender"
                className="btn-portal-wa-auto"
                onClick={() => setIsAutoSenderOpen(true)}
                title="Asisten kirim undangan WhatsApp cepat berurutan"
              >
                <IconSend size={14} />
                <span>Asisten Kirim Cepat WA</span>
              </button>

              <button
                type="button"
                className="btn-portal-primary"
                onClick={handleOpenAddModal}
              >
                <span>+</span>
                <span>Tambah Tamu</span>
              </button>
            </div>
          </div>

          {/* Divider */}
          <div className="portal-toolbar-divider" />

          {/* Bottom Row: Filter Tabs (Left) & Results Info (Right) */}
          <div className="portal-toolbar-bottom">
            <div className="portal-filter-tabs">
              <button
                type="button"
                className={`portal-filter-tab ${
                  activeFilter === 'all' ? 'active' : ''
                }`}
                onClick={() => setActiveFilter('all')}
              >
                Semua
                <span className="badge-count">{stats.totalGuests}</span>
              </button>
              <button
                type="button"
                className={`portal-filter-tab ${
                  activeFilter === 'wa_unsent' ? 'active' : ''
                }`}
                onClick={() => setActiveFilter('wa_unsent')}
              >
                Belum Kirim
                <span className="badge-count">{stats.waPendingCount}</span>
              </button>
              <button
                type="button"
                className={`portal-filter-tab ${
                  activeFilter === 'wa_sent' ? 'active' : ''
                }`}
                onClick={() => setActiveFilter('wa_sent')}
              >
                Sudah Kirim
                <span className="badge-count">{stats.waSentCount}</span>
              </button>
              <button
                type="button"
                className={`portal-filter-tab ${
                  activeFilter === 'rsvp_yes' ? 'active' : ''
                }`}
                onClick={() => setActiveFilter('rsvp_yes')}
              >
                Hadir
                <span className="badge-count">{stats.rsvpYesCount}</span>
              </button>
              <button
                type="button"
                className={`portal-filter-tab ${
                  activeFilter === 'rsvp_pending' ? 'active' : ''
                }`}
                onClick={() => setActiveFilter('rsvp_pending')}
              >
                Belum RSVP
                <span className="badge-count">{stats.rsvpPendingCount}</span>
              </button>
            </div>

            <div className="portal-toolbar-meta">
              <span className="portal-results-count">
                Menampilkan <strong>{filteredGuests.length}</strong> dari {guests.length} tamu
              </span>
              {(searchQuery || activeFilter !== 'all') && (
                <button
                  type="button"
                  className="portal-reset-filter-btn"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveFilter('all');
                  }}
                >
                  Reset Filter
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Empty State */}
        {filteredGuests.length === 0 && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: 'var(--portal-radius-lg)',
              border: '1px solid var(--portal-card-border)',
              padding: '3rem 1.5rem',
              textAlign: 'center',
              color: 'var(--portal-text-muted)',
            }}
          >
            <h3
              style={{
                fontSize: '1.125rem',
                fontWeight: 700,
                color: 'var(--portal-text-main)',
                margin: '0 0 0.5rem 0',
              }}
            >
              Tidak ada tamu yang sesuai
            </h3>
            <p style={{ fontSize: '0.875rem', margin: 0 }}>
              {searchQuery
                ? `Tidak ditemukan hasil untuk "${searchQuery}". Coba kata kunci lain.`
                : 'Belum ada tamu pada kategori filter ini.'}
            </p>
          </div>
        )}

        {/* 1. Desktop & Tablet Table View */}
        {filteredGuests.length > 0 && (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th style={{ width: '28%' }}>Tamu</th>
                  <th style={{ width: '22%' }}>Kategori &amp; Meja</th>
                  <th style={{ width: '17%' }}>Status Kirim WA</th>
                  <th style={{ width: '17%' }}>Status RSVP</th>
                  <th style={{ width: '16%', textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredGuests.map((guest) => {
                  const invStatus = guest.invitation?.status;
                  const isSent = guest.isWaSent;

                  return (
                    <tr key={guest.id}>
                      <td>
                        <div className="portal-guest-name">{guest.name}</div>
                        <div className="portal-guest-contact">
                          {guest.phoneNumber ? (
                            <span>WA: {normalizeWhatsAppPhone(guest.phoneNumber)}</span>
                          ) : (
                            <span style={{ color: '#9ca3af' }}>Tanpa nomor WA</span>
                          )}
                          {guest.customGreeting && (
                            <span
                              style={{
                                fontStyle: 'italic',
                                color: 'var(--portal-text-light)',
                                fontSize: '0.75rem',
                              }}
                            >
                              &quot;{guest.customGreeting}&quot;
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                          <span
                            className={`portal-badge ${
                              guest.category === 'VIP'
                                ? 'badge-vip'
                                : 'badge-regular'
                            }`}
                          >
                            {guest.category}
                          </span>
                          <span className="portal-badge badge-regular">
                            {guest.maxPax} Pax
                          </span>
                          {guest.tableNumber && (
                            <span className="portal-badge badge-regular">
                              Meja {guest.tableNumber}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        {isSent ? (
                          <span className="portal-badge badge-sent">
                            Terkirim
                          </span>
                        ) : (
                          <span className="portal-badge badge-pending">
                            Belum Terkirim
                          </span>
                        )}
                      </td>

                      <td>
                        {invStatus === 'RSVP_YES' && (
                          <span className="portal-badge badge-rsvp-yes">
                            Hadir ({guest.invitation?.rsvpPax || guest.maxPax} Pax)
                          </span>
                        )}
                        {invStatus === 'RSVP_NO' && (
                          <span className="portal-badge badge-rsvp-no">
                            Tidak Hadir
                          </span>
                        )}
                        {(!invStatus ||
                          invStatus === 'PENDING' ||
                          invStatus === 'SENT' ||
                          invStatus === 'OPENED') && (
                          <span className="portal-badge badge-rsvp-pending">
                            Belum Respon
                          </span>
                        )}
                      </td>

                      <td>
                        <div
                          className="table-actions"
                          style={{ justifyContent: 'flex-end' }}
                        >
                          <button
                            type="button"
                            className={`btn-wa-action ${
                              isSent ? 'wa-sent' : 'wa-unsent'
                            }`}
                            onClick={() => handleShareWhatsApp(guest)}
                            title={isSent ? 'Kirim ulang via WhatsApp' : 'Kirim via WhatsApp'}
                          >
                            <IconSend size={13} />
                            <span>{isSent ? 'Kirim Ulang' : 'Kirim WA'}</span>
                          </button>

                          <button
                            type="button"
                            className="btn-icon-action"
                            onClick={() => handleCopyMessage(guest)}
                            title="Salin Pesan Undangan Lengkap"
                            aria-label="Salin Pesan"
                          >
                            <IconCopy size={14} />
                          </button>

                          <button
                            type="button"
                            className="btn-icon-action"
                            onClick={() => handleCopyLink(guest)}
                            title="Salin Tautan Undangan"
                            aria-label="Salin Tautan"
                          >
                            <IconLink size={14} />
                          </button>

                          <button
                            type="button"
                            className="btn-icon-action"
                            onClick={() => handleOpenEditModal(guest)}
                            title="Edit Tamu"
                            aria-label="Edit Tamu"
                          >
                            <IconEdit size={14} />
                          </button>

                          <button
                            type="button"
                            className="btn-icon-action danger"
                            onClick={() => setDeletingGuest(guest)}
                            title="Hapus Tamu"
                            aria-label="Hapus Tamu"
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. Mobile Card List (< 769px) */}
        {filteredGuests.length > 0 && (
          <div className="portal-card-list">
            {filteredGuests.map((guest) => {
              const invStatus = guest.invitation?.status;
              const isSent = guest.isWaSent;

              return (
                <div
                  key={guest.id}
                  className={`portal-guest-card ${
                    isSent ? 'card-sent' : 'card-highlight-urgent'
                  }`}
                >
                  <div className="portal-card-header">
                    <div>
                      <div className="portal-card-title">{guest.name}</div>
                      <div className="portal-card-meta" style={{ marginTop: '0.25rem' }}>
                        {guest.phoneNumber ? (
                          <span>WA: {guest.phoneNumber}</span>
                        ) : (
                          <span style={{ color: '#9ca3af' }}>Tanpa nomor WA</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`portal-badge ${
                        guest.category === 'VIP' ? 'badge-vip' : 'badge-regular'
                      }`}
                    >
                      {guest.category}
                    </span>
                  </div>

                  <div className="portal-card-badges">
                    <span className="portal-badge badge-regular">
                      {guest.maxPax} Pax
                    </span>
                    {guest.tableNumber && (
                      <span className="portal-badge badge-regular">
                        Meja {guest.tableNumber}
                      </span>
                    )}

                    {isSent ? (
                      <span className="portal-badge badge-sent">WA Terkirim</span>
                    ) : (
                      <span className="portal-badge badge-pending">
                        WA Belum Terkirim
                      </span>
                    )}

                    {invStatus === 'RSVP_YES' && (
                      <span className="portal-badge badge-rsvp-yes">
                        Hadir ({guest.invitation?.rsvpPax || guest.maxPax} Pax)
                      </span>
                    )}
                    {invStatus === 'RSVP_NO' && (
                      <span className="portal-badge badge-rsvp-no">
                        Tidak Hadir
                      </span>
                    )}
                    {(!invStatus ||
                      invStatus === 'PENDING' ||
                      invStatus === 'SENT' ||
                      invStatus === 'OPENED') && (
                      <span className="portal-badge badge-rsvp-pending">
                        Belum Respon
                      </span>
                    )}
                  </div>

                  {/* Big Thumb-Friendly WhatsApp Button */}
                  <button
                    type="button"
                    className={`portal-card-wa-btn ${
                      isSent ? 'wa-sent' : 'wa-unsent'
                    }`}
                    onClick={() => handleShareWhatsApp(guest)}
                  >
                    <IconSend size={15} />
                    <span>
                      {isSent ? 'Kirim Ulang Undangan WA' : 'Kirim Undangan WhatsApp'}
                    </span>
                  </button>

                  <div className="portal-card-actions-sub">
                    <button
                      type="button"
                      className="portal-sub-btn"
                      onClick={() => handleCopyMessage(guest)}
                      title="Salin isi pesan undangan WhatsApp"
                    >
                      <IconCopy size={13} />
                      <span>Salin Pesan</span>
                    </button>
                    <button
                      type="button"
                      className="portal-sub-btn"
                      onClick={() => handleCopyLink(guest)}
                      title="Salin tautan web undangan saja"
                    >
                      <IconLink size={13} />
                      <span>Salin Link</span>
                    </button>

                    <div style={{ display: 'flex', gap: '0.375rem' }}>
                      <button
                        type="button"
                        className="portal-sub-btn"
                        onClick={() => handleOpenEditModal(guest)}
                      >
                        <IconEdit size={13} />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        className="portal-sub-btn danger"
                        onClick={() => setDeletingGuest(guest)}
                      >
                        <IconTrash size={13} />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Doa & Ucapan Tamu Section */}
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.25rem 1.35rem',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
            marginTop: '1.5rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1rem',
              borderBottom: '1px solid #f1f5f9',
              paddingBottom: '0.75rem',
            }}
          >
            <div>
              <h2
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 700,
                  color: '#0f172a',
                  margin: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                }}
              >
                <span>Doa &amp; Ucapan Tamu ({wishes.length})</span>
              </h2>
              <p
                style={{
                  margin: '0.2rem 0 0',
                  fontSize: '0.8125rem',
                  color: '#64748b',
                }}
              >
                Untaian doa restu dan ucapan selamat yang dikirimkan oleh tamu undangan.
              </p>
            </div>

            {wishes.length > 0 && (
              <div style={{ position: 'relative', width: '220px' }}>
                <input
                  type="text"
                  placeholder="Cari doa atau nama..."
                  value={wishSearchQuery}
                  onChange={(e) => setWishSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    fontSize: '0.78rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    outline: 'none',
                    background: '#f8fafc',
                  }}
                />
              </div>
            )}
          </div>

          {filteredWishes.length > 0 ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: '0.875rem',
                maxHeight: '440px',
                overflowY: 'auto',
                paddingRight: '0.25rem',
              }}
            >
              {filteredWishes.map((w) => {
                const initial = (w.name || 'T').charAt(0).toUpperCase();
                return (
                  <div
                    key={w.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '0.875rem 1rem',
                      background: '#ffffff',
                      boxShadow: '0 2px 6px rgba(0, 0, 0, 0.02)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: '#fef3c7',
                            border: '1px solid #d97706',
                            color: '#92400e',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                          }}
                        >
                          {initial}
                        </div>
                        <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>
                          {w.name}
                        </strong>
                      </div>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        {new Date(w.createdAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.8125rem',
                        lineHeight: 1.55,
                        color: '#334155',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {w.message}
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.625rem', paddingTop: '0.35rem', borderTop: '1px dashed #f1f5f9' }}>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(`"${w.message}" — ${w.name}`);
                            showToast('Pesan doa berhasil disalin!');
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#64748b',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          padding: '0.2rem 0.4rem',
                          borderRadius: '4px',
                        }}
                        title="Salin ucapan untuk WhatsApp / Story"
                      >
                        <IconCopy size={13} />
                        <span>Salin Ucapan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingWish(w)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#e11d48',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          padding: '0.2rem 0.4rem',
                          borderRadius: '4px',
                        }}
                        title="Hapus ucapan spam atau typo"
                      >
                        <IconTrash size={13} />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                textAlign: 'center',
                padding: '2rem 1rem',
                color: '#94a3b8',
                fontSize: '0.875rem',
                fontStyle: 'italic',
              }}
            >
              {wishSearchQuery ? 'Tidak ada doa yang cocok dengan pencarian.' : 'Belum ada ucapan doa yang dikirim oleh tamu undangan.'}
            </div>
          )}
        </section>
      </main>

      {/* Floating Action Button for Mobile */}
      <button
        type="button"
        className="portal-fab"
        onClick={handleOpenAddModal}
        aria-label="Tambah Tamu Baru"
      >
        <span style={{ fontSize: '1.75rem', lineHeight: 1 }}>+</span>
      </button>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="portal-toast" role="status">
          <IconCheck size={15} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Modal Add / Edit Guest */}
      {(isAddModalOpen || editingGuest) && (
        <div className="portal-modal-backdrop" onClick={() => {
          setIsAddModalOpen(false);
          setEditingGuest(null);
        }}>
          <div
            className="portal-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="portal-modal-header">
              <h2 className="portal-modal-title">
                {editingGuest ? 'Edit Data Tamu' : 'Tambah Tamu Baru'}
              </h2>
              <button
                type="button"
                className="portal-modal-close"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingGuest(null);
                }}
                aria-label="Tutup"
              >
                <IconClose size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitGuest}>
              <div className="portal-form-group">
                <label className="portal-form-label">Nama Lengkap Tamu *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Contoh: Budi Santoso & Pasangan"
                  className="portal-form-input"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                />
              </div>

              <div className="portal-form-group">
                <label className="portal-form-label">Kategori Tamu</label>
                <select
                  className="portal-form-select"
                  value={formData.category}
                  onChange={(e) =>
                    setFormData({ ...formData, category: e.target.value })
                  }
                >
                  <option value="REGULAR">REGULAR (Tamu Umum / Reguler)</option>
                  <option value="VIP">VIP (Tamu Kehormatan)</option>
                  <option value="VVIP">VVIP (Tamu Utama)</option>
                  <option value="FAMILY">FAMILY (Keluarga Besar Mempelai)</option>
                  <option value="FAMILY_GROOM">FAMILY_GROOM (Keluarga Mempelai Pria)</option>
                  <option value="FAMILY_BRIDE">FAMILY_BRIDE (Keluarga Mempelai Wanita)</option>
                  <option value="FRIEND">FRIEND (Teman / Sahabat)</option>
                  <option value="COLLEAGUE">COLLEAGUE (Rekan Kerja / Kantor)</option>
                  <option value="CREW_VENDOR">CREW_VENDOR (E-Pass Kru / Vendor: Band, WO, MUA, Catering — Tanpa Kurangi Kuota Tamu)</option>
                </select>
              </div>

              <div className="portal-form-group">
                <label className="portal-form-label">Nomor WhatsApp</label>
                <input
                  type="tel"
                  placeholder="Contoh: 081234567890 atau 62812..."
                  className="portal-form-input"
                  value={formData.phoneNumber}
                  onChange={(e) =>
                    setFormData({ ...formData, phoneNumber: e.target.value })
                  }
                />
                <div className="portal-form-hint">
                  Undangan dapat langsung dikirim ke nomor ini lewat tombol Kirim WA.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="portal-form-group">
                  <label className="portal-form-label">Jumlah Kuota (Pax)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="portal-form-input"
                    value={formData.maxPax}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        maxPax: parseInt(e.target.value, 10) || 1,
                      })
                    }
                  />
                </div>

                <div className="portal-form-group">
                  <label className="portal-form-label">Nomor Meja</label>
                  <input
                    type="text"
                    placeholder="Opsional (misal: A-1)"
                    className="portal-form-input"
                    value={formData.tableNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, tableNumber: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="portal-form-group">
                <label className="portal-form-label">Pesan Tambahan Khusus (Opsional)</label>
                <textarea
                  rows={2}
                  placeholder="Pesan salam personal untuk tamu ini..."
                  className="portal-form-textarea"
                  value={formData.customGreeting}
                  onChange={(e) =>
                    setFormData({ ...formData, customGreeting: e.target.value })
                  }
                />
              </div>

              <div className="portal-modal-actions">
                <button
                  type="button"
                  className="btn-portal-secondary"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingGuest(null);
                  }}
                  disabled={isSaving}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-portal-primary"
                  disabled={isSaving}
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Tamu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirm Delete */}
      {deletingGuest && (
        <div className="portal-modal-backdrop" onClick={() => setDeletingGuest(null)}>
          <div
            className="portal-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '420px' }}
          >
            <div className="portal-modal-header">
              <h2 className="portal-modal-title" style={{ color: '#b91c1c' }}>
                Hapus Tamu
              </h2>
              <button
                type="button"
                className="portal-modal-close"
                onClick={() => setDeletingGuest(null)}
                aria-label="Tutup"
              >
                <IconClose size={16} />
              </button>
            </div>

            <p style={{ fontSize: '0.9375rem', lineHeight: 1.5, margin: '0 0 1.25rem 0' }}>
              Apakah Anda yakin ingin menghapus <strong>{deletingGuest.name}</strong> dari daftar tamu? Tautan undangannya tidak akan dapat digunakan lagi.
            </p>

            <div className="portal-modal-actions">
              <button
                type="button"
                className="btn-portal-secondary"
                onClick={() => setDeletingGuest(null)}
                disabled={isSaving}
              >
                Batal
              </button>
              <button
                type="button"
                style={{
                  background: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 'var(--portal-radius-md)',
                  padding: '0.625rem 1.125rem',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
                onClick={handleConfirmDelete}
                disabled={isSaving}
              >
                {isSaving ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Wish Confirmation Modal */}
      {deletingWish && (
        <div
          className="portal-modal-overlay"
          onClick={() => {
            if (!isDeletingWish) setDeletingWish(null);
          }}
        >
          <div
            className="portal-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '420px' }}
          >
            <div className="portal-modal-header">
              <h2 className="portal-modal-title" style={{ color: '#b91c1c' }}>
                Hapus Ucapan
              </h2>
              <button
                type="button"
                className="portal-modal-close"
                onClick={() => setDeletingWish(null)}
                disabled={isDeletingWish}
                aria-label="Tutup"
              >
                <IconClose size={16} />
              </button>
            </div>

            <p style={{ fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 0.85rem 0' }}>
              Hapus ucapan dari <strong>{deletingWish.name}</strong>?
            </p>

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '0.625rem 0.75rem',
                fontSize: '0.8rem',
                color: '#475569',
                fontStyle: 'italic',
                marginBottom: '1.25rem',
                wordBreak: 'break-word',
              }}
            >
              &ldquo;{deletingWish.message}&rdquo;
            </div>

            <div className="portal-modal-actions">
              <button
                type="button"
                className="btn-portal-secondary"
                onClick={() => setDeletingWish(null)}
                disabled={isDeletingWish}
              >
                Batal
              </button>
              <button
                type="button"
                style={{
                  background: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 'var(--portal-radius-md)',
                  padding: '0.625rem 1.125rem',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: isDeletingWish ? 'not-allowed' : 'pointer',
                }}
                onClick={handleConfirmDeleteWish}
                disabled={isDeletingWish}
              >
                {isDeletingWish ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Auto-Sender Queue Modal */}
      <WhatsAppAutoSenderModal
        isOpen={isAutoSenderOpen}
        onClose={() => setIsAutoSenderOpen(false)}
        event={event}
        guests={guests}
        accessKey={accessKey}
        onGuestStatusUpdated={handleGuestStatusUpdated}
        getInvitationUrl={getInvitationUrl}
      />

      {/* Client Review Modal (Auto-prompts post-wedding + manual button) */}
      <PortalReviewModal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        eventId={event.id}
        accessKey={accessKey}
        lockedCoupleName={initialReviewState?.lockedCoupleName || event.title}
        formattedEventDate={eventDateFormatted}
        existingReview={submittedReview}
        onReviewSubmitted={(rev) => {
          setSubmittedReview(rev);
          showToast('Terima kasih! Ulasan Anda sudah tampil di IRVITE.');
        }}
      />
    </div>
  );
}

