import { PortalProvider } from '@/components/portal/portal-provider';
import { PortalShell } from '@/components/portal/portal-shell';

export default async function PortalLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PortalProvider key={id} eventId={id}>
      <PortalShell>{children}</PortalShell>
    </PortalProvider>
  );
}
