'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import './system-check.css';

interface Check {
  label: string;
  category?: string;
  ok: boolean;
  status?: 'pass' | 'warn' | 'fail';
  httpStatus?: number;
  latencyMs?: number;
  target?: string;
  detail: string;
}

const STATUS_LABEL: Record<'pass' | 'warn' | 'fail', string> = {
  pass: 'Lolos',
  warn: 'Peringatan',
  fail: 'Gagal',
};

export default function SystemCheckPage() {
  const router = useRouter();
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(false);
  const [checkedAt, setCheckedAt] = useState('');
  const [error, setError] = useState('');
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) { router.replace('/login'); return; }
        if (!response.ok) throw new Error('Sesi belum dapat diverifikasi. Periksa koneksi API lalu muat ulang.');
        const { user } = await response.json();
        if (user?.role !== 'SUPER_ADMIN') {
          router.replace('/dashboard');
          return;
        }
        setAuthorized(true);
      })
      .catch((e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [router]);

  async function runChecks() {
    setRunning(true);
    setError('');
    try {
      const response = await fetch('/api/system-check', { cache: 'no-store', signal: AbortSignal.timeout(25000) });
      if (response.status === 401) { router.replace('/login'); return; }
      if (response.status === 403) { router.replace('/dashboard'); return; }
      if (!response.ok) throw new Error('Pemeriksaan belum berhasil. Periksa koneksi server lalu coba lagi.');
      const result: { checks: Check[] } = await response.json();
      const cameraOk = window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
      setChecks([
        ...result.checks,
        {
          label: 'Browser scanner',
          category: 'Perangkat',
          ok: cameraOk,
          status: cameraOk ? 'pass' : 'warn',
          detail: cameraOk
            ? 'API kamera tersedia. Izin dan kamera fisik diuji saat membuka scanner event.'
            : 'Gunakan HTTPS atau localhost. Input kode manual tetap tersedia.',
        },
      ]);
      setCheckedAt(new Date().toLocaleString('id-ID'));
    } catch (e) {
      setChecks([]);
      setError(e instanceof Error ? e.message : 'Pemeriksaan gagal.');
    } finally {
      setRunning(false);
    }
  }

  const passCount = checks.filter((c) => (c.status ?? (c.ok ? 'pass' : 'fail')) === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => (c.status ?? (c.ok ? 'pass' : 'fail')) === 'fail').length;

  return (
    <section className="system-check">
      <p className="system-check__eyebrow">IRVITE / OPERASIONAL WEB</p>
      <h1>Pengecekan Sistem</h1>
      <p className="system-check__intro">
        Diagnostik menyeluruh lintas infrastruktur, modul operasional admin, dan konektivitas web publik sebelum mengelola undangan atau menerima tamu.
      </p>
      <button className="system-check__button" disabled={!authorized || running} onClick={runChecks}>
        {running ? 'Memeriksa semua layanan…' : 'Jalankan pengecekan'}
      </button>

      <div aria-live="polite" aria-busy={running}>
        {error && <p className="system-check__error" role="alert">{error}</p>}
        {checkedAt && !error && (
          <div className="system-check__summary-row">
            <p className="system-check__timestamp">
              Hasil pada {checkedAt}. Tekan kembali untuk memperbarui.
            </p>
            {checks.length > 0 && (
              <div className="system-check__summary-pills">
                <span className="system-check__pass">Lolos: {passCount}</span>
                {warnCount > 0 && <span className="system-check__warn">Peringatan: {warnCount}</span>}
                {failCount > 0 && <span className="system-check__fail">Gagal: {failCount}</span>}
              </div>
            )}
          </div>
        )}

        <ul className="system-check__results">
          {checks.map((check) => {
            const resolvedStatus: 'pass' | 'warn' | 'fail' =
              check.status ?? (check.ok ? 'pass' : 'fail');
            const badgeClass =
              resolvedStatus === 'pass'
                ? 'system-check__pass'
                : resolvedStatus === 'warn'
                  ? 'system-check__warn'
                  : 'system-check__fail';
            return (
              <li key={check.label}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="system-check__meta-top">
                    {check.category && (
                      <span className="system-check__category">{check.category}</span>
                    )}
                    {typeof check.httpStatus === 'number' && (
                      <span className="system-check__telemetry">HTTP {check.httpStatus}</span>
                    )}
                    {typeof check.latencyMs === 'number' && (
                      <span className="system-check__telemetry">{check.latencyMs} ms</span>
                    )}
                  </div>
                  <h2>{check.label}</h2>
                  <p>{check.detail}</p>
                  {check.target && (
                    <p className="system-check__target">{check.target}</p>
                  )}
                </div>
                <span className={badgeClass}>{STATUS_LABEL[resolvedStatus]}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <section className="system-check__next">
        <h2>Uji alur acara</h2>
        <p>
          Status layanan tidak menggantikan uji acara. Dari event uji, periksa impor tamu, undangan umum/personal, RSVP, scan QR bertahap, dan ekspor laporan. Scanner berjalan langsung di browser HP atau laptop.
        </p>
        <Link href="/events">Buka daftar event →</Link>
      </section>
    </section>
  );
}
