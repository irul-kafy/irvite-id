/**
 * Normalizes a phone number for WhatsApp wa.me links:
 * - Strips all non-digit characters (+, spaces, hyphens, parentheses)
 * - Converts leading '0' to Indonesian country code '62' (e.g. 0812... -> 62812...)
 * - Preserves existing country code if already starts with non-zero (e.g. 62812...)
 */
export function normalizeWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return '62' + digits.slice(1);
  }
  return digits;
}

export const DEFAULT_GUEST_WA_TEMPLATE = [
  'Kepada Yth. Bapak/Ibu/Saudara/i {nama},',
  '',
  'Tanpa mengurangi rasa hormat, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir di acara bahagia kami: {acara}.',
  '',
  'Informasi lengkap dan konfirmasi kehadiran (RSVP) dapat diakses melalui tautan undangan berikut:',
  '{link}',
  '',
  'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.',
  '',
  'Terima kasih.',
].join('\n');

export function renderGuestMessageTemplate(
  template: string,
  vars: {
    guestName: string;
    eventTitle: string;
    canonicalUrl: string;
    customGreeting?: string | null;
  },
): string {
  const hasLink = /\{\{?\s*link\s*\}?\}/i.test(template);
  const rendered = template
    .replace(/\{\{?\s*nama\s*\}?\}/gi, vars.guestName)
    .replace(/\{\{?\s*acara\s*\}?\}/gi, vars.eventTitle)
    .replace(/\{\{?\s*link\s*\}?\}/gi, vars.canonicalUrl)
    .replace(/\{\{?\s*sapaan\s*\}?\}/gi, vars.customGreeting?.trim() ?? '');

  if (hasLink) {
    return rendered.trim();
  }
  return `${rendered.trim()}\n\n${vars.canonicalUrl}`.trim();
}

/**
 * Build a WhatsApp share URL using the wa.me pattern.
 * If phoneNumber is provided, targets that phone directly: https://wa.me/<phone>?text=...
 * If phoneNumber is omitted, falls back to https://wa.me/?text=... so user chooses recipient in WhatsApp.
 */
export function buildWhatsAppShareUrl(
  guestName: string,
  eventTitle: string,
  canonicalUrl: string,
  phoneNumber?: string | null,
  customGreeting?: string | null,
  messageTemplate?: string | null,
): string {
  const cleanTemplate = messageTemplate?.trim() ?? '';
  const hasGreetingTag = /\{\{?\s*sapaan\s*\}?\}/i.test(cleanTemplate);
  let message: string;

  if (cleanTemplate && (!customGreeting?.trim() || hasGreetingTag)) {
    message = renderGuestMessageTemplate(cleanTemplate, {
      guestName,
      eventTitle,
      canonicalUrl,
      customGreeting,
    });
  } else if (customGreeting && customGreeting.trim()) {
    message = [
      `Kepada Yth. Bapak/Ibu/Saudara/i ${guestName},`,
      '',
      customGreeting.trim(),
      '',
      'Silakan buka tautan undangan berikut:',
      canonicalUrl,
      '',
      'Terima kasih.',
    ].join('\n');
  } else {
    message = renderGuestMessageTemplate(DEFAULT_GUEST_WA_TEMPLATE, {
      guestName,
      eventTitle,
      canonicalUrl,
    });
  }

  const cleanPhone = normalizeWhatsAppPhone(phoneNumber);
  const target = cleanPhone ? `${cleanPhone}` : '';
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

/**
 * Spintax / dynamic variations for invitation messages to prevent Meta anti-spam bulk duplication triggers.
 * Rotates through naturally phrased Indonesian greetings, body texts, and closings.
 */
export function generateSpintaxMessage(
  guestName: string,
  eventTitle: string,
  canonicalUrl: string,
  variantIndex: number = 0,
  customGreeting?: string | null,
): string {
  if (customGreeting && customGreeting.trim()) {
    return [
      `Kepada Yth. Bapak/Ibu/Saudara/i ${guestName},`,
      '',
      customGreeting.trim(),
      '',
      'Silakan buka tautan undangan berikut:',
      canonicalUrl,
      '',
      'Terima kasih.',
    ].join('\n');
  }

  const variations = [
    // Variant 0: Formal & Tradisional
    [
      `Kepada Yth. Bapak/Ibu/Saudara/i ${guestName},`,
      '',
      `Tanpa mengurangi rasa hormat, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir di acara bahagia kami: ${eventTitle}.`,
      '',
      'Informasi lengkap dan konfirmasi kehadiran (RSVP) dapat diakses melalui tautan undangan berikut:',
      canonicalUrl,
      '',
      'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.',
      '',
      'Terima kasih.',
    ],
    // Variant 1: Hangat & Penuh Syukur
    [
      `Salam hangat untuk ${guestName},`,
      '',
      `Dengan penuh rasa syukur dan sukacita, kami mengundang Anda untuk turut merayakan momen istimewa kami: ${eventTitle}.`,
      '',
      'Detail acara resmi dan konfirmasi kehadiran dapat dilihat melalui tautan berikut:',
      canonicalUrl,
      '',
      'Kehadiran serta untaian doa restu Anda adalah pelengkap kebahagiaan kami.',
      '',
      'Terima kasih.',
    ],
    // Variant 2: Keluarga & Sahabat
    [
      `Kepada ${guestName} & Keluarga,`,
      '',
      `Menjelang hari bahagia kami: ${eventTitle}, kami sangat mengharapkan kehadiran Anda sekeluarga untuk berbagi kebahagiaan bersama kami.`,
      '',
      'Silakan buka tautan undangan digital kami:',
      canonicalUrl,
      '',
      'Terima kasih banyak atas perhatian, doa, dan dukungannya.',
    ],
    // Variant 3: Ringkas & Elegan
    [
      `Yth. ${guestName},`,
      '',
      `Kami mengundang Anda untuk menghadiri perayaan hari bahagia kami: ${eventTitle}.`,
      '',
      'Tautan undangan dan konfirmasi kehadiran (RSVP):',
      canonicalUrl,
      '',
      'Besar harapan kami Anda dapat hadir dan merayakan bersama kami. Terima kasih.',
    ],
  ];

  const selected = variations[Math.abs(variantIndex) % variations.length];
  return selected.join('\n');
}

/**
 * Builds the URL for the In-Browser automated sender.
 * Targets web.whatsapp.com/send directly for a streamlined desktop tab dispatcher.
 */
export function buildAutoSenderWhatsAppUrl(
  guestName: string,
  eventTitle: string,
  canonicalUrl: string,
  phoneNumber?: string | null,
  variantIndex: number = 0,
  customGreeting?: string | null,
  isMobile: boolean = false,
): string {
  const cleanPhone = normalizeWhatsAppPhone(phoneNumber);
  const message = generateSpintaxMessage(
    guestName,
    eventTitle,
    canonicalUrl,
    variantIndex,
    customGreeting,
  );
  const target = cleanPhone ? `${cleanPhone}` : '';
  if (isMobile) {
    return `https://api.whatsapp.com/send?phone=${target}&text=${encodeURIComponent(message)}`;
  }
  return `https://web.whatsapp.com/send?phone=${target}&text=${encodeURIComponent(message)}`;
}

/**
 * Exports portal guests to CSV formatted string compatible with Excel / Google Sheets
 */
export interface CsvGuestRow {
  name: string;
  category: string;
  phoneNumber?: string | null;
  tableNumber?: string | null;
  maxPax: number;
  isWaSent: boolean;
  rsvpStatus: string;
  rsvpPax?: number | null;
  invitationUrl: string;
}

export function generateGuestsCsv(guests: CsvGuestRow[]): string {
  const headers = [
    'Nama Tamu',
    'Kategori',
    'Nomor WhatsApp',
    'Nomor Meja',
    'Pax',
    'Status Kirim WA',
    'Status RSVP',
    'Pax Hadir',
    'Link Undangan',
  ];

  const escapeCsv = (str: string | number | null | undefined): string => {
    if (str === null || str === undefined) return '""';
    const s = String(str).replace(/"/g, '""');
    return `"${s}"`;
  };

  const rows = guests.map((g) => [
    escapeCsv(g.name),
    escapeCsv(g.category),
    escapeCsv(g.phoneNumber || '-'),
    escapeCsv(g.tableNumber || '-'),
    escapeCsv(g.maxPax),
    escapeCsv(g.isWaSent ? 'Sudah Terkirim' : 'Belum Terkirim'),
    escapeCsv(g.rsvpStatus),
    escapeCsv(g.rsvpPax !== null && g.rsvpPax !== undefined ? g.rsvpPax : '-'),
    escapeCsv(g.invitationUrl),
  ]);

  // Include UTF-8 BOM so Excel opens accents and special characters without corruption
  return '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

/**
 * Builds a public invitation URL with a custom recipient / group greeting (?to=...).
 * If recipientName is empty, returns the clean basePublicUrl.
 */
export function buildPublicCustomInvitationUrl(
  basePublicUrl: string,
  recipientName?: string | null,
): string {
  const cleanBase = basePublicUrl.trim().replace(/[?&]+$/, '');
  if (!recipientName || typeof recipientName !== 'string') {
    return cleanBase;
  }

  const sanitized = recipientName
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();

  if (!sanitized) {
    return cleanBase;
  }

  const separator = cleanBase.includes('?') ? '&' : '?';
  return `${cleanBase}${separator}to=${encodeURIComponent(sanitized)}`;
}

export type PublicBroadcastTone = 'formal' | 'casual' | 'social' | 'islamic';

/**
 * Generates ready-to-edit broadcast invitation wording for sharing a public link
 * to WhatsApp groups, alumni/office communities, or social media followers.
 */
export function generatePublicBroadcastMessage(
  recipientLabel: string | null | undefined,
  eventTitle: string,
  publicUrl: string,
  tone: PublicBroadcastTone = 'formal',
): string {
  const targetUrl = buildPublicCustomInvitationUrl(publicUrl, recipientLabel);
  const displayRecipient =
    recipientLabel && recipientLabel.trim()
      ? recipientLabel.trim().slice(0, 60)
      : 'Bapak/Ibu/Saudara/i & Sahabat Terkasih';

  switch (tone) {
    case 'casual':
      return [
        `Halo teman-teman ${displayRecipient}!`,
        '',
        `Dengan penuh kebahagiaan, kami mau berbagi kabar baik dan mengundang ${displayRecipient} ke hari spesial kami: ${eventTitle}.`,
        '',
        'Info lengkap lokasi & jadwal acara bisa langsung dibuka di sini ya:',
        targetUrl,
        '',
        'Ditunggu kehadiran & doa restunya ya! Terima kasih banyak.',
      ].join('\n');

    case 'social':
      return [
        `Hai ${displayRecipient}!`,
        '',
        `Sebuah babak baru segera dimulai — kami dengan senang hati mengundang ${displayRecipient} untuk ikut merayakan ${eventTitle}.`,
        '',
        'Yuk lihat detail lengkap undangan digital kami di link berikut:',
        targetUrl,
        '',
        'Terima kasih atas dukungan, perhatian, dan doa baiknya!',
      ].join('\n');

    case 'islamic':
      return [
        "Assalamu'alaikum Warahmatullahi Wabarakatuh",
        '',
        `Kepada Yth. ${displayRecipient},`,
        `Dengan memohon rahmat dan ridho Allah SWT, kami bermaksud mengundang ${displayRecipient} untuk hadir dan memberikan doa restu pada acara kami: ${eventTitle}.`,
        '',
        'Tautan undangan digital resmi dapat diakses melalui link berikut:',
        targetUrl,
        '',
        'Merupakan suatu kehormatan dan kebahagiaan bagi kami atas kehadiran serta doa restunya.',
        "Wassalamu'alaikum Warahmatullahi Wabarakatuh.",
      ].join('\n');

    case 'formal':
    default:
      return [
        `Kepada Yth. ${displayRecipient},`,
        '',
        `Tanpa mengurangi rasa hormat, kami bermaksud mengundang ${displayRecipient} untuk berbagi sukacita serta doa restu di hari bahagia kami: ${eventTitle}.`,
        '',
        'Informasi lengkap jadwal & lokasi acara dapat diakses melalui tautan undangan berikut:',
        targetUrl,
        '',
        'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila berkenan hadir dan memberikan doa restu.',
        '',
        'Terima kasih.',
      ].join('\n');
  }
}

/**
 * Builds a broadcast message using a pre-addressed URL (such as /i/<code>
 * for a group RSVP link) verbatim without appending a redundant ?to= parameter.
 */
export function generateGroupInvitationShareMessage(
  recipientLabel: string | null | undefined,
  eventTitle: string,
  invitationUrl: string,
  tone: PublicBroadcastTone = 'formal',
): string {
  const targetUrl = invitationUrl.trim();
  const displayRecipient =
    recipientLabel && recipientLabel.trim()
      ? recipientLabel.trim().slice(0, 60)
      : 'Bapak/Ibu/Saudara/i & Sahabat Terkasih';

  switch (tone) {
    case 'casual':
      return [
        `Halo teman-teman ${displayRecipient}!`,
        '',
        `Dengan penuh kebahagiaan, kami mau berbagi kabar baik dan mengundang ${displayRecipient} ke hari spesial kami: ${eventTitle}.`,
        '',
        'Info lengkap lokasi & jadwal acara bisa langsung dibuka di sini ya:',
        targetUrl,
        '',
        'Ditunggu kehadiran & doa restunya ya! Terima kasih banyak.',
      ].join('\n');

    case 'social':
      return [
        `Hai ${displayRecipient}!`,
        '',
        `Sebuah babak baru segera dimulai — kami dengan senang hati mengundang ${displayRecipient} untuk ikut merayakan ${eventTitle}.`,
        '',
        'Yuk lihat detail lengkap undangan digital kami di link berikut:',
        targetUrl,
        '',
        'Terima kasih atas dukungan, perhatian, dan doa baiknya!',
      ].join('\n');

    case 'islamic':
      return [
        "Assalamu'alaikum Warahmatullahi Wabarakatuh",
        '',
        `Kepada Yth. ${displayRecipient},`,
        `Dengan memohon rahmat dan ridho Allah SWT, kami bermaksud mengundang ${displayRecipient} untuk hadir dan memberikan doa restu pada acara kami: ${eventTitle}.`,
        '',
        'Tautan undangan digital resmi dapat diakses melalui link berikut:',
        targetUrl,
        '',
        'Merupakan suatu kehormatan dan kebahagiaan bagi kami atas kehadiran serta doa restunya.',
        "Wassalamu'alaikum Warahmatullahi Wabarakatuh.",
      ].join('\n');

    case 'formal':
    default:
      return [
        `Kepada Yth. ${displayRecipient},`,
        '',
        `Tanpa mengurangi rasa hormat, kami bermaksud mengundang ${displayRecipient} untuk berbagi sukacita serta doa restu di hari bahagia kami: ${eventTitle}.`,
        '',
        'Informasi lengkap jadwal & lokasi acara dapat diakses melalui tautan undangan berikut:',
        targetUrl,
        '',
        'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila berkenan hadir dan memberikan doa restu.',
        '',
        'Terima kasih.',
      ].join('\n');
  }
}

/**
 * Builds a WhatsApp share URL specifically tailored for sharing a public invitation link
 * to a WhatsApp Group, Community, or Social Media audience.
 */
export function buildPublicGroupWhatsAppShareUrl(
  recipientLabel: string | null | undefined,
  eventTitle: string,
  publicUrl: string,
  tone: PublicBroadcastTone = 'formal',
  customMessageOverride?: string | null,
): string {
  const message =
    customMessageOverride && customMessageOverride.trim()
      ? customMessageOverride.trim()
      : generatePublicBroadcastMessage(recipientLabel, eventTitle, publicUrl, tone);

  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}


