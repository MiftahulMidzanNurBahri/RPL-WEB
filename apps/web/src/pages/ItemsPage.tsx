import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Map as MapIcon, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { CampusLocations, ItemCategories } from "../../../../packages/shared/src/index.js";
import { apiRequest, type ApiItem, type ApiList } from "../api/client";
import { CampusZoneMap } from "../components/CampusZoneMap";
import { ItemCard } from "../components/ItemCard";
import styles from "../styles/Pages.module.css";

type StatusFilter = "all" | "lost" | "found" | "returned";
const pageSize = 12;

export function ItemsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialType = searchParams.get("reportType");
  const initialStatus = searchParams.get("status");

  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [status, setStatus] = useState<StatusFilter>(
    initialStatus === "returned"
      ? "returned"
      : initialType === "lost" || initialType === "found"
        ? initialType
        : "all"
  );
  const [category, setCategory] = useState(searchParams.get("category") ?? "");
  const [location, setLocation] = useState(searchParams.get("location") ?? "");
  const [dateFrom, setDateFrom] = useState(searchParams.get("dateFrom") ?? "");
  const [dateTo, setDateTo] = useState(searchParams.get("dateTo") ?? "");
  const [sort, setSort] = useState<"newest" | "oldest">(
    searchParams.get("sort") === "oldest" ? "oldest" : "newest"
  );
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showZoneMap, setShowZoneMap] = useState(Boolean(searchParams.get("location")));
  const [mapItems, setMapItems] = useState<ApiItem[]>([]);
  const [mapLoading, setMapLoading] = useState(false);

  const [result, setResult] = useState<ApiList<ApiItem>>({
    data: [],
    pagination: { page: 1, pageSize, total: 0 }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 280);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (debouncedSearch) nextParams.set("q", debouncedSearch);
    if (status === "returned") nextParams.set("status", "returned");
    else if (status !== "all") nextParams.set("reportType", status);
    if (category) nextParams.set("category", category);
    if (location) nextParams.set("location", location);
    if (dateFrom) nextParams.set("dateFrom", dateFrom);
    if (dateTo) nextParams.set("dateTo", dateTo);
    if (sort !== "newest") nextParams.set("sort", sort);

    if (nextParams.toString() !== searchParams.toString()) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [debouncedSearch, status, category, location, dateFrom, dateTo, sort, searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("q", debouncedSearch);
    if (status === "returned") params.set("status", "returned");
    else if (status !== "all") params.set("reportType", status);
    if (category) params.set("category", category);
    if (location) params.set("location", location);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    params.set("sort", sort);
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));

    setLoading(true);
    setError("");
    apiRequest<ApiList<ApiItem>>(`/api/items?${params}`, { signal: controller.signal })
      .then((nextResult) => {
        if (active) setResult(nextResult);
      })
      .catch((requestError: unknown) => {
        if (!active || (requestError as { code?: string })?.code === "REQUEST_ABORTED") return;
        setError("Katalog belum dapat dimuat. Periksa koneksi lalu coba lagi.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedSearch, status, category, location, dateFrom, dateTo, sort, page, refreshKey]);

  const loadMapOverview = useCallback(() => {
    setMapLoading(true);
    apiRequest<ApiList<ApiItem>>("/api/items?page=1&pageSize=100&sort=newest")
      .then((res) => setMapItems(res.data))
      .catch(() => setMapItems([]))
      .finally(() => setMapLoading(false));
  }, []);

  useEffect(() => {
    if (showZoneMap && mapItems.length === 0) {
      loadMapOverview();
    }
  }, [showZoneMap, mapItems.length, loadMapOverview]);

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatus("all");
    setCategory("");
    setLocation("");
    setDateFrom("");
    setDateTo("");
    setSort("newest");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(result.pagination.total / pageSize));
  const hasFilters = Boolean(search || status !== "all" || category || location || dateFrom || dateTo || sort !== "newest");

  return (
    <div className={styles.pageShell}>
      <div className={styles.container}>
        <header className={styles.pageHeader}>
          <div>
            <div className={styles.eyebrow}>
              <span />
              DIREKTORI KAMPUS
            </div>
            <h1>Cari Barang</h1>
            <p>Telusuri laporan kehilangan dan temuan di area Universitas Pradita.</p>
          </div>
          <div className={styles.headerMetaGroup}>
            <button
              type="button"
              className={`button ${showZoneMap ? "button--primary" : "button--outline"}`}
              aria-expanded={showZoneMap}
              onClick={() => setShowZoneMap((open) => !open)}
            >
              <MapIcon size={16} aria-hidden="true" />
              <span>{showZoneMap ? "Tutup Peta Zona" : "Buka Peta Zona"}</span>
            </button>
            <div className={styles.resultCount}>
              {result.pagination.total.toLocaleString("id-ID")} laporan
            </div>
          </div>
        </header>

        {showZoneMap && (
          <div className={styles.catalogMapWrap}>
            <CampusZoneMap
              items={mapItems}
              loading={mapLoading}
              selectedLocation={location}
              onSelectLocation={(zone) => {
                setLocation(zone);
                setPage(1);
              }}
              title="Filter Berdasarkan Zona Kampus"
              subtitle="Klik salah satu zona untuk menyaring daftar barang di bawah secara langsung."
            />
          </div>
        )}

        <section className={styles.catalogTools} aria-label="Pencarian dan filter katalog">
          <label className={styles.catalogSearch}>
            <Search size={19} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Nama barang, deskripsi, atau lokasi"
              aria-label="Cari barang"
            />
            <span className={styles.searchHint}>Cari</span>
          </label>
          <div className={styles.filterRow}>
            <div className={styles.statusSegments} role="group" aria-label="Filter jenis laporan">
              {(["all", "lost", "found", "returned"] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={status === filter}
                  className={status === filter ? styles.segmentActive : ""}
                  onClick={() => {
                    setStatus(filter);
                    setPage(1);
                  }}
                >
                  {filter === "all"
                    ? "Semua"
                    : filter === "lost"
                      ? "Hilang"
                      : filter === "found"
                        ? "Ditemukan"
                        : "Dikembalikan"}
                </button>
              ))}
            </div>
            <label className={styles.selectFilter}>
              <SlidersHorizontal size={15} aria-hidden="true" />
              <select
                aria-label="Filter kategori"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua kategori</option>
                {ItemCategories.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={styles.selectFilter}>
              <select
                aria-label="Filter lokasi"
                value={location}
                onChange={(event) => {
                  setLocation(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua lokasi</option>
                {CampusLocations.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={styles.selectFilter}>
              <span className={styles.dateFilterLabel}>Dari</span>
              <input
                type="date"
                aria-label="Dari tanggal kejadian"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className={styles.selectFilter}>
              <span className={styles.dateFilterLabel}>Sampai</span>
              <input
                type="date"
                aria-label="Sampai tanggal kejadian"
                value={dateTo}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className={styles.selectFilter}>
              <select
                aria-label="Urutkan laporan"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as "newest" | "oldest");
                  setPage(1);
                }}
              >
                <option value="newest">Terbaru</option>
                <option value="oldest">Terlama</option>
              </select>
            </label>
            {hasFilters && (
              <button className={styles.resetButton} type="button" onClick={resetFilters}>
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </section>

        {loading ? (
          <div className={styles.cardGrid} aria-label="Memuat katalog">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div className={styles.cardSkeleton} key={index} />
            ))}
          </div>
        ) : error ? (
          <div className={styles.emptyState} role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="button button--outline"
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              Coba Lagi
            </button>
          </div>
        ) : result.data.length ? (
          <>
            <div className={styles.catalogSummary}>
              Menampilkan {result.data.length} dari {result.pagination.total} laporan
              {location ? ` · Zona: ${location}` : ""}
            </div>
            <div className={styles.cardGrid}>
              {result.data.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
            {totalPages > 1 && (
              <nav className={styles.pagination} aria-label="Halaman katalog">
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Sebelumnya
                </button>
                <span>Halaman {page} dari {totalPages}</span>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                  Berikutnya <ArrowRight size={16} aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className={styles.emptyState}>
            <Search size={25} aria-hidden="true" />
            <h2>Belum ada barang yang cocok</h2>
            <p>Coba kata kunci atau filter zona lokasi yang berbeda.</p>
            {hasFilters && (
              <button type="button" className="button button--outline" onClick={resetFilters}>
                Hapus Semua Filter
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
