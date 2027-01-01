import { notFound } from 'next/navigation';
import { fetchPublishedTemplate } from '@/api/client';
import { buildPackageDemoFixture } from '@/preview/package-demo-fixture';
import { TemplateCustomizerStudio } from '@/components/template-customizer-studio';

export const dynamic = 'force-dynamic';

export default async function PackageDemoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const template = await fetchPublishedTemplate(id);
  if (!template) notFound();

  return (
    <main>
      <TemplateCustomizerStudio
        themeCode={template.themeCode || 'GENERIC'}
        templateSlug={`custom-${id}`}
        templateDisplayName={template.name || 'Custom Template'}
        templateCategory={template.themeCode || 'Custom Exclusive'}
        initialFixture={buildPackageDemoFixture(template)}
      />
    </main>
  );
}
