import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Clock3, MapPin, PackageSearch, Search, ShieldCheck } from "lucide-react";
import { DropOffPoints } from "../../../../packages/shared/src/index.js";
import styles from "../styles/Footer.module.css";

export function Footer() {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  const submitQuickSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    navigate(`/items${params.size ? `?${params}` : ""}`);
  };

  return (
    <footer className={styles.footer}>
      <section className={styles.amberBand} aria-label="Pencarian cepat katalog">
        <div className={styles.amberInner}>
          <div className={styles.amberCopy}>
            <h2>Temukan Barang Anda Lebih Cepat</h2>
            <p>Telusuri laporan kehilangan dan temuan aktif di area Universitas Pradita.</p>
          </div>
          <form className={styles.footerSearch} onSubmit={submitQuickSearch} role="search">
            <label className={styles.srOnly} htmlFor="footer-search-input">Cari barang di katalog</label>
            <input
              id="footer-search-input"
              type="search"
              placeholder="Ketik nama barang atau lokasi kampus..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" aria-label="Cari di katalog">
              <Search size={17} aria-hidden="true" />
              <span>Cari Katalog</span>
            </button>
          </form>
        </div>
      </section>

      <div className={styles.mainFooter}>
        <div className={styles.inner}>
          <div className={styles.brandCol}>
            <Link to="/" className={styles.brand}>
              <span className={styles.brandBadge} aria-hidden="true"><PackageSearch size={18} /></span>
              <span>Pradita<strong>Find</strong></span>
            </Link>
            <p>
              PraditaFind adalah pusat pelaporan, pencocokan, dan serah terima barang hilang atau temuan bagi sivitas akademika Universitas Pradita.
            </p>
            <div className={styles.campusMeta}>
              <span><MapPin size={15} aria-hidden="true" /> Scientia Business Park, Gading Serpong</span>
              <span><Clock3 size={15} aria-hidden="true" /> Jam serah terima: 09:00 - 19:00 WIB</span>
            </div>
          </div>

          <div className={styles.linkCol}>
            <h3>Navigasi</h3>
            <ul>
              <li><Link to="/">Beranda</Link></li>
              <li><Link to="/items">Cari Barang</Link></li>
              <li><Link to="/report?type=lost">Lapor Kehilangan</Link></li>
              <li><Link to="/report?type=found">Lapor Temuan</Link></li>
              <li><Link to="/dashboard">Dashboard Saya</Link></li>
            </ul>
          </div>

          <div className={styles.dropoffCol}>
            <h3>Titik Penyerahan Resmi</h3>
            <ul className={styles.dropoffList}>
              {DropOffPoints.map((point) => (
                <li key={point}>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <a
              className={styles.externalLink}
              href="https://pradita.ac.id"
              target="_blank"
              rel="noreferrer"
              aria-label="Situs resmi Universitas Pradita"
            >
              Situs Universitas Pradita <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className={styles.copyrightRow}>
          <div className={styles.copyrightInner}>
            <span>© 2026 Universitas Pradita</span>
            <span>Kontak pribadi pelapor terlindungi oleh sistem verifikasi.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
