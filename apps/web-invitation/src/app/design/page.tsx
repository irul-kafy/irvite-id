import type { Metadata } from 'next';
import { getCatalogTemplates, filterAvailableTemplates } from '../../catalog';
import {
  fetchPublicTemplateAvailability,
  fetchPublicTemplatePackages,
} from '../../api/client';
import { LandingNavbar } from '../../components/landing-navbar';
import { SiteFooter } from '../../components/site-footer';
import { DesignCatalogView } from './design-catalog-view';
import '../landing.css';
import '../../components/public-pages.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Semua Design Undangan Digital | IRVITE',
  description:
    'Jelajahi koleksi design undangan digital adat, fantasi, dan klasik Eropa dari IRVITE. Coba demo langsung dengan nama kalian.',
};

export default async function DesignPage() {
  const [availability, studioTemplates] = await Promise.all([
    fetchPublicTemplateAvailability(),
    fetchPublicTemplatePackages(),
  ]);
  const allTemplates = getCatalogTemplates();
  const templates =
    availability && availability.length > 0
      ? filterAvailableTemplates(allTemplates, availability)
      : allTemplates;

  return (
    <>
      <LandingNavbar currentPath="/design" />
      <main className="landing-main">
        <DesignCatalogView templates={templates} studioTemplates={studioTemplates} />
        <SiteFooter />
      </main>
    </>
  );
}
