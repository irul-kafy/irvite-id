'use client';

import React, { useEffect, useState } from 'react';
import { getCatalogTemplates } from '@/catalog';
import {
  EXTRA_STUDIO_STYLE_FILTERS,
  normalizeStudioCategory,
} from '@/utils/public-design-catalog';
import { sendToPortal } from './portal-api';
import { usePortal } from './portal-context';
import { useDesigns, type DesignChoice } from './template-picker';

interface Consequences {
  lostFields: string[];
  unusedPhotos: number;
  removesDesign: boolean;
}

const BASE_STYLES = [
  ['semua', 'Semua'],
  ['adat', 'Adat'],
  ['fantasi', 'Fantasi'],
  ['eropa', 'Eropa'],
] as const;

function styleOf(design: DesignChoice): string {
  if (design.isStudio) {
    return normalizeStudioCategory(design.category).id;
  }
  const c = design.category.toLowerCase();
  if (c.includes('adat') || c.includes('jawa') || c.includes('minang') || c.includes('bali') || c.includes('sunda')) {
    return 'adat';
  }
  if (c.includes('eropa') || c.includes('barok') || c.includes('royal') || c.includes('klasik')) {
    return 'eropa';
  }
  return 'fantasi';
}

interface ChangeDesignProps {
  onDone?: () => void;
  footerSlot?: (node: React.ReactNode, warn: boolean) => void;
}

/** Try any available coded design or admin Studio template in the live right preview BEFORE saving. */
export function ChangeDesign({ onDone }: ChangeDesignProps) {
  const {
    event,
    reload,
    askToSignIn,
    tryThemeCode,
    setTryThemeCode,
    tryTemplateId,
    setTryTemplateId,
    setPreviewNote,
    setPreviewWarn,
  } = usePortal();
  const designs = useDesigns();
  const [search, setSearch] = useState('');
  const [style, setStyle] = useState<string>('semua');
  const [consequences, setConsequences] = useState<Consequences | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentCode = event.template?.themeCode ?? '';
  const currentTemplateId = event.template?.id ?? '';
  const list = Array.isArray(designs) ? designs : null;
  const hasStudioDesigns = Boolean(list?.some((d) => d.isStudio));
  const presentExtras = hasStudioDesigns
    ? EXTRA_STUDIO_STYLE_FILTERS.filter((extra) =>
        list?.some((d) => d.isStudio && normalizeStudioCategory(d.category).id === extra.id),
      ).map((extra) => [extra.id, extra.label] as const)
    : [];
  const styles = hasStudioDesigns
    ? [...BASE_STYLES, ...presentExtras, ['studio', 'Studio'] as const]
    : BASE_STYLES;

  const isTryingStudio = Boolean(tryTemplateId && tryTemplateId !== currentTemplateId);
  const isTryingCoded = Boolean(!tryTemplateId && tryThemeCode && tryThemeCode !== currentCode);
  const isNew = isTryingStudio || isTryingCoded;
  const catalog = getCatalogTemplates();
  const selectedDesign =
    (tryTemplateId
      ? list?.find((d) => d.templateId === tryTemplateId)
      : (list ?? (catalog as DesignChoice[])).find(
          (d) => !d.isStudio && d.themeCode === (tryThemeCode ?? currentCode),
        )) ?? null;

  // Revert preview when leaving Tampilan without saving.
  useEffect(() => {
    return () => {
      setTryThemeCode(null);
      setTryTemplateId(null);
      setPreviewNote(null);
      setPreviewWarn(false);
    };
  }, [setTryThemeCode, setTryTemplateId, setPreviewNote, setPreviewWarn]);

  // Update preview caption & warning bar whenever trying another design.
  useEffect(() => {
    if (!isNew) {
      setPreviewNote(null);
      setPreviewWarn(false);
      return;
    }
    const name = selectedDesign?.displayName ?? tryThemeCode ?? 'Template Studio';
    if (consequences && (consequences.lostFields.length > 0 || consequences.removesDesign)) {
      const parts: string[] = [];
      if (consequences.removesDesign) parts.push('Desain studio undangan dihapus.');
      if (consequences.lostFields.length > 0) {
        parts.push(`Tidak ikut pindah: ${consequences.lostFields.join(', ')}.`);
      }
      setPreviewNote(`${name}: ${parts.join(' ')}`);
      setPreviewWarn(true);
    } else {
      setPreviewNote(`${name}, belum disimpan`);
      setPreviewWarn(false);
    }
  }, [isNew, tryThemeCode, selectedDesign, consequences, setPreviewNote, setPreviewWarn]);

  const isCurrentDesign = (d: DesignChoice) =>
    d.isStudio
      ? Boolean(currentTemplateId && d.templateId === currentTemplateId)
      : !event.canOpenStudio && d.themeCode === currentCode;

  const tryDesign = async (design: DesignChoice) => {
    setError(null);
    if (isCurrentDesign(design)) {
      setTryThemeCode(null);
      setTryTemplateId(null);
      setConsequences(null);
      return;
    }
    if (design.templateId) {
      setTryThemeCode(null);
      setTryTemplateId(design.templateId);
    } else {
      setTryTemplateId(null);
      setTryThemeCode(design.themeCode);
    }
    setConsequences(null);
    setChecking(true);
    const query = design.templateId
      ? `templateId=${encodeURIComponent(design.templateId)}`
      : `themeCode=${encodeURIComponent(design.themeCode)}`;
    const answer = await sendToPortal<Consequences>(`${event.id}/template-change?${query}`);
    setChecking(false);
    if (!answer.ok) {
      if (answer.signedOut) askToSignIn();
      setError(answer.message);
      return;
    }
    setConsequences(answer.data);
  };

  const cancel = () => {
    setTryThemeCode(null);
    setTryTemplateId(null);
    setConsequences(null);
    setError(null);
    onDone?.();
  };

  const save = async () => {
    if (!isNew) return;
    setBusy(true);
    setError(null);
    const body = tryTemplateId
      ? { templateId: tryTemplateId }
      : { themeCode: tryThemeCode };
    const answer = await sendToPortal(`${event.id}/template`, {
      method: 'PUT',
      body,
    });
    if (!answer.ok) {
      setError(answer.message);
      if (answer.signedOut) askToSignIn();
      setBusy(false);
      return;
    }
    await reload();
    setTryThemeCode(null);
    setTryTemplateId(null);
    setConsequences(null);
    setBusy(false);
    onDone?.();
  };

  const filtered = list
    ? list.filter((d) => {
        const matchesStyle =
          style === 'semua' ||
          (style === 'studio' ? d.isStudio : styleOf(d) === style);
        const q = search.trim().toLowerCase();
        const matchesQuery = !q || `${d.displayName} ${d.category}`.toLowerCase().includes(q);
        return matchesStyle && matchesQuery;
      })
    : [];

  const warnText = consequences
    ? [
        consequences.removesDesign ? 'Desain studio undangan ini dihapus dan tidak bisa dikembalikan.' : '',
        consequences.lostFields.length > 0 ? `Tidak ikut pindah: ${consequences.lostFields.join(', ')}.` : '',
        consequences.unusedPhotos > 0
          ? `${consequences.unusedPhotos} foto tetap tersimpan walau tidak tampil.`
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  return (
    <>
      <div className="prt-fb">
        <label className="prt-cri">
          <svg className="prt-i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama desain"
            aria-label="Cari nama desain"
          />
        </label>

        <div className="prt-seg" role="group" aria-label="Gaya desain">
          {styles.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={style === key} onClick={() => setStyle(key)}>
              {label}
            </button>
          ))}
        </div>

        {designs === null ? (
          <p role="status" className="prt-muted">
            Memuat desain…
          </p>
        ) : designs === 'failed' ? (
          <p role="alert" className="ca-error">
            Desain belum bisa dimuat. Periksa internet Anda, lalu muat ulang halaman ini.
          </p>
        ) : (
          <div className="prt-dg" role="group" aria-label="Daftar desain">
            {filtered.length === 0 ? (
              <p className="prt-dg-empty">Tidak ada desain yang cocok. Ubah kata pencarian atau gayanya.</p>
            ) : (
              filtered.map((design) => {
                const { themeCode, displayName, category, thumbnailPath, demoPath, templateId, isStudio } = design;
                const key = templateId ? `studio:${templateId}` : themeCode;
                const isCurrent = isCurrentDesign(design);
                const isTrying = templateId
                  ? templateId === tryTemplateId && !isCurrent
                  : !tryTemplateId && themeCode === tryThemeCode && !isCurrent;
                const isPressed = isTrying || (!isNew && isCurrent);
                return (
                  <div key={key}>
                    <button
                      type="button"
                      className="prt-dk"
                      aria-pressed={isPressed}
                      onClick={() => void tryDesign(design)}
                    >
                      <span className={`prt-dt${thumbnailPath ? '' : ' prt-dt--empty'}`}>
                        {thumbnailPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbnailPath} alt="" loading="lazy" />
                        ) : (
                          <span>Studio</span>
                        )}
                      </span>
                      <b>{displayName}</b>
                      <small>{isStudio ? 'Bisa diedit di Studio' : category}</small>
                      {isCurrent ? (
                        <em>Dipakai</em>
                      ) : isTrying ? (
                        <em className="prt-dk__cb">Sedang dicoba</em>
                      ) : null}
                    </button>
                    <a href={demoPath} target="_blank" rel="noopener" className="prt-link-demo">
                      Lihat demo<span className="pt-hidden"> {displayName}</span>
                    </a>
                  </div>
                );
              })
            )}
          </div>
        )}

        {error ? (
          <p role="alert" className="ca-error" style={{ marginTop: '1rem' }}>
            {error}
          </p>
        ) : null}
      </div>

      <footer className={isNew ? 'prt-cb' : undefined}>
        <div className="prt-kk">
          <b>
            {isNew
              ? `Mencoba ${selectedDesign?.displayName ?? tryThemeCode ?? 'Template Studio'}`
              : (event.template?.name ??
                (event.designLive
                  ? 'Desain Studio'
                  : event.hasDesignDraft
                    ? 'Draf Studio (belum ditayangkan)'
                    : 'Belum ada desain'))}
          </b>
          <small>
            {isNew
              ? checking
                ? 'Memeriksa isian yang ikut pindah…'
                : warnText || 'Semua isi Anda ikut pindah.'
              : 'Desain yang dipakai sekarang'}
          </small>
        </div>
        {isNew ? (
          <button type="button" className="prt-btn prt-btn--batal" disabled={busy} onClick={cancel}>
            Batal
          </button>
        ) : null}
        <button
          type="button"
          className="prt-btn prt-btn--p"
          disabled={busy || checking || !isNew}
          onClick={() => void save()}
        >
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
      </footer>
    </>
  );
}
