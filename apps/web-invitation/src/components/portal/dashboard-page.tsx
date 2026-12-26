'use client';

import React from 'react';
import { DashboardView } from './dashboard-view';
import { usePortal } from './portal-context';

export function DashboardPage({ photosMissing, fromDemo }: { photosMissing: boolean; fromDemo: boolean }) {
  const { event } = usePortal();
  return (
    <>
      {fromDemo ? (
        <p className="pt-notice" role="status">
          Undangan tersimpan. Data contoh yang belum Anda ganti tidak ikut disimpan, jadi lengkapi dulu di Isi data.
        </p>
      ) : null}
      {photosMissing && event.media.length === 0 ? (
        <p className="pt-notice" role="status">
          Isian tersimpan, tetapi fotonya terlalu besar untuk ikut dikirim. Unggah lagi di Isi data.
        </p>
      ) : null}
      {/* Drawn only after the browser loaded the invitation, so there is always a window. */}
      <DashboardView event={event} origin={window.location.origin} />
    </>
  );
}
