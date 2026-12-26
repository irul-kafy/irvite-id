'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CAPACITY_TIERS,
  createDefaultMasterPricingConfig,
  isPresetPackageCode,
  PRESET_PACKAGE_CODES,
  WEDDING_PACKAGE_CATALOG,
  type CapacityTier,
  type MasterPricingConfig,
  type OrderPricingOptionsInput,
  type SelectablePackageCode,
} from 'pricing';
import { fetchPublicPricingConfig } from '@/api/client';
import {
  formatRupiah,
  getDefaultOptionsForPackage,
  loadPackageSelectionFromSession,
} from '@/customizer/template-customizer';
import { orderDetailLine, orderStatusLabel, type ClientOrder } from '../client-orders';
import { activationChatUrl, isWaitingOrder, NEED_PLACES, packageTotal } from './activation';
import { sendToPortal } from './portal-api';
import { portalHome } from './portal-menu';
import { usePortal } from './portal-context';

function OrderCard({ order }: { order: ClientOrder }) {
  const { event } = usePortal();
  const chat = activationChatUrl(event.title, order);
  return (
    <section className="ca-section pt-activate">
      <h2>{orderStatusLabel(order.status)}</h2>
      <p>
        {order.referenceCode} · {orderDetailLine(order)}
      </p>
      <ol className="pt-steps">
        <li>Kirim kode pesanan ke admin lewat WhatsApp.</li>
        <li>Bayar sesuai petunjuk dari admin.</li>
        <li>Undangan aktif setelah pembayaran dikonfirmasi. Isinya tetap bisa Anda ubah selama menunggu.</li>
      </ol>
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className="ca-btn ca-btn--primary">
          Kirim ke WhatsApp admin
        </a>
      ) : null}
      <p>Ingin ganti paket atau batal? Sampaikan ke admin di chat yang sama.</p>
    </section>
  );
}

function Counter({ label, note, value, max, onChange }: { label: string; note: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <div className="pt-option">
      <span>
        {label}
        <small>{note}</small>
      </span>
      <span className="pt-counter">
        <button type="button" aria-label={`Kurangi ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output aria-label={label}>{value}</output>
        <button type="button" aria-label={`Tambah ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </span>
    </div>
  );
}

function PackageForm({ config }: { config: MasterPricingConfig }) {
  const { event, reload, askToSignIn } = usePortal();
  const codes = PRESET_PACKAGE_CODES.filter((code) => config.presetPackages[code].active !== false);
  const [{ packageCode, options }, setChoice] = useState<{
    packageCode: SelectablePackageCode;
    options: OrderPricingOptionsInput;
  }>(() => {
    // A package chosen on the price list earlier is chosen here too.
    const earlier = loadPackageSelectionFromSession();
    if (earlier && (earlier.packageCode === 'CUSTOM' || codes.some((code) => code === earlier.packageCode))) return earlier;
    const first = codes[0] ?? 'CUSTOM';
    return { packageCode: first, options: getDefaultOptionsForPackage(first) };
  });
  const [phone, setPhone] = useState(event.client?.phone ?? '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const included = isPresetPackageCode(packageCode) ? WEDDING_PACKAGE_CATALOG[packageCode] : null;
  const rates = config.serviceRates;
  const staff = (included?.includedPetugas ?? 0) + (options.extraPetugas ?? 0);
  const set = (over: OrderPricingOptionsInput) =>
    setChoice((now) => {
      const next = { ...now.options, ...over };
      const hasStaff = (included?.includedPetugas ?? 0) + (next.extraPetugas ?? 0) > 0;
      return { ...now, options: hasStaff ? next : { ...next, extraHoursPerPetugas: 0 } };
    });
  const total = packageTotal(packageCode, options, config);

  const send = async () => {
    if (phone.replace(/\D/g, '').length < 9) return setError('Isi nomor WhatsApp yang aktif.');
    setSending(true);
    setError(null);
    const answer = await sendToPortal(`${event.id}/activation`, {
      method: 'POST',
      body: { packageCode, options, clientWhatsapp: phone },
    });
    if (answer.ok) {
      await reload();
      window.scrollTo({ top: 0 });
    } else {
      setError(answer.message);
      if (answer.signedOut) askToSignIn();
    }
    setSending(false);
  };

  const card = (code: SelectablePackageCode, name: string, text: string, price: string, was?: string) => (
    <label key={code} className={`pt-package${packageCode === code ? ' pt-package--on' : ''}`}>
      <input
        type="radio"
        name="paket"
        value={code}
        checked={packageCode === code}
        onChange={() => setChoice({ packageCode: code, options: getDefaultOptionsForPackage(code) })}
      />
      <span className="pt-package__text">
        <strong>{name}</strong>
        <span>{text}</span>
      </span>
      <span className="pt-package__price">
        {was ? <del>{was}</del> : null}
        <strong>{price}</strong>
      </span>
    </label>
  );
  const extra = (key: 'akrilik' | 'gladi' | 'supervisor', label: string, isIncluded: boolean, price: number) => (
    <label className="pt-option">
      <span>
        {label}
        <small>{isIncluded ? 'Sudah termasuk' : `+${formatRupiah(price)}`}</small>
      </span>
      <input
        type="checkbox"
        checked={isIncluded || !!options[key]}
        disabled={isIncluded}
        onChange={(change) => set({ [key]: key === 'supervisor' ? Number(change.target.checked) : change.target.checked })}
      />
    </label>
  );

  return (
    <form
      noValidate
      className="pt-create"
      onSubmit={(submit) => {
        submit.preventDefault();
        void send();
      }}
    >
      <section className="ca-section">
        <h2>Pilih paket</h2>
        <div className="pt-packages" role="radiogroup" aria-label="Paket">
          {codes.map((code) => {
            const { name, tagline, price, originalPrice } = config.presetPackages[code];
            return card(code, name, tagline, formatRupiah(price), originalPrice > price ? formatRupiah(originalPrice) : undefined);
          })}
          {card('CUSTOM', 'Rakit Sendiri', 'Tentukan jumlah tamu dan layanannya', `mulai ${formatRupiah(rates.capacityPrices[CAPACITY_TIERS[0]])}`)}
        </div>
        {isPresetPackageCode(packageCode) ? (
          <ul className="pt-features">
            {(config.presetPackages[packageCode].features ?? included?.features ?? []).map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        ) : null}
      </section>
      <section className="ca-section">
        <h2>{packageCode === 'CUSTOM' ? 'Isi paket' : 'Tambahan'}</h2>
        <label className="pt-option">
          <span>
            Jumlah undangan
            <small>1 undangan bisa untuk sekeluarga</small>
          </span>
          <select
            value={options.capacityTier}
            onChange={(change) => set({ capacityTier: Number(change.target.value) as CapacityTier })}
          >
            {CAPACITY_TIERS.filter((tier) => tier >= (included?.baseCapacity ?? 0)).map((tier) => (
              <option key={tier} value={tier}>
                {tier}
              </option>
            ))}
          </select>
        </label>
        <Counter
          label="Petugas penerima tamu"
          note={`${included?.includedPetugas ? `${included.includedPetugas} sudah termasuk, ` : ''}+${formatRupiah(rates.petugasUnit)} per orang`}
          value={options.extraPetugas ?? 0}
          max={20}
          onChange={(extraPetugas) => set({ extraPetugas })}
        />
        {staff > 0 ? (
          <Counter
            label="Jam tambahan petugas"
            note={`+${formatRupiah(rates.petugasExtraHour)} per jam per orang`}
            value={options.extraHoursPerPetugas ?? 0}
            max={8}
            onChange={(extraHoursPerPetugas) => set({ extraHoursPerPetugas })}
          />
        ) : null}
        {extra('akrilik', 'Akrilik QRIS di meja', !!included?.includesAkrilik, rates.akrilik)}
        {extra('gladi', 'Gladi sehari sebelumnya', !!included?.includesGladi, rates.gladi)}
        {extra('supervisor', 'Supervisor di lokasi', included?.includedSupervisor === 1, rates.supervisor)}
      </section>
      <section className="ca-section">
        <div className="pt-head">
          <h2>Total</h2>
          <strong className="pt-total">{formatRupiah(total)}</strong>
        </div>
        <label className="ca-field pt-phone">
          <span>Nomor WhatsApp untuk pembayaran</span>
          <input type="tel" value={phone} maxLength={20} autoComplete="tel" onChange={(change) => setPhone(change.target.value)} />
        </label>
        <div className="pt-save">
          {error ? (
            <p role="alert" className="ca-error">
              {error}
            </p>
          ) : null}
          <button type="submit" className="ca-btn ca-btn--primary" disabled={sending}>
            {sending ? 'Membuat pesanan…' : 'Buat pesanan'}
          </button>
          <p className="ca-card__note">Belum ada pembayaran di langkah ini. Admin mengirim petunjuknya lewat WhatsApp.</p>
        </div>
      </section>
    </form>
  );
}

export function ActivationView({ config }: { config: MasterPricingConfig | null }) {
  const { event } = usePortal();
  const need = event.activationNeeds;
  return (
    <>
      <h1 className="pt-title">Aktifkan undangan</h1>
      {event.isActivated || event.status === 'ARCHIVED' ? (
        <section className="ca-panel">
          <p>
            {event.isLive
              ? 'Undangan ini sudah aktif.'
              : event.status === 'ARCHIVED'
                ? 'Undangan ini diarsipkan, jadi tidak bisa diaktifkan.'
                : event.readOnly
                  ? 'Masa aktif undangan ini sudah habis.'
                  : 'Pembayaran sudah diterima. Admin akan menerbitkan undangan Anda.'}
          </p>
          <Link href={portalHome(event.id)} className="ca-btn ca-btn--primary">
            Kembali ke Dasbor
          </Link>
        </section>
      ) : isWaitingOrder(event.order) ? (
        <OrderCard order={event.order} />
      ) : need ? (
        <section className="ca-panel">
          <p>{need.message}</p>
          <Link href={NEED_PLACES[need.code].href(event.id)} className="ca-btn ca-btn--primary">
            {NEED_PLACES[need.code].label}
          </Link>
        </section>
      ) : config ? (
        <PackageForm config={config} />
      ) : (
        <p className="ca-panel" role="status">
          Memuat harga…
        </p>
      )}
    </>
  );
}

export function ActivationPage() {
  const [config, setConfig] = useState<MasterPricingConfig | null>(null);
  useEffect(() => {
    let active = true;
    void fetchPublicPricingConfig()
      .catch(createDefaultMasterPricingConfig)
      .then((loaded) => active && setConfig(loaded));
    return () => {
      active = false;
    };
  }, []);
  return <ActivationView config={config} />;
}
