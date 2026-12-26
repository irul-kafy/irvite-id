import { DM_Sans, Instrument_Serif } from 'next/font/google';
import { PortalProvider } from '@/components/portal/portal-provider';
import { PortalShell } from '@/components/portal/portal-shell';

const instrumentSerif = Instrument_Serif({
  weight: '400',
  subsets: ['latin'],
  variable: '--pt-serif',
  display: 'swap',
});

const dmSans = DM_Sans({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin'],
  variable: '--pt-sans',
  display: 'swap',
});

export default async function PortalLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className={`${instrumentSerif.variable} ${dmSans.variable} prt-root`}>
      <PortalProvider key={id} eventId={id}>
        <PortalShell>{children}</PortalShell>
      </PortalProvider>
    </div>
  );
}
