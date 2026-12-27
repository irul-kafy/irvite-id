'use client';

import React, { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { StudioShell } from 'studio';
import { getCanonicalInvitationOrigin } from '@/utils/url';
import { ADMIN_FONT_MAP } from '../../utils/admin-fonts';
import { TemplateConfigV1 } from 'studio/utils/template-studio-model';
import { pickEditingSource, type EditingSource, type VersionSummary } from 'studio/utils/studio-versions';
import '../../template-studio.css';

interface EditTemplatePageProps {
  params: Promise<{ slug: string }>;
}

interface TemplateDetail {
  id: string;
  name: string;
  themeCode: string;
  status?: string;
  config?: TemplateConfigV1 | null;
  assets?: Array<{ id: string; slot: 'thumbnail' | 'background' | 'ornament' | 'image' | 'music' | 'video' | 'videoPoster'; order: number; mimeType: string }>;
}

export default function EditTemplatePage({ params }: EditTemplatePageProps) {
  const { slug: templateId } = use(params);
  const router = useRouter();

  const [template, setTemplate] = useState<TemplateDetail | null>(null);
  const [versions, setVersions] = useState<EditingSource | null>(null);
  const [userRole, setUserRole] = useState<string>('SUPER_ADMIN');
  const [studioV2Enabled, setStudioV2Enabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        // 1. Role & feature flag verification
        const [meRes, flagRes] = await Promise.all([
          fetch('/api/auth/me'),
          fetch('/api/studio-config').catch(() => null),
        ]);
        if (meRes.status === 401) {
          router.push('/login');
          return;
        }
        if (!meRes.ok) {
          router.push('/templates');
          return;
        }

        const meData = await meRes.json();
        const role = meData.user?.role;

        if (role !== 'SUPER_ADMIN' && role !== 'TEMPLATE_EDITOR') {
          router.push('/templates');
          return;
        }
        setUserRole(role);

        const flagData = flagRes?.ok ? await flagRes.json().catch(() => ({})) : {};
        const v2Active = Boolean(flagData?.templateStudioV2);
        setStudioV2Enabled(v2Active);
        if (!v2Active) {
          return;
        }

        // 2. Fetch template detail
        const tplRes = await fetch(`/api/templates/${templateId}`);
        if (tplRes.status === 401) {
          router.push('/login');
          return;
        }
        if (tplRes.status === 404) {
          setError('Template not found');
          return;
        }
        if (tplRes.status === 403) {
          router.push('/templates');
          return;
        }
        if (!tplRes.ok) {
          const errData = await tplRes.json().catch(() => ({}));
          throw new Error(errData.message || 'Failed to fetch template');
        }

        const data: TemplateDetail = await tplRes.json();

        // 3. Versions: the studio edits the latest DRAFT when there is one, else templates.config.
        //    Read-only requests: opening and leaving the studio writes nothing.
        const versionsRes = await fetch(`/api/templates/${encodeURIComponent(templateId)}/versions?limit=100`);
        if (versionsRes.status === 401) {
          router.push('/login');
          return;
        }
        if (!versionsRes.ok) {
          const errData = await versionsRes.json().catch(() => ({}));
          console.error('[studio] GET versions failed', versionsRes.status, errData.message);
          throw new Error('Riwayat versi template gagal dimuat. Muat ulang halaman.');
        }
        const versionList = await versionsRes.json().catch(() => ({}));
        const source = pickEditingSource(Array.isArray(versionList?.data) ? (versionList.data as VersionSummary[]) : []);

        if (source.draft) {
          const draftRes = await fetch(
            `/api/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(source.draft.id)}`,
          );
          if (draftRes.status === 401) {
            router.push('/login');
            return;
          }
          if (!draftRes.ok) {
            const errData = await draftRes.json().catch(() => ({}));
            console.error('[studio] GET draft version failed', draftRes.status, errData.message);
            throw new Error('Draft template gagal dimuat. Muat ulang halaman.');
          }
          const draftVersion = await draftRes.json();
          data.config = draftVersion.config ?? data.config;
          source.draft = { ...source.draft, updatedAt: String(draftVersion.updatedAt ?? source.draft.updatedAt) };
        }

        setVersions(source);
        setTemplate(data);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'An error occurred while loading the template');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [templateId, router]);

  if (loading) {
    return (
      <div className="studio-page studio-loading">
        Loading template editor...
      </div>
    );
  }

  if (!studioV2Enabled) {
    return (
      <div className="studio-page studio-error-page">
        <h1 className="studio-error-page__title">Template Studio V2 Nonaktif</h1>
        <p className="studio-error-page__text">
          Fitur Template Studio V2 saat ini dimatikan secara default (TEMPLATE_STUDIO_V2=false).
        </p>
        <button
          type="button"
          className="studio-btn studio-btn--secondary"
          onClick={() => router.push('/templates')}
        >
          ← Kembali ke Katalog Template
        </button>
      </div>
    );
  }

  if (error || !template) {
    return (
      <div className="studio-page studio-error-page">
        <h1 className="studio-error-page__title">Unable to load template</h1>
        <p className="studio-error-page__text">{error || 'Template not found'}</p>
        <button
          type="button"
          className="studio-btn studio-btn--secondary"
          onClick={() => router.push('/templates')}
        >
          ← Back to Template Library
        </button>
      </div>
    );
  }

  return (
    <StudioShell
      mode="edit"
      templateId={template.id}
      userRole={userRole}
      previewOrigin={getCanonicalInvitationOrigin()}
      fontMap={ADMIN_FONT_MAP}
      initialData={{
        name: template.name,
        themeCode: template.themeCode,
        status: template.status,
        config: template.config,
        assets: template.assets,
        versions: versions ?? undefined,
      }}
    />
  );
}
