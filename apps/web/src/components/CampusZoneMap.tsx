import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Car,
  Coffee,
  Compass,
  Dumbbell,
  GraduationCap,
  MapPin,
  Monitor,
  Plus,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { CampusLocations, DropOffPoints } from "../../../../packages/shared/src/index.js";
import type { ApiItem } from "../api/client";
import { StatusBadge } from "./StatusBadge";
import styles from "../styles/CampusZoneMap.module.css";

interface ZoneMeta {
  id: typeof CampusLocations[number];
  shortLabel: string;
  building: string;
  hint: string;
  dropOffNote?: string;
  keywords: string[];
  x: number;
  y: number;
  icon: typeof BookOpen;
}

const ZONE_CONFIG: ZoneMeta[] = [
  {
    id: "Perpustakaan Pradita",
    shortLabel: "Perpustakaan",
    building: "Gedung A Lt. 2",
    hint: "Area baca, rak buku, dan meja diskusi tenang",
    keywords: ["perpustakaan", "library", "baca"],
    x: 20,
    y: 22,
    icon: BookOpen
  },
  {
    id: "Laboratorium Komputer & Desain",
    shortLabel: "Lab Komputer & Desain",
    building: "Gedung A Lt. 3",
    hint: "Studio desain, lab komputer, dan ruang praktikum",
    keywords: ["lab", "laboratorium", "komputer", "desain", "studio"],
    x: 54,
    y: 19,
    icon: Monitor
  },
  {
    id: "Ruang Kuliah Teori Lantai 2-5",
    shortLabel: "Ruang Kuliah Lt. 2-5",
    building: "Gedung A & B",
    hint: "Ruang kelas teori, koridor kuliah, dan lift lantai 2-5",
    keywords: ["ruang kuliah", "kelas", "teori", "lt.", "lantai"],
    x: 82,
    y: 27,
    icon: GraduationCap
  },
  {
    id: "Student Lounge/Kantin Pradita",
    shortLabel: "Student Lounge / Kantin",
    building: "Gedung A Lt. 2",
    hint: "Area istirahat mahasiswa dan kantin kampus",
    dropOffNote: DropOffPoints[0],
    keywords: ["lounge", "kantin", "makan"],
    x: 34,
    y: 53,
    icon: Coffee
  },
  {
    id: "Lobby Utama",
    shortLabel: "Lobby Utama",
    building: "Pintu Masuk Gd. A & B",
    hint: "Resepsionis utama, akses masuk gedung, dan pos satpam",
    dropOffNote: DropOffPoints[1],
    keywords: ["lobby", "lobi", "resepsionis", "satpam", "gerbang"],
    x: 68,
    y: 56,
    icon: Building2
  },
  {
    id: "Fasilitas Olahraga",
    shortLabel: "Fasilitas Olahraga",
    building: "Area Outdoor Kampus",
    hint: "Lapangan olahraga dan area aktivitas fisik mahasiswa",
    keywords: ["olahraga", "lapangan", "sport", "gym"],
    x: 25,
    y: 81,
    icon: Dumbbell
  },
  {
    id: "Area Parkir",
    shortLabel: "Area Parkir",
    building: "Akses Kendaraan",
    hint: "Parkir motor, mobil, dan jalur keluar-masuk kendaraan",
    keywords: ["parkir", "motor", "mobil", "helm"],
    x: 74,
    y: 82,
    icon: Car
  }
];

function matchItemToZone(item: ApiItem): typeof CampusLocations[number] | null {
  const haystack = `${item.location ?? ""} ${item.dropOffPoint ?? ""}`.toLowerCase();
  if (!haystack.trim()) return null;

  for (const zone of ZONE_CONFIG) {
    if (haystack.includes(zone.id.toLowerCase())) return zone.id;
  }
  for (const zone of ZONE_CONFIG) {
    if (zone.keywords.some((kw) => haystack.includes(kw))) return zone.id;
  }
  return null;
}

interface CampusZoneMapProps {
  items: ApiItem[];
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  selectedLocation?: string;
  onSelectLocation?: (location: string) => void;
  title?: string;
  subtitle?: string;
}

export function CampusZoneMap({
  items,
  loading,
  error = "",
  onRetry,
  selectedLocation,
  onSelectLocation,
  title = "Peta Zona Kampus Interaktif",
  subtitle = "Pilih salah satu area di Universitas Pradita untuk meninjau laporan aktif dan titik serah terima terdekat."
}: CampusZoneMapProps) {
  const [internalZone, setInternalZone] = useState<typeof CampusLocations[number]>(CampusLocations[0]);

  const activeZoneId = useMemo(() => {
    if (selectedLocation && (CampusLocations as readonly string[]).includes(selectedLocation)) {
      return selectedLocation as typeof CampusLocations[number];
    }
    return internalZone;
  }, [internalZone, selectedLocation]);

  const zoneStats = useMemo(() => {
    const grouped = new Map<
      typeof CampusLocations[number],
      { lost: number; found: number; items: ApiItem[] }
    >();
    for (const loc of CampusLocations) {
      grouped.set(loc, { lost: 0, found: 0, items: [] });
    }
    let unmatchedCount = 0;

    for (const item of items) {
      const matched = matchItemToZone(item);
      if (!matched) {
        unmatchedCount += 1;
        continue;
      }
      const bucket = grouped.get(matched)!;
      if (item.reportType === "lost") bucket.lost += 1;
      else bucket.found += 1;
      bucket.items.push(item);
    }

    return { grouped, unmatchedCount };
  }, [items]);

  const activeMeta = ZONE_CONFIG.find((z) => z.id === activeZoneId) ?? ZONE_CONFIG[0];
  const activeBucket = zoneStats.grouped.get(activeMeta.id) ?? { lost: 0, found: 0, items: [] };
  const activeTotal = activeBucket.lost + activeBucket.found;

  const chooseZone = (zoneId: typeof CampusLocations[number]) => {
    setInternalZone(zoneId);
    if (onSelectLocation) onSelectLocation(zoneId);
  };

  return (
    <section className={styles.wrapper} id="peta-zona" aria-label="Peta Zona Kampus Interaktif">
      <div className={styles.header}>
        <div>
          <div className={styles.eyebrow}>
            <span />
            PETA INTERAKTIF KAMPUS PRADITA
          </div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className={styles.legend} aria-label="Keterangan warna peta">
          <span><i className={styles.legendZone} /> Zona Kampus</span>
          <span><i className={styles.legendDropoff} /> Titik Penyerahan Resmi</span>
          <span><i className={styles.legendActive} /> Zona Dipilih</span>
        </div>
      </div>

      {error ? (
        <div className={styles.errorBox} role="alert">
          <p>{error}</p>
          {onRetry && (
            <button type="button" className="button button--outline" onClick={onRetry}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>Muat ulang peta</span>
            </button>
          )}
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.canvasCard}>
            <div className={styles.canvasTopBar}>
              <span className={styles.canvasCoord}>
                <Compass size={15} aria-hidden="true" />
                <span>Scientia Business Park, Gading Serpong</span>
              </span>
              <span className={styles.canvasSummary}>
                {loading
                  ? "Memuat sebaran laporan..."
                  : `${items.length.toLocaleString("id-ID")} laporan aktif terdata`}
              </span>
            </div>

            <div className={styles.mapBoard}>
              <svg
                className={styles.mapLines}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect x="8" y="8" width="84" height="58" rx="1.5" className={styles.campusFootprint} />
                <line x1="20" y1="22" x2="54" y2="19" className={styles.corridor} />
                <line x1="54" y1="19" x2="82" y2="27" className={styles.corridor} />
                <line x1="20" y1="22" x2="34" y2="53" className={styles.corridor} />
                <line x1="54" y1="19" x2="34" y2="53" className={styles.corridor} />
                <line x1="34" y1="53" x2="68" y2="56" className={styles.corridor} />
                <line x1="82" y1="27" x2="68" y2="56" className={styles.corridor} />
                <line x1="34" y1="53" x2="25" y2="81" className={styles.corridorDashed} />
                <line x1="68" y1="56" x2="74" y2="82" className={styles.corridorDashed} />
                <line x1="25" y1="81" x2="74" y2="82" className={styles.corridorDashed} />
              </svg>

              <div className={styles.zoneNodes} role="group" aria-label="Daftar zona kampus Pradita">
                {ZONE_CONFIG.map((zone) => {
                  const Icon = zone.icon;
                  const stats = zoneStats.grouped.get(zone.id) ?? { lost: 0, found: 0, items: [] };
                  const count = stats.lost + stats.found;
                  const isSelected = activeMeta.id === zone.id;

                  return (
                    <button
                      key={zone.id}
                      type="button"
                      style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
                      className={`${styles.zoneNode} ${isSelected ? styles.zoneNodeSelected : ""} ${zone.dropOffNote ? styles.zoneNodeDropoff : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => chooseZone(zone.id)}
                    >
                      <span className={styles.nodeHead}>
                        <Icon size={15} aria-hidden="true" />
                        <span className={styles.nodeCount}>
                          {loading ? "..." : count}
                        </span>
                      </span>
                      <span className={styles.nodeLabel}>{zone.shortLabel}</span>
                      {zone.dropOffNote && (
                        <span className={styles.nodeDropoffTag}>Titik Temu</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {zoneStats.unmatchedCount > 0 && !loading && (
              <div className={styles.unmatchedNote}>
                <MapPin size={14} aria-hidden="true" />
                <span>
                  Terdapat <strong>{zoneStats.unmatchedCount}</strong> laporan dengan penulisan lokasi bebas di luar 7 zona baku; gunakan{" "}
                  <Link to="/items">pencarian katalog</Link> untuk menelusuri seluruhnya.
                </span>
              </div>
            )}
          </div>

          <aside className={styles.inspector} aria-live="polite">
            <div className={styles.inspectorHeader}>
              <span className={styles.inspectorBuilding}>{activeMeta.building}</span>
              <h3>{activeMeta.id}</h3>
              <p>{activeMeta.hint}</p>
            </div>

            {activeMeta.dropOffNote && (
              <div className={styles.dropoffCallout}>
                <ShieldCheck size={17} aria-hidden="true" />
                <div>
                  <strong>Pos Penyerahan Resmi</strong>
                  <span>{activeMeta.dropOffNote} (09:00 - 19:00 WIB)</span>
                </div>
              </div>
            )}

            <div className={styles.zoneCounts}>
              <div className={`${styles.countTile} ${styles.countLost}`}>
                <span>{loading ? "-" : activeBucket.lost}</span>
                <small>Barang Hilang</small>
              </div>
              <div className={`${styles.countTile} ${styles.countFound}`}>
                <span>{loading ? "-" : activeBucket.found}</span>
                <small>Barang Ditemukan</small>
              </div>
              <div className={`${styles.countTile} ${styles.countTotal}`}>
                <span>{loading ? "-" : activeTotal}</span>
                <small>Total di Zona</small>
              </div>
            </div>

            <div className={styles.zoneListSection}>
              <div className={styles.zoneListTitle}>Laporan terbaru di zona ini</div>
              {loading ? (
                <div className={styles.inspectorSkeleton} aria-label="Memuat laporan zona" />
              ) : activeBucket.items.length > 0 ? (
                <ul className={styles.zoneItems}>
                  {activeBucket.items.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <Link to={`/items/${item.id}`} className={styles.zoneItemLink}>
                        <div className={styles.zoneItemText}>
                          <strong>{item.title}</strong>
                          <small>{item.location || item.dropOffPoint || activeMeta.shortLabel}</small>
                        </div>
                        <StatusBadge status={item.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={styles.emptyZone}>
                  <p>Belum ada laporan aktif yang terdata di {activeMeta.shortLabel}.</p>
                </div>
              )}
            </div>

            <div className={styles.inspectorActions}>
              {onSelectLocation ? (
                <button
                  type="button"
                  className="button button--primary button--wide"
                  onClick={() => onSelectLocation(activeMeta.id)}
                >
                  <span>Filter Katalog ke Zona Ini</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              ) : (
                <Link
                  className="button button--primary button--wide"
                  to={`/items?location=${encodeURIComponent(activeMeta.id)}`}
                >
                  <span>Lihat Laporan di Zona Ini</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
              <Link
                className="button button--teal button--wide"
                to={`/report?type=lost&location=${encodeURIComponent(activeMeta.id)}`}
              >
                <Plus size={15} aria-hidden="true" />
                <span>Laporkan Barang di Zona Ini</span>
              </Link>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
