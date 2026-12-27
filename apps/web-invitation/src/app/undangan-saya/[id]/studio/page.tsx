import type { Metadata } from 'next';
import { ClientStudioShell } from '@/components/studio/client-studio-shell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Studio Undangan | IRVITE',
  description: 'Susun sendiri teks, foto, warna, dan gerak undangan digital kalian.',
};

export default async function ClientStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ClientStudioShell eventId={id} />;
}
