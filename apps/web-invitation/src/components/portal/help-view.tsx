import React from 'react';
import { getGeneralContactUrl } from '@/utils/contact';

const STEPS = [
  'Pilih desain di menu Tampilan.',
  'Lengkapi Isi data: nama, acara, cerita, dan foto.',
  'Lihat hasilnya lewat tombol Lihat undangan.',
  'Aktifkan undangan, lalu bagikan ke tamu.',
];

const QUESTIONS: [string, string][] = [
  [
    'Kapan undangan bisa dibuka tamu?',
    'Setelah pembayaran dikonfirmasi admin dan undangan aktif. Sebelum itu hanya Anda yang bisa melihatnya.',
  ],
  [
    'Apakah isi undangan masih bisa diubah setelah aktif?',
    'Bisa. Perubahan di Isi data langsung terlihat tamu. Nama link dan desain tidak bisa diganti sendiri setelah aktif; hubungi admin.',
  ],
  [
    'Bagaimana mengirim undangan dengan nama tamu?',
    'Buka menu Tamu, tambahkan nama tamu, lalu kirim link masing-masing lewat WhatsApp.',
  ],
  [
    'Gambar di WhatsApp masih yang lama. Kenapa?',
    'WhatsApp menyimpan gambar untuk link yang pernah dikirim. Gambar baru biasanya muncul untuk chat baru, atau beberapa hari kemudian.',
  ],
  [
    'Sampai kapan undangan aktif?',
    'Tanggalnya tertulis di Dasbor setelah undangan aktif. Sesudah itu isi undangan masih bisa Anda lihat di akun.',
  ],
];

export function HelpView() {
  const chat = getGeneralContactUrl('Halo IRVITE, saya butuh bantuan untuk undangan saya.');
  return (
    <>
      <h1 className="pt-title">Bantuan</h1>
      <section className="ca-section">
        <h2>Mulai dari sini</h2>
        <ol className="pt-steps">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <section className="ca-section">
        <h2>Pertanyaan yang sering muncul</h2>
        {QUESTIONS.map(([question, answer]) => (
          <details key={question} className="pt-faq">
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      {chat ? (
        <section className="ca-section">
          <h2>Masih bingung?</h2>
          <p>Tim kami membantu lewat WhatsApp.</p>
          <div className="ca-card__actions">
            <a href={chat} target="_blank" rel="noopener noreferrer" className="ca-btn ca-btn--primary">
              Chat admin
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
}
