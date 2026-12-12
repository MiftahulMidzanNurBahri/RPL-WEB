import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Clock3,
  Copy,
  MapPin,
  Printer,
  Share2,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { apiRequest, type ApiData, type ApiItem } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { CategoryPlaceholder } from "../components/CategoryPlaceholder";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

export function ItemDetailPage() {
  const { id = "" } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [item, setItem] = useState<ApiItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<"inquiry" | "claim">("claim");
  const [sending, setSending] = useState(false);
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<ApiData<ApiItem>>(`/api/items/${encodeURIComponent(id)}`)
      .then((response) => setItem(response.data))
      .catch(() => setItem(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className={styles.pageShell}>
        <div className={styles.container}>
          <div className={styles.detailSkeleton} aria-label="Memuat detail laporan" />
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className={styles.pageShell}>
        <div className={styles.container}>
          <div className={styles.emptyState}>
            <h1>Laporan tidak ditemukan</h1>
            <p>Laporan mungkin sudah dihapus atau masa retensinya berakhir.</p>
            <Link className="button button--primary" to="/items">Kembali ke Katalog</Link>
          </div>
        </div>
      </div>
    );
  }

  const formatDate = item.incidentDate
    ? new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(new Date(item.incidentDate))
    : null;

  const submitInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSending(true);
    try {
      await apiRequest(`/api/items/${encodeURIComponent(item.id)}/inquiries`, {
        method: "POST",
        body: JSON.stringify({ kind, message })
      });
      setMessage("");
      showToast("Pesan terkirim kepada pelapor.", "success");
    } catch (requestError) {
      showToast(
        requestError instanceof Error
          ? requestError.message
          : "Pesan belum dapat dikirim. Silakan masuk dan coba lagi.",
        "error"
      );
    } finally {
      setSending(false);
    }
  };

  const markReturned = async () => {
    try {
      const response = await apiRequest<ApiData<ApiItem>>(`/api/items/${encodeURIComponent(item.id)}/return`, {
        method: "POST"
      });
      setItem(response.data);
      showToast("Status barang diperbarui.", "success");
    } catch (requestError) {
      showToast(
        requestError instanceof Error ? requestError.message : "Status belum dapat diperbarui.",
        "error"
      );
    } finally {
      setConfirmReturn(false);
    }
  };

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Tautan laporan disalin.", "success");
    } catch {
      showToast("Salin tautan langsung dari bilah alamat browser.", "info");
    }
  };

  const whatsappShareUrl = (() => {
    const label = item.reportType === "lost" ? "Barang Hilang" : "Barang Ditemukan";
    const place = item.location || item.dropOffPoint || "Kampus Universitas Pradita";
    const text = `[Lost & Found Pradita] ${label}: ${item.title} (${place}). Cek detailnya di sini: ${shareUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  })();

  const deleteItem = async () => {
    try {
      await apiRequest<void>(`/api/items/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      showToast("Laporan dihapus dari katalog.", "success");
      navigate("/items");
    } catch (requestError) {
      showToast(
        requestError instanceof Error ? requestError.message : "Laporan belum dapat dihapus.",
        "error"
      );
    } finally {
      setConfirmDelete(false);
    }
  };

  return (
    <div className={styles.pageShell}>
      <div className={styles.container}>
        <Link className={styles.backLink} to="/items">
          <ArrowLeft size={16} aria-hidden="true" /> Kembali ke Katalog
        </Link>

        <div className={styles.detailLayout}>
          <div className={styles.detailMain}>
            <div className={styles.detailImage}>
              {item.imageUrl ? (
                <img src={item.imageUrl} alt={item.title} fetchPriority="high" />
              ) : (
                <CategoryPlaceholder category={item.category} reportType={item.reportType} />
              )}
              <StatusBadge status={item.status} />
            </div>

            <section className={styles.detailDescription}>
              <div className={styles.eyebrow}>
                <span />
                DESKRIPSI BARANG
              </div>
              <p>{item.description}</p>
              {item.isMine && item.additionalInfo && (
                <div className={styles.privateInfo}>
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>
                    <strong>Ciri verifikasi pribadi</strong>
                    {item.additionalInfo}
                  </span>
                </div>
              )}
            </section>

            {item.isMine && item.status !== "returned" && (
              <div className={styles.ownerActions}>
                <Link className="button button--outline" to={`/items/${item.id}/edit`}>
                  Ubah Laporan
                </Link>
                <button className="button button--outline" type="button" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={15} aria-hidden="true" /> Hapus
                </button>
                <button className="button button--primary" type="button" onClick={() => setConfirmReturn(true)}>
                  Tandai Dikembalikan
                </button>
              </div>
            )}
          </div>

          <aside className={styles.detailAside}>
            <div className={styles.eyebrow}>
              <span />
              {item.reportType === "lost" ? "LAPORAN KEHILANGAN" : "LAPORAN TEMUAN"}
            </div>
            <h1>{item.title}</h1>
            {item.category && <div className={styles.detailCategory}>{item.category}</div>}

            <div className={styles.metadataList}>
              {item.location && (
                <div>
                  <MapPin size={17} aria-hidden="true" />
                  <span>
                    <small>Lokasi</small>
                    {item.location}
                  </span>
                </div>
              )}
              {formatDate && (
                <div>
                  <CalendarDays size={17} aria-hidden="true" />
                  <span>
                    <small>Tanggal kejadian</small>
                    {formatDate}
                  </span>
                </div>
              )}
              {item.incidentTime && (
                <div>
                  <Clock3 size={17} aria-hidden="true" />
                  <span>
                    <small>Perkiraan waktu</small>
                    {item.incidentTime}
                  </span>
                </div>
              )}
              {item.dropOffPoint && (
                <div>
                  <MapPin size={17} aria-hidden="true" />
                  <span>
                    <small>Titik temu penyerahan</small>
                    {item.dropOffPoint}
                  </span>
                </div>
              )}
              {item.meetUpTime && (
                <div>
                  <Clock3 size={17} aria-hidden="true" />
                  <span>
                    <small>Waktu penyerahan</small>
                    {item.meetUpTime}
                  </span>
                </div>
              )}
            </div>

            <div className={styles.verificationNote}>
              <ShieldCheck size={19} aria-hidden="true" />
              <p>
                Verifikasi kepemilikan dilakukan langsung dengan mencocokkan ciri khusus. Jangan membagikan informasi sensitif di ruang publik.
              </p>
            </div>

            <div className={styles.sharePanel} aria-label="Bagikan atau cetak laporan">
              <div className={styles.shareTitle}>Sebarkan Info Laporan</div>
              <div className={styles.shareActions}>
                <button type="button" className="button button--outline" onClick={() => void copyShareLink()}>
                  <Copy size={14} aria-hidden="true" /> Salin Tautan
                </button>
                <a
                  className="button button--outline"
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Share2 size={14} aria-hidden="true" /> WhatsApp
                </a>
                <button type="button" className="button button--outline" onClick={() => window.print()}>
                  <Printer size={14} aria-hidden="true" /> Cetak Poster
                </button>
              </div>
            </div>

            {!item.isMine && item.status !== "returned" && (
              user ? (
                <form id="hubungi" className={styles.inquiryForm} onSubmit={submitInquiry}>
                  <h2>Hubungi Pelapor</h2>
                  <label>
                    Jenis pesan
                    <select value={kind} onChange={(event) => setKind(event.target.value as "inquiry" | "claim")}>
                      <option value="claim">Ajukan klaim</option>
                      <option value="inquiry">Tanyakan detail</option>
                    </select>
                  </label>
                  <label>
                    Pesan
                    <textarea
                      required
                      maxLength={2000}
                      rows={4}
                      value={message}
                      onChange={(event) => setMessage(event.target.value)}
                      placeholder="Sampaikan ciri barang yang dapat membantu verifikasi."
                    />
                  </label>
                  <button className="button button--primary button--wide" disabled={sending} type="submit">
                    {sending ? "Mengirim..." : "Kirim Pesan"}
                  </button>
                </form>
              ) : (
                <div id="hubungi" className={styles.detailLoginCta}>
                  <Link className="button button--primary button--wide" to="/login" state={{ from: location }}>
                    Masuk untuk Menghubungi Pelapor
                  </Link>
                </div>
              )
            )}
          </aside>
        </div>

        <Modal open={confirmReturn} title="Tandai barang dikembalikan?" onClose={() => setConfirmReturn(false)}>
          <p className={styles.modalText}>Pastikan verifikasi dan serah terima barang sudah dilakukan.</p>
          <div className={styles.modalActions}>
            <button type="button" className="button button--outline" onClick={() => setConfirmReturn(false)}>
              Batal
            </button>
            <button type="button" className="button button--primary" onClick={() => void markReturned()}>
              Ya, Selesai
            </button>
          </div>
        </Modal>

        <Modal open={confirmDelete} title="Hapus laporan ini?" onClose={() => setConfirmDelete(false)}>
          <p className={styles.modalText}>Laporan akan disembunyikan dari katalog. Riwayat terkait tetap tersimpan.</p>
          <div className={styles.modalActions}>
            <button type="button" className="button button--outline" onClick={() => setConfirmDelete(false)}>
              Batal
            </button>
            <button type="button" className="button button--danger" onClick={() => void deleteItem()}>
              Hapus Laporan
            </button>
          </div>
        </Modal>
      </div>
    </div>
  );
}
