import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Atur Ulang Kata Sandi | IRVITE',
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
