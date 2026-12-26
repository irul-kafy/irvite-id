import React from 'react';
import Link from 'next/link';
import './client-area.css';

interface ClientAreaShellProps {
  title: string;
  /** Without it the page stands alone, like the reset page. */
  active?: 'invitations' | 'account';
  action?: React.ReactNode;
  children: React.ReactNode;
}

const TABS = [
  { key: 'invitations', href: '/undangan-saya', label: 'Undangan Saya' },
  { key: 'account', href: '/akun', label: 'Akun' },
] as const;

export function ClientAreaShell({ title, active, action, children }: ClientAreaShellProps) {
  return (
    <div className="ca">
      <header className="ca-bar">
        <div className="ca-bar__inner">
          <Link href="/" className="ca-brand">
            IRVITE.ID
          </Link>
          {active ? (
            <nav aria-label="Menu akun" className="ca-tabs">
              {TABS.map(({ key, href, label }) => (
                <Link key={key} href={href} aria-current={key === active ? 'page' : undefined} className="ca-tab">
                  {label}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
      </header>
      <main className="ca-main">
        <div className="ca-head">
          <h1>{title}</h1>
          {action}
        </div>
        {children}
      </main>
    </div>
  );
}
