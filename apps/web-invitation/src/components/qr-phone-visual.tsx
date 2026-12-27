import React from 'react';

const QR_PATH = (() => {
  const finder = (x: number, y: number): number | null => {
    const origins = [
      [0, 0],
      [14, 0],
      [0, 14],
    ];
    for (const [a, b] of origins) {
      const i = x - a;
      const j = y - b;
      if (i >= 0 && j >= 0 && i <= 6 && j <= 6) {
        if (i === 0 || j === 0 || i === 6 || j === 6) return 1;
        if (i > 1 && i < 5 && j > 1 && j < 5) return 1;
        return 0;
      }
      if (i >= -1 && j >= -1 && i <= 7 && j <= 7) return 0;
    }
    return null;
  };
  let seed = 7;
  let d = '';
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const f = finder(x, y);
      if (f === 1 || (f === null && seed > 1.05e9)) {
        d += `M${x} ${y}h1v1h-1z`;
      }
    }
  }
  return d;
})();

export function QrCodeSvg({ className = 'pub-qr-svg' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 21 21"
      role="img"
      aria-label="Contoh kode QR tamu"
      fill="#17201b"
    >
      <path d={QR_PATH} />
    </svg>
  );
}

export function QrGuestPhoneMock({ coupleLabel = 'Anindya & Rafi' }: { coupleLabel?: string }) {
  return (
    <div className="pub-qr-phone">
      <span className="pub-qr-phone__top">Undangan {coupleLabel}</span>
      <QrCodeSvg />
      <strong>Keluarga Bapak Hendra</strong>
      <span>5 orang, meja A-1</span>
      <small>Tunjukkan kode ini di meja penerima tamu</small>
    </div>
  );
}

export function QrCheckInPhoneMock({ count = 5 }: { count?: number }) {
  return (
    <div className="pub-qr-phone pub-qr-phone--ok">
      <span className="pub-qr-phone__top">Kehadiran</span>
      <div className="pub-qr-ok-circle" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <strong>Keluarga Bapak Hendra</strong>
      <span>{count} orang tercatat pukul 11.04</span>
      <small>Silakan menuju meja A-1</small>
    </div>
  );
}
