'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CAPACITY_TIERS, type CapacityTier, type MasterPricingConfig } from 'pricing';
import { ScenicSection } from '../../components/scenic-section';
import { getGeneralContactUrl } from '../../utils/contact';
import { formatRupiah } from '../../utils/public-design-catalog';
import { calculateCustomBuilderTotal } from '../../utils/public-pricing-calc';

type HargaTab = 'undangan' | 'buku-tamu' | 'rakit';

const COMPARISON_ROWS: ReadonlyArray<{ label: string; values: readonly (string | boolean)[] }> = [
  { label: 'Jumlah undangan', values: ['50', '150', '300', '150', '150', '300', '600'] },
  { label: 'Semua design', values: [true, true, true, true, true, true, true] },
  { label: 'Link dengan nama tamu', values: [true, true, true, true, true, true, true] },
  { label: 'Jawaban hadir dan ucapan', values: [true, true, true, true, true, true, true] },
  { label: 'Rekening dan QRIS', values: [true, true, true, true, true, true, true] },
  { label: 'QR dan pencatatan tamu', values: [false, false, false, true, true, true, true] },
  { label: 'Petugas', values: [false, false, false, false, '1', '2', '4 + supervisor'] },
  { label: 'Stand akrilik QRIS', values: [false, false, false, false, true, true, true] },
  { label: 'Gladi sehari sebelumnya', values: [false, false, false, false, false, true, true] },
  { label: 'Data ke Google Sheet', values: [false, false, false, true, false, true, true] },
];

const FAQ_ITEMS = [
  [
    'Apa yang bisa dicoba gratis?',
    'Semua design, semua isian, sampai 30 foto dan 50 tamu. Tamu baru bisa membuka undangan setelah diaktifkan.',
  ],
  [
    'Satu undangan untuk berapa orang?',
    'Satu undangan bisa untuk satu keluarga. Jumlah orangnya kalian yang tentukan.',
  ],
  [
    'Sampai kapan undangan aktif?',
    'Umumnya sampai 30 hari setelah tanggal acara. Tanggal pastinya tertulis di dasbor.',
  ],
  [
    'Apakah isinya masih bisa diubah setelah dibayar?',
    'Bisa, dan tamu langsung melihat perubahannya. Nama link dan design hanya bisa diganti lewat admin setelah aktif.',
  ],
] as const;

export function HargaView({
  pricingConfig,
  initialTab = 'undangan',
}: {
  pricingConfig: MasterPricingConfig | null;
  initialTab?: HargaTab;
}) {
  const [tab, setTab] = useState<HargaTab>(initialTab);
  const [capacityTier, setCapacityTier] = useState<CapacityTier>(150);
  const [petugasCount, setPetugasCount] = useState(1);
  const [extraHours, setExtraHours] = useState(0);
  const [akrilik, setAkrilik] = useState(true);
  const [gladi, setGladi] = useState(false);
  const [supervisor, setSupervisor] = useState(false);

  const askWaUrl = getGeneralContactUrl(
    'Halo IRVITE, saya ingin bertanya tentang pilihan paket dan harga terbaru.',
  );

  const customCalc = useMemo(() => {
    if (!pricingConfig) return null;
    return calculateCustomBuilderTotal(pricingConfig, {
      capacityTier,
      petugasCount,
      extraHours,
      akrilik,
      gladi,
      supervisor,
    });
  }, [pricingConfig, capacityTier, petugasCount, extraHours, akrilik, gladi, supervisor]);

  const customOrderUrl = useMemo(() => {
    if (!customCalc) return null;
    const summary = customCalc.lines.map((l) => `- ${l.label}: ${formatRupiah(l.amount)}`).join('\n');
    return getGeneralContactUrl(
      `Halo IRVITE, saya tertarik paket rakit sendiri:\n${summary}\nEstimasi total: ${formatRupiah(customCalc.total)}`,
    );
  }, [customCalc]);

  const undanganCards = pricingConfig
    ? pricingConfig.undanganShowcaseCards.filter((c) => c.active !== false)
    : [];
  const bukuTamuCodes = ['SEWA_SISTEM', 'INTIMATE', 'SIGNATURE', 'MAJESTIC'] as const;
  const bukuTamuCards = pricingConfig
    ? bukuTamuCodes
        .map((code) => ({ code, item: pricingConfig.presetPackages[code] }))
        .filter((x) => x.item && x.item.active !== false)
    : [];

  return (
    <>
      <div className="pub-shell">
        <div className="pub-page-hero">
          <h1>Harga</h1>
          <p>Mengisi dan mencoba gratis. Bayar satu kali saat undangan siap diaktifkan.</p>
        </div>
      </div>

      <section className="pub-cream-band" style={{ marginTop: 0 }}>
        <div className="pub-shell">
          {!pricingConfig ? (
            <div className="pub-price-error">
              <p style={{ margin: 0, fontWeight: 600 }}>
                Daftar harga terbaru belum bisa dimuat saat ini.
              </p>
              <p style={{ margin: 0, color: '#5a655e', fontSize: 14 }}>
                Silakan hubungi admin di WhatsApp untuk mendapatkan informasi harga resmi.
              </p>
              {askWaUrl && (
                <a
                  href={askWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pub-btn pub-btn--primary"
                >
                  Tanya harga di WhatsApp
                </a>
              )}
            </div>
          ) : (
            <>
              <div className="pub-tabs-flat" role="tablist" aria-label="Jenis paket">
                {(
                  [
                    ['undangan', 'Undangan digital'],
                    ['buku-tamu', 'Dengan buku tamu'],
                    ['rakit', 'Rakit sendiri'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    className="pub-tab-pill"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === 'undangan' && (
                <div>
                  <div className="pub-pk">
                    {undanganCards.map((card) => (
                      <article
                        key={card.id}
                        className={`pub-pk__col ${card.popular ? 'is-fav' : ''}`}
                      >
                        <h3>{card.name}</h3>
                        <p className="pub-pk__sub">
                          {card.popular ? 'Pilihan favorit' : card.tagline}
                        </p>
                        <div className="pub-pk__hg">
                          {card.originalPrice > card.price && (
                            <del>{formatRupiah(card.originalPrice)}</del>
                          )}
                          <b>{formatRupiah(card.price)}</b>
                        </div>
                        <p className="pub-pk__kp">Sampai {card.capacityTier} undangan</p>
                        <Link
                          href="/undangan-saya/baru"
                          className={`pub-btn ${card.popular ? 'pub-btn--primary' : ''} pub-pk__cta`}
                        >
                          Pilih {card.name}
                        </Link>
                      </article>
                    ))}
                  </div>
                  <div className="pub-pk-footer">
                    <b>Semua paket ini sudah termasuk</b>
                    <ul>
                      <li><span aria-hidden="true">✓</span> Semua design</li>
                      <li><span aria-hidden="true">✓</span> Link dengan nama tamu</li>
                      <li><span aria-hidden="true">✓</span> Jawaban hadir dan ucapan</li>
                      <li><span aria-hidden="true">✓</span> Rekening dan QRIS</li>
                    </ul>
                    <p>1 undangan bisa untuk satu keluarga. Harga coret adalah harga sebelum promo.</p>
                  </div>
                </div>
              )}

              {tab === 'buku-tamu' && (
                <div>
                  <div className="pub-pk pub-pk--4">
                    {bukuTamuCards.map(({ code, item }) => (
                      <article
                        key={code}
                        className={`pub-pk__col ${item.popular ? 'is-fav' : ''}`}
                      >
                        <h3>{item.name}</h3>
                        <p className="pub-pk__sub">
                          {item.popular ? 'Paling diminati' : item.tagline}
                        </p>
                        <div className="pub-pk__hg">
                          {item.originalPrice > item.price && (
                            <del>{formatRupiah(item.originalPrice)}</del>
                          )}
                          <b>{formatRupiah(item.price)}</b>
                        </div>
                        <ul className="pub-pk__feats">
                          {(item.features ?? []).slice(0, 4).map((f) => (
                            <li key={f}><span aria-hidden="true">✓</span> {f}</li>
                          ))}
                        </ul>
                        <Link
                          href="/undangan-saya/baru"
                          className={`pub-btn ${item.popular ? 'pub-btn--primary' : ''} pub-pk__cta`}
                        >
                          Pilih {item.name}
                        </Link>
                      </article>
                    ))}
                  </div>
                  <div className="pub-pk-footer">
                    <b>Semua paket buku tamu sudah termasuk</b>
                    <ul>
                      <li><span aria-hidden="true">✓</span> Undangan digital penuh</li>
                      <li><span aria-hidden="true">✓</span> QR tamu &amp; pencatatan lokasi</li>
                      <li><span aria-hidden="true">✓</span> Rekap kehadiran Excel</li>
                    </ul>
                  </div>
                </div>
              )}

              {tab === 'rakit' && customCalc && (
                <div className="pub-rkt">
                  <div className="pub-rkt__left">
                    <fieldset className="pub-rkt__fs">
                      <legend>Jumlah undangan</legend>
                      <div className="pub-kap">
                        {CAPACITY_TIERS.map((tier) => (
                          <label key={tier}>
                            <input
                              type="radio"
                              name="kap"
                              value={tier}
                              checked={capacityTier === tier}
                              onChange={() => setCapacityTier(tier)}
                            />
                            <b>{tier}</b>
                            <small>{formatRupiah(pricingConfig.serviceRates.capacityPrices[tier] ?? 0)}</small>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="pub-br">
                      <span>
                        Petugas pemindai
                        <small>{formatRupiah(pricingConfig.serviceRates.petugasUnit)} / orang (maks. 6 jam)</small>
                      </span>
                      <div className="pub-counter-row" style={{ margin: 0 }}>
                        <button
                          type="button"
                          aria-label="Kurangi petugas"
                          disabled={petugasCount <= 0}
                          onClick={() => {
                            const next = Math.max(0, petugasCount - 1);
                            setPetugasCount(next);
                            if (next === 0) setExtraHours(0);
                          }}
                        >
                          −
                        </button>
                        <output>{petugasCount}</output>
                        <button
                          type="button"
                          aria-label="Tambah petugas"
                          disabled={petugasCount >= 8}
                          onClick={() => setPetugasCount((c) => Math.min(8, c + 1))}
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="pub-br">
                      <span>
                        Jam tambahan petugas
                        <small>{formatRupiah(pricingConfig.serviceRates.petugasExtraHour)} / jam / petugas</small>
                      </span>
                      <div className="pub-counter-row" style={{ margin: 0 }}>
                        <button
                          type="button"
                          aria-label="Kurangi jam tambahan"
                          disabled={petugasCount === 0 || extraHours <= 0}
                          onClick={() => setExtraHours((h) => Math.max(0, h - 1))}
                        >
                          −
                        </button>
                        <output>{extraHours}</output>
                        <button
                          type="button"
                          aria-label="Tambah jam tambahan"
                          disabled={petugasCount === 0 || extraHours >= 6}
                          onClick={() => setExtraHours((h) => Math.min(6, h + 1))}
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <label className="pub-br" style={{ cursor: 'pointer' }}>
                      <span>
                        Stand akrilik QRIS
                        <small>{formatRupiah(pricingConfig.serviceRates.akrilik)}</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={akrilik}
                        onChange={(e) => setAkrilik(e.target.checked)}
                      />
                    </label>

                    <label className="pub-br" style={{ cursor: 'pointer' }}>
                      <span>
                        Gladi sehari sebelumnya
                        <small>{formatRupiah(pricingConfig.serviceRates.gladi)}</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={gladi}
                        onChange={(e) => setGladi(e.target.checked)}
                      />
                    </label>

                    <label className="pub-br" style={{ cursor: 'pointer' }}>
                      <span>
                        Supervisor lapangan
                        <small>{formatRupiah(pricingConfig.serviceRates.supervisor)}</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={supervisor}
                        onChange={(e) => setSupervisor(e.target.checked)}
                      />
                    </label>
                  </div>

                  <aside className="pub-rkt__aside">
                    <span style={{ fontSize: 13, color: '#cfe0d6' }}>Estimasi total</span>
                    <div className="pub-builder-total__amount">
                      {formatRupiah(customCalc.total)}
                    </div>
                    <ul className="pub-builder-lines">
                      {customCalc.lines.map((line) => (
                        <li key={line.label}>
                          <span>{line.label}</span>
                          <strong>{formatRupiah(line.amount)}</strong>
                        </li>
                      ))}
                    </ul>
                    {customOrderUrl ? (
                      <a
                        href={customOrderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pub-btn pub-btn--gold"
                      >
                        Lanjut dengan rakitan ini
                      </a>
                    ) : (
                      <Link href="/undangan-saya/baru" className="pub-btn pub-btn--gold">
                        Lanjut dengan rakitan ini
                      </Link>
                    )}
                  </aside>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="pub-section pub-shell">
        <div className="pub-section-head">
          <h2>Bandingkan isi paket</h2>
        </div>
        <div className="pub-compare-wrap" role="region" aria-label="Tabel perbandingan paket">
          <table className="pub-compare-table">
            <thead>
              <tr>
                <td />
                {['Sacred 50', 'Sacred 150', 'Sacred 300', 'Mandiri', 'Intimate', 'Signature', 'Majestic'].map(
                  (name) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.values.map((val, idx) => (
                    <td key={`${row.label}-${idx}`}>
                      {val === true ? '✓' : val === false ? '–' : val}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ScenicSection variant="ranah">
        <div className="pub-scenic__split">
          <h2>Cara membayar</h2>
          <ol className="pub-pay-steps">
            <li>
              <strong>Pilih paket di portal</strong>
              <span>Setelah undangan kalian siap.</span>
            </li>
            <li>
              <strong>Kirim kode pesanan</strong>
              <span>Tombolnya membuka WhatsApp admin dengan pesan yang sudah terisi.</span>
            </li>
            <li>
              <strong>Bayar sesuai petunjuk admin</strong>
              <span>Undangan aktif dan tanda air hilang setelah pembayaran dikonfirmasi.</span>
            </li>
          </ol>
        </div>

        <div className="pub-faq-card">
          <h2>Pertanyaan soal harga</h2>
          <div className="pub-faq">
            {FAQ_ITEMS.map(([q, a]) => (
              <details key={q}>
                <summary>
                  <span>{q}</span>
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </ScenicSection>

      <div className="pub-shell">
        <section className="pub-closing">
          <h2>Mulai gratis dulu</h2>
          <p>Pilih paketnya nanti, saat undangan sudah siap dikirim.</p>
          <div className="pub-cta-row">
            <Link href="/undangan-saya/baru" className="pub-btn pub-btn--gold">
              Buat Undangan
            </Link>
            {askWaUrl && (
              <a
                href={askWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-btn pub-btn--outline-light"
              >
                Tanya admin di WhatsApp
              </a>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
