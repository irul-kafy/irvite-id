'use client';

import React, { useEffect, useState } from 'react';
import {
  fetchPublicTemplateAvailability,
  fetchPublicTemplatePackages,
  resolvePublicShowcaseImageUrl,
  type PublicTemplateAvailabilityItem,
  type PublicTemplatePackage,
} from '@/api/client';
import { filterAvailableTemplates, getCatalogTemplates, type CatalogTemplateItem } from '@/catalog';

export type DesignChoice = Pick<
  CatalogTemplateItem,
  'themeCode' | 'displayName' | 'category' | 'thumbnailPath' | 'demoPath'
> & {
  templateId?: string;
  isStudio?: boolean;
};

/** Combines available coded catalog templates with published admin-created Studio templates. */
export function mergeAvailableDesigns(
  catalog: readonly CatalogTemplateItem[],
  availability: readonly PublicTemplateAvailabilityItem[] | null,
  studioPackages: readonly PublicTemplatePackage[] = [],
): DesignChoice[] {
  const coded: DesignChoice[] = availability
    ? filterAvailableTemplates(catalog, availability)
    : [];
  const studio: DesignChoice[] = studioPackages.map((pkg) => ({
    themeCode: pkg.themeCode,
    displayName: pkg.name,
    category: pkg.category?.trim() ? `${pkg.category.trim()} · Studio` : 'Template Studio',
    thumbnailPath: pkg.previewImageUrl ? resolvePublicShowcaseImageUrl(pkg.previewImageUrl) : '',
    demoPath: `/templates/custom/${encodeURIComponent(pkg.id)}`,
    templateId: pkg.id,
    isStudio: true,
  }));
  return [...coded, ...studio];
}

/** The designs a client can choose now; null while loading, 'failed' without a connection. */
export function useDesigns(): DesignChoice[] | 'failed' | null {
  const [designs, setDesigns] = useState<DesignChoice[] | 'failed' | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchPublicTemplateAvailability(),
      fetchPublicTemplatePackages(),
    ]).then(([availability, studioPackages]) => {
      if (!active) return;
      if (!availability && studioPackages.length === 0) {
        setDesigns('failed');
        return;
      }
      setDesigns(mergeAvailableDesigns(getCatalogTemplates(), availability, studioPackages));
    });
    return () => {
      active = false;
    };
  }, []);
  return designs;
}

interface TemplatePickerProps {
  designs: DesignChoice[];
  value: string;
  onChange: (themeCode: string) => void;
  /** The design the invitation has now. */
  current?: string;
}

export function TemplatePicker({ designs, value, onChange, current }: TemplatePickerProps) {
  if (designs.length === 0) return <p>Belum ada desain yang bisa dipilih. Coba lagi nanti.</p>;
  return (
    <div className="pt-designs" role="radiogroup" aria-label="Desain">
      {designs.map(({ themeCode, displayName, category, thumbnailPath, demoPath }) => (
        <div key={themeCode} className={`pt-design${value === themeCode ? ' pt-design--on' : ''}`}>
          <label>
            <input
              type="radio"
              name="desain"
              value={themeCode}
              checked={value === themeCode}
              onChange={() => onChange(themeCode)}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbnailPath} alt="" loading="lazy" />
            <strong>{displayName}</strong>
            <span>{current === themeCode ? 'Dipakai sekarang' : category}</span>
          </label>
          <a href={demoPath} target="_blank" rel="noopener">
            Lihat demo<span className="pt-hidden"> {displayName}</span>
          </a>
        </div>
      ))}
    </div>
  );
}
