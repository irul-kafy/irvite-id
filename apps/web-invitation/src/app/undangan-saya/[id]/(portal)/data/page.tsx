import { ContentView } from '@/components/portal/content-view';

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ bagian?: string }> }) {
  return <ContentView group={(await searchParams).bagian} />;
}
