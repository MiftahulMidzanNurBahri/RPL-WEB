import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  MapPin,
  PackageCheck,
  PackageSearch,
  Search,
  ShieldCheck
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { CampusLocations, DropOffPoints } from "../../../../packages/shared/src/index.js";
import { apiRequest, type ApiData, type ApiItem, type ApiList } from "../api/client";
import { CampusZoneMap } from "../components/CampusZoneMap";
import { CategoryPlaceholder } from "../components/CategoryPlaceholder";
import { ItemCard } from "../components/ItemCard";
import { StatusBadge } from "../components/StatusBadge";
import styles from "../styles/Pages.module.css";

interface HomeSummary {
  lostActive: number;
  foundActive: number;
  returned: number;
  latestItems: ApiItem[];
}

const emptySummary: HomeSummary = {
  lostActive: 0,
  foundActive: 0,
  returned: 0,
  latestItems: []
};

export function HomePage() {
  const [summary, setSummary] = useState<HomeSummary>(emptySummary);
  const [zoneItems, setZoneItems] = useState<ApiItem[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [mapError, setMapError] = useState("");
  const [search, setSearch] = useState("");
  const [spotlightIndex, setSpotlightIndex] = useState(0);

  // Split quick-report launcher state (navigates to /report with prefilled query params)
  const [quickType, setQuickType] = useState<"lost" | "found">("lost");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickLocation, setQuickLocation] = useState<string>(CampusLocations[0]);

  const navigate = useNavigate();

  const loadHomeData = useCallback(() => {
    setSummaryLoading(true);
    setMapLoading(true);
    setSummaryError("");
    setMapError("");

    apiRequest<ApiData<HomeSummary>>("/api/dashboard/summary")
      .then((response) => {
        setSummary(response.data);
        setSpotlightIndex(0);
      })
      .catch(() => {
        setSummary(emptySummary);
        setSummaryError("Ringkasan laporan belum dapat dimuat.");
      })
      .finally(() => setSummaryLoading(false));

    apiRequest<ApiList<ApiItem>>("/api/items?page=1&pageSize=100&sort=newest")
      .then((response) => setZoneItems(response.data))
      .catch(() => {
        setZoneItems([]);
        setMapError("Data zona kampus belum dapat dimuat.");
      })
      .finally(() => setMapLoading(false));
  }, []);

  useEffect(() => {
    loadHomeData();
  }, [loadHomeData]);

  const spotlightList = summary.latestItems.slice(0, 5);
  const activeSpotlight = spotlightList.length
    ? spotlightList[spotlightIndex % spotlightList.length]
    : null;

  const cycleSpotlight = (delta: number) => {
    if (spotlightList.length < 2) return;
    setSpotlightIndex((current) => (current + delta + spotlightList.length) % spotlightList.length);
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    navigate(`/items${params.size ? `?${params}` : ""}`);
  };

  const submitQuickLauncher = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    params.set("type", quickType);
    if (quickTitle.trim()) params.set("title", quickTitle.trim());
    if (quickLocation) params.set("location", quickLocation);
    navigate(`/report?${params}`);
  };

  return (
    <div className={styles.homeRoot}>
      {/* Section 1: Warm Parchment Split Hero + Golden Amber Bottom Bar */}
      <section className={styles.heroBand}>
        <div className={styles.container}>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <div className={styles.eyebrow}>
                <span />
                PRADITAFIND | UNIVERSITAS PRADITA
              </div>
              <h1>
                BERSAMA KEMBALIKAN <span>BARANG KAMPUS.</span>
              </h1>
              <p>
                Satu ruang terpusat untuk melaporkan barang tertinggal, memeriksa temuan aktif, dan mencocokkan kepemilikan dengan aman di lingkungan kampus.
              </p>

              <form className={styles.heroSearch} onSubmit={submitSearch} role="search">
                <Search size={19} aria-hidden="true" />
                <input
                  aria-label="Cari nama barang atau lokasi kampus"
                  placeholder="Cari nama barang atau lokasi (mis. Kalkulator, Perpustakaan)"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button type="submit" aria-label="Cari di katalog">
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>

              <div className={styles.heroActions}>
                <Link className="button button--primary" to="/report?type=lost">
                  Saya Kehilangan <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link className="button button--teal" to="/report?type=found">
                  Saya Menemukan
                </Link>
              </div>
            </div>

            <div className={styles.heroSpotlight}>
              {spotlightList.length > 1 && (
                <div className={styles.spotlightNav} aria-label="Navigasi sorotan laporan">
                  <button
                    type="button"
                    aria-label="Laporan sorotan sebelumnya"
                    onClick={() => cycleSpotlight(-1)}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Laporan sorotan berikutnya"
                    onClick={() => cycleSpotlight(1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className={styles.spotlightFrame}>
                {summaryLoading ? (
                  <div className={styles.spotlightSkeleton} aria-label="Memuat sorotan laporan" />
                ) : activeSpotlight ? (
                  <>
                    <div className={styles.spotlightMedia}>
                      {activeSpotlight.imageUrl ? (
                        <img
                          src={activeSpotlight.imageUrl}
                          alt={activeSpotlight.title}
                          fetchPriority="high"
                        />
                      ) : (
                        <CategoryPlaceholder
                          category={activeSpotlight.category}
                          reportType={activeSpotlight.reportType}
                        />
                      )}
                      <StatusBadge className={styles.spotlightBadge} status={activeSpotlight.status} />
                    </div>
                    <div className={styles.spotlightCaption}>
                      <div>
                        <small>
                          {activeSpotlight.category ?? (activeSpotlight.reportType === "found" ? "Temuan Kampus" : "Kehilangan")}
                          {" · "}
                          {spotlightIndex + 1}/{spotlightList.length}
                        </small>
                        <strong>{activeSpotlight.title}</strong>
                        <span>
                          <MapPin size={13} aria-hidden="true" />
                          {activeSpotlight.location || activeSpotlight.dropOffPoint || "Kampus Universitas Pradita"}
                        </span>
                      </div>
                      <Link className={styles.spotlightLink} to={`/items/${activeSpotlight.id}`}>
                        Detail <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className={styles.spotlightEmpty}>
                    <Compass size={32} aria-hidden="true" />
                    <strong>Katalog Kampus Siap Digunakan</strong>
                    <p>Belum ada laporan aktif saat ini. Laporkan barang hilang atau temuan pertama Anda.</p>
                    <Link className="button button--primary" to="/report">
                      Buat Laporan
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className={styles.heroStrip}>
          <div className={styles.heroStripInner}>
            <div className={styles.heroStripLeft}>
              <span className={styles.stripIconBox} aria-hidden="true">
                <ShieldCheck size={20} />
              </span>
              <p>
                Kontak pribadi pelapor terlindungi; verifikasi kepemilikan dilakukan melalui pesan aman dan pos penyerahan resmi kampus.
              </p>
            </div>
            <a className={styles.scrollTab} href="#peta-zona">
              <span>Peta Zona</span>
              <ArrowDown size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Section 2: 2x2 Color-Blocked Impact Stats Grid + Why Report Here */}
      <section className={styles.sectionBlock}>
        <div className={styles.container}>
          <div className={styles.impactGrid}>
            <div className={styles.statsMosaic} aria-label="Statistik laporan kampus">
              <div className={`${styles.statTile} ${styles.statAmber}`}>
                <Search size={22} aria-hidden="true" />
                <strong>{summaryLoading ? "..." : summary.lostActive.toLocaleString("id-ID")}</strong>
                <span>Laporan Hilang Aktif</span>
              </div>
              <div className={`${styles.statTile} ${styles.statTeal}`}>
                <PackageCheck size={22} aria-hidden="true" />
                <strong>{summaryLoading ? "..." : summary.foundActive.toLocaleString("id-ID")}</strong>
                <span>Barang Ditemukan</span>
              </div>
              <div className={`${styles.statTile} ${styles.statTeal}`}>
                <CheckCircle2 size={22} aria-hidden="true" />
                <strong>{summaryLoading ? "..." : summary.returned.toLocaleString("id-ID")}</strong>
                <span>Berhasil Dikembalikan</span>
              </div>
              <div className={`${styles.statTile} ${styles.statAmber}`}>
                <MapPin size={22} aria-hidden="true" />
                <strong>{CampusLocations.length}</strong>
                <span>Zona Kampus Terpantau</span>
              </div>
            </div>

            <div className={styles.impactCopy}>
              <div className={styles.eyebrow}>
                <span />
                MENGAPA MELAPOR DI SINI
              </div>
              <h2>Satu Pintu untuk Pencarian Barang yang Lebih Terarah</h2>
              <p>
                Setiap laporan yang masuk dikelompokkan berdasarkan zona gedung Universitas Pradita dan diperiksa oleh Match Engine untuk menemukan kecocokan antara barang hilang dan temuan.
              </p>
              <ul className={styles.checkList}>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Pencocokan otomatis kategori, ciri barang, dan lokasi kejadian.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Ciri verifikasi pribadi hanya terlihat oleh pelapor asli.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Serah terima terjadwal di titik temu resmi kampus (09:00 - 19:00 WIB).</span>
                </li>
              </ul>
              <div className={styles.impactActions}>
                <Link className="button button--primary" to="/items">
                  Telusuri Katalog
                </Link>
                <Link className="button button--teal" to="/report">
                  Buat Laporan Baru
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 (Unique Feature): Interactive Campus Zone Radar */}
      <section className={styles.sectionBlockParchment}>
        <div className={styles.container}>
          <CampusZoneMap
            items={zoneItems}
            loading={mapLoading}
            error={mapError}
            onRetry={loadHomeData}
          />
        </div>
      </section>

      {/* Section 4: Latest Reports with Vertical Retention Rail Cards */}
      <section className={styles.sectionBlock}>
        <div className={styles.container}>
          <div className={styles.sectionHeading}>
            <div>
              <div className={styles.eyebrow}>
                <span />
                BARU DILAPORKAN
              </div>
              <h2>Jejak Terbaru di Sekitar Kampus</h2>
            </div>
            <Link className="button button--outline" to="/items">
              Lihat Semua Laporan <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          {summaryLoading ? (
            <div className={styles.cardGrid} aria-label="Memuat laporan terbaru">
              {[0, 1, 2].map((index) => (
                <div key={index} className={styles.cardSkeleton} />
              ))}
            </div>
          ) : summaryError ? (
            <div className={styles.emptyState} role="alert">
              <p>{summaryError}</p>
              <button type="button" className="button button--outline" onClick={loadHomeData}>
                Coba Lagi
              </button>
            </div>
          ) : summary.latestItems.length ? (
            <div className={styles.cardGrid}>
              {summary.latestItems.slice(0, 3).map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <PackageSearch size={24} aria-hidden="true" />
              <h2>Belum ada laporan terbaru</h2>
              <p>Jika Anda kehilangan atau menemukan barang di kampus, terbitkan laporan agar civitas lain dapat membantu.</p>
              <Link className="button button--primary" to="/report">
                Buat Laporan Pertama
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Section 5: Diagonal-Cornered Callout Banner (Charitize Signature Motif) */}
      <section className={styles.sectionBlockCompact}>
        <div className={styles.container}>
          <div className={styles.diagonalBanner}>
            <span className={styles.cornerTopLeft} aria-hidden="true" />
            <span className={styles.cornerBottomRight} aria-hidden="true" />
            <div className={styles.diagonalBannerBody}>
              <div className={styles.eyebrowCentered}>TITIK PENYERAHAN RESMI</div>
              <h2>Menemukan Barang di Kampus? Serahkan di Pos Resmi Terdekat.</h2>
              <p>
                Barang temuan dapat dititipkan atau diserahkan melalui {DropOffPoints[0]} maupun {DropOffPoints[1]} pada jam operasional 09:00 - 19:00 WIB.
              </p>
              <div className={styles.diagonalBannerActions}>
                <Link className="button button--primary" to="/report?type=found">
                  Lapor Barang Temuan
                </Link>
                <Link className="button button--teal" to="/dashboard">
                  Pantau di Dashboard Saya
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 6: Editorial Feature Card + 4-Step Service Flow */}
      <section className={styles.sectionBlock}>
        <div className={styles.container}>
          <div className={styles.serviceLayout}>
            <aside className={styles.serviceFeatureCard}>
              <div className={styles.eyebrow}>
                <span />
                ALUR LAYANAN
              </div>
              <h2>Dari Laporan Hingga Serah Terima Aman</h2>
              <p>
                Proses pelaporan dirancang ringkas agar pemilik dan penemu dapat saling memverifikasi tanpa membuka data kontak pribadi di halaman publik.
              </p>
              <div className={styles.serviceFeatureMeta}>
                <Clock3 size={16} aria-hidden="true" />
                <span>Masa aktif laporan: 14 hari (dapat diperpanjang 1x dari Dashboard Saya)</span>
              </div>
            </aside>

            <div className={styles.serviceStepsGrid}>
              {[
                ["01", "Terbitkan Laporan", "Cantumkan nama barang, kategori, foto, serta area kampus tempat kejadian."],
                ["02", "Telusuri & Peta Zona", "Cari lewat katalog atau klik zona kampus untuk melihat laporan di area yang sama."],
                ["03", "Verifikasi Ciri Khusus", "Ajukan klaim melalui formulir detail dan cocokkan ciri tersembunyi barang."],
                ["04", "Serah Terima Kampus", "Jadwalkan pertemuan di titik temu resmi lalu tandai laporan sebagai dikembalikan."]
              ].map(([num, stepTitle, stepDesc]) => (
                <article key={num} className={styles.serviceStepCard}>
                  <span className={styles.stepIndex}>{num}</span>
                  <h3>{stepTitle}</h3>
                  <p>{stepDesc}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 7: Split Quick-Report Launcher (Diagonal Cream + Golden Amber Form Box) */}
      <section className={styles.sectionBlockCompact}>
        <div className={styles.container}>
          <div className={styles.splitLauncher}>
            <div className={styles.splitLauncherLeft}>
              <span className={styles.cornerTopLeft} aria-hidden="true" />
              <span className={styles.cornerBottomRight} aria-hidden="true" />
              <div className={styles.eyebrow}>
                <span />
                AKSI CEPAT KAMPUS
              </div>
              <h2>Mulai Laporan Anda Dalam Hitungan Detik</h2>
              <p>
                Isi ringkasan awal di panel samping, lalu lengkapi foto dan ciri verifikasi pada halaman formulir laporan.
              </p>
            </div>

            <form className={styles.splitLauncherForm} onSubmit={submitQuickLauncher}>
              <div className={styles.quickTypeRow} role="radiogroup" aria-label="Jenis laporan cepat">
                <button
                  type="button"
                  role="radio"
                  aria-checked={quickType === "lost"}
                  className={quickType === "lost" ? styles.quickTypeActive : ""}
                  onClick={() => setQuickType("lost")}
                >
                  Saya Kehilangan
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={quickType === "found"}
                  className={quickType === "found" ? styles.quickTypeActive : ""}
                  onClick={() => setQuickType("found")}
                >
                  Saya Menemukan
                </button>
              </div>

              <label className={styles.launcherField}>
                <span>Nama Barang</span>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="Contoh: Kartu Mahasiswa / Tumbler Hitam"
                  value={quickTitle}
                  onChange={(event) => setQuickTitle(event.target.value)}
                />
              </label>

              <label className={styles.launcherField}>
                <span>Perkiraan Zona Kampus</span>
                <select
                  value={quickLocation}
                  onChange={(event) => setQuickLocation(event.target.value)}
                >
                  {CampusLocations.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </label>

              <button className="button button--teal button--wide" type="submit">
                <span>Lanjutkan ke Formulir Laporan</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
