import { DashboardPage } from '@/components/portal/dashboard-page';

export default async function Page({ searchParams }: { searchParams: Promise<{ foto?: string }> }) {
  return <DashboardPage photosMissing={(await searchParams).foto === 'belum'} />;
}
