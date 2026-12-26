import type { Metadata } from 'next';
import ClientAccountsClient from './client-accounts-client';

export const metadata: Metadata = { title: 'Akun Klien' };

// The proxy already asks for a session; the API decides who may see this.
export default function ClientAccountsPage() {
  return <ClientAccountsClient />;
}
