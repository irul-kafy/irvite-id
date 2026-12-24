'use client';

import React, { useEffect, useState } from 'react';
import { loadClientOrders, orderDetailLine, orderStatusLabel, type ClientOrder } from './client-orders';

const note: React.CSSProperties = { margin: 0, color: '#64748b' };

/** `orders`: undefined while loading, null when loading failed. */
export function ClientOrdersView({ orders }: { orders: ClientOrder[] | null | undefined }) {
  return (
    <section
      style={{
        padding: '1.35rem',
        borderRadius: '16px',
        background: '#FFFFFF',
        border: '1px solid rgba(25, 56, 44, 0.12)',
      }}
    >
      <h2 style={{ margin: '0 0 1rem', fontSize: '1.15rem', color: '#19382C' }}>
        Pesanan Saya{orders ? ` (${orders.length})` : ''}
      </h2>
      {orders === undefined ? (
        <p style={note}>Memuat pesanan...</p>
      ) : orders === null ? (
        <p role="alert" style={{ margin: 0, color: '#b91c1c' }}>
          Pesanan belum bisa dimuat. Muat ulang halaman.
        </p>
      ) : orders.length === 0 ? (
        <p style={note}>Belum ada pesanan. Pesanan yang Anda kirim setelah masuk akun akan tampil di sini.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {orders.map((order) => (
            <div
              key={order.referenceCode}
              style={{
                minWidth: 0,
                overflowWrap: 'anywhere',
                padding: '0.85rem 1rem',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem 1rem',
                }}
              >
                <strong style={{ color: '#19382C' }}>{order.referenceCode}</strong>
                <span
                  style={{
                    padding: '0.22rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    background: order.status === 'CANCELLED' ? '#fef2f2' : '#ecf3ef',
                    color: order.status === 'CANCELLED' ? '#991b1b' : '#19382C',
                  }}
                >
                  {orderStatusLabel(order.status)}
                </span>
              </div>
              {order.title ? <div style={{ marginTop: '0.3rem', color: '#14221B' }}>{order.title}</div> : null}
              <div style={{ marginTop: '0.2rem', fontSize: '0.8rem', color: '#64748b' }}>{orderDetailLine(order)}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function ClientOrdersSection() {
  const [orders, setOrders] = useState<ClientOrder[] | null>();

  useEffect(() => {
    let cancelled = false;
    void loadClientOrders().then((result) => {
      if (!cancelled) setOrders(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <ClientOrdersView orders={orders} />;
}
