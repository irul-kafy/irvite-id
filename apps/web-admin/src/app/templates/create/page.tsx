'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { StudioShell } from 'studio';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import { ADMIN_FONT_MAP } from '../utils/admin-fonts';
import { TemplatePackageImporter } from '../components/template-package-importer';
import '../template-studio.css';

export default function CreateTemplatePage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [studioV2Enabled, setStudioV2Enabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creationMode, setCreationMode] = useState<'import' | 'manual'>('import');

  useEffect(() => {
    const checkRole = async () => {
      try {
        const [res, flagRes] = await Promise.all([
          fetch('/api/auth/me'),
          fetch('/api/studio-config').catch(() => null),
        ]);
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        if (!res.ok) {
          router.push('/templates');
          return;
        }

        const data = await res.json();
        const role = data.user?.role;

        if (role !== 'SUPER_ADMIN' && role !== 'TEMPLATE_EDITOR') {
          router.push('/templates');
          return;
        }

        const flagData = flagRes?.ok ? await flagRes.json().catch(() => ({})) : {};
        const enabled = Boolean(flagData?.templateStudioV2);
        setStudioV2Enabled(enabled);
        setCreationMode(enabled ? 'manual' : 'import');
        setAuthorized(true);
      } catch {
        router.push('/templates');
      } finally {
        setLoading(false);
      }
    };

    checkRole();
  }, [router]);

  if (loading) {
    return (
      <div className="studio-page studio-loading">
        Checking permissions...
      </div>
    );
  }

  if (!authorized) {
    return null;
  }

  if (studioV2Enabled && creationMode === 'manual') {
    return (
      <StudioShell
        mode="create"
        previewOrigin={getCanonicalInvitationOrigin()}
        fontMap={ADMIN_FONT_MAP}
        onSwitchToImport={() => setCreationMode('import')}
      />
    );
  }

  return (
    <div className="studio-page package-page">
      <header className="studio-topbar">
        <div className="studio-topbar__left">
          <button type="button" className="studio-btn studio-btn--ghost" onClick={() => router.push('/templates')}>← Katalog</button>
          <div className="studio-topbar__title-group">
            <h1 className="studio-topbar__title">Tambah Template</h1>
            <span className="studio-badge studio-badge--fixed">Import Package</span>
          </div>
        </div>
      </header>
      <div className="creation-mode-switch" role="tablist" aria-label="Cara menambah template">
        <button type="button" role="tab" aria-selected="true">Impor JSON / ZIP</button>
        <button type="button" role="tab" aria-selected="false" onClick={() => setCreationMode('manual')}>Buat dari desain dasar</button>
      </div>
      <TemplatePackageImporter />
    </div>
  );
}
