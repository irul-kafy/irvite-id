'use client';

import { useEffect } from 'react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AdminGlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error('[IRVITE Admin ErrorBoundary]', error);
  }, [error]);

  const handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div
      style={{
        minHeight: '70vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        background: '#f3f6f4',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          background: '#ffffff',
          color: '#0f172a',
          border: '1px solid rgba(25, 56, 44, 0.12)',
          borderRadius: '18px',
          padding: '2rem',
          boxShadow: '0 12px 32px rgba(25, 56, 44, 0.08)',
        }}
      >
        <div
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            background: 'rgba(185, 28, 28, 0.08)',
            color: '#b91c1c',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>

        <h1
          style={{
            margin: '0 0 0.5rem',
            fontSize: '1.25rem',
            fontWeight: 700,
            color: '#17251e',
          }}
        >
          Halaman mengalami kendala sementara
        </h1>
        <p
          style={{
            margin: '0 0 1.25rem',
            fontSize: '0.875rem',
            lineHeight: 1.55,
            color: '#52645b',
          }}
        >
          Terjadi gangguan saat memuat tampilan atau sinkronisasi data terbaru setelah pembaruan sistem. Anda dapat mencoba muat ulang halaman ini.
        </p>

        {error?.message && (
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '0.75rem 0.9rem',
              borderRadius: '10px',
              background: '#f8faf9',
              border: '1px solid rgba(25, 56, 44, 0.1)',
              fontSize: '0.78rem',
              color: '#475569',
              wordBreak: 'break-word',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          >
            {error.message}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              padding: '0.625rem 1.1rem',
              borderRadius: '10px',
              border: 'none',
              background: '#19382c',
              color: '#ffffff',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Coba Muat Ulang
          </button>
          <button
            type="button"
            onClick={handleHardReload}
            style={{
              padding: '0.625rem 1.1rem',
              borderRadius: '10px',
              border: '1px solid rgba(25, 56, 44, 0.2)',
              background: '#ffffff',
              color: '#19382c',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Refresh Penuh Browser
          </button>
          <a
            href="/dashboard"
            style={{
              padding: '0.625rem 1.1rem',
              borderRadius: '10px',
              border: '1px solid transparent',
              background: 'rgba(25, 56, 44, 0.06)',
              color: '#19382c',
              fontSize: '0.875rem',
              fontWeight: 600,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Kembali ke Dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
