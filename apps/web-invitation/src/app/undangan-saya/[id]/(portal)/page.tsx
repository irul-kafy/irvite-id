import { DashboardPage } from '@/components/portal/dashboard-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ foto?: string; dari?: string }> }) {
  const { foto, dari } = await searchParams;
  return <DashboardPage photosMissing={foto === 'belum'} fromDemo={dari === 'demo'} />;
}
