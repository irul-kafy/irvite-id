import Link from 'next/link';
import { getGeneralContactUrl } from '../utils/contact';

const DEFAULT_MSG_GENERAL = 'Halo IRVITE, saya tertarik dengan layanan undangan digitalnya.';

export function SiteFooter({ contactMessage = DEFAULT_MSG_GENERAL }: { contactMessage?: string } = {}) {
  const contactUrl = getGeneralContactUrl(contactMessage);

  return (
    <footer>
      <div className="shell footer-inner">
        <div>
          <Link className="brand light-brand" href="/">
            IRVITE
          </Link>
          <p>
            Undangan digital yang dirancang untuk dikenang.<br />
            Elegan, personal, dan terpercaya.
          </p>
        </div>
        <div className="footer-links">
          <Link href="/">Beranda Utama</Link>
          <Link href="/design">Design</Link>
          <Link href="/buku-tamu">Buku Tamu</Link>
          <Link href="/harga">Harga</Link>
          {contactUrl ? (
            <a href={contactUrl} target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          ) : (
            <span style={{ opacity: 0.5, cursor: 'not-allowed' }}>WhatsApp</span>
          )}
        </div>
        <p className="copyright">© {new Date().getFullYear()} IRVITE</p>
      </div>
    </footer>
  );
}
