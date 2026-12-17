import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, CheckCircle2, Clock3, GitCompareArrows, Inbox, RefreshCw, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { apiRequest, type ApiData, type ApiItem, type ApiList, type InquiryEntry, type InquiryReplyEntry } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { StatusBadge } from "../components/StatusBadge";
import { EmailVerificationNotice } from "../components/EmailVerificationNotice";
import { INQUIRIES_UPDATED_EVENT } from "../components/FloatingInbox";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

interface PersonalDashboard {
  lost: number;
  found: number;
  returned: number;
  matchCount: number;
  recentItems: ApiItem[];
}

interface MatchEntry {
  ownItem: ApiItem;
  candidate: ApiItem;
  score: number;
  percentage: number;
  reasons: string[];
}

type DashboardTab = "reports" | "archive" | "matches" | "messages";

export function DashboardPage() {
  const [summary, setSummary] = useState<PersonalDashboard | null>(null);
  const [matches, setMatches] = useState<MatchEntry[]>([]);
  const [inquiries, setInquiries] = useState<InquiryEntry[]>([]);
  const [archivedItems, setArchivedItems] = useState<ApiItem[]>([]);
  const [archivePage, setArchivePage] = useState(1);
  const [archiveTotal, setArchiveTotal] = useState(0);
  const [tab, setTab] = useState<DashboardTab>("reports");
  const [filter, setFilter] = useState<"all" | "active" | "done">("all");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [approvingInquiryId, setApprovingInquiryId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySendingId, setReplySendingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const { user } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    setLoading(true);
    setLoadError("");
    Promise.all([
      apiRequest<ApiData<PersonalDashboard>>("/api/dashboard/me"),
      apiRequest<ApiList<MatchEntry>>("/api/matches?page=1&pageSize=50"),
      apiRequest<ApiList<InquiryEntry>>("/api/inquiries?page=1&pageSize=50"),
      apiRequest<ApiList<ApiItem>>(`/api/dashboard/me/archived?page=${archivePage}&pageSize=20`)
    ])
      .then(([dashboard, matchResult, inquiryResult, archiveResult]) => {
        setSummary(dashboard.data);
        setMatches(matchResult.data);
        setInquiries(inquiryResult.data);
        setArchivedItems(archiveResult.data);
        setArchiveTotal(archiveResult.pagination.total);
      })
      .catch(() => setLoadError("Dashboard belum dapat dimuat. Coba perbarui atau masuk kembali."))
      .finally(() => setLoading(false));
  }, [refreshKey, archivePage]);

  useEffect(() => {
    const onFloatingUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === "dashboard") return;
      apiRequest<ApiList<InquiryEntry>>("/api/inquiries?page=1&pageSize=50")
        .then((result) => setInquiries(result.data))
        .catch(() => {});
    };
    window.addEventListener(INQUIRIES_UPDATED_EVENT, onFloatingUpdated);
    return () => window.removeEventListener(INQUIRIES_UPDATED_EVENT, onFloatingUpdated);
  }, []);

  const renewReport = async (itemId: string) => {
    setRenewingId(itemId);
    try {
      await apiRequest(`/api/items/${encodeURIComponent(itemId)}/renew`, { method: "POST" });
      showToast("Laporan aktif kembali selama 14 hari (batas perpanjangan 1x tercapai).", "success");
      setArchivePage(1);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Laporan belum dapat diperpanjang.", "error");
    } finally {
      setRenewingId(null);
    }
  };

  const updateInquiry = async (inquiryId: string, status: "replied" | "resolved") => {
    try {
      await apiRequest(`/api/inquiries/${encodeURIComponent(inquiryId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setInquiries((current) => current.map((inquiry) => (inquiry.id === inquiryId ? { ...inquiry, status } : inquiry)));
      showToast(status === "resolved" ? "Pesan ditandai selesai." : "Pesan ditandai telah dibalas.", "success");
      window.dispatchEvent(new CustomEvent(INQUIRIES_UPDATED_EVENT, { detail: { source: "dashboard" } }));
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Status pesan belum dapat diperbarui.", "error");
    }
  };

  const approveAndReturn = async (inquiry: InquiryEntry) => {
    if (!inquiry.item) return;
    setApprovingInquiryId(inquiry.id);
    try {
      await apiRequest(`/api/items/${encodeURIComponent(inquiry.item.id)}/return`, {
        method: "POST",
        body: JSON.stringify({ inquiryId: inquiry.id })
      });
      setInquiries((current) =>
        current.map((entry) => (entry.id === inquiry.id ? { ...entry, status: "resolved" } : entry))
      );
      showToast(`Barang ditandai dikembalikan kepada ${inquiry.sender.name}.`, "success");
      setRefreshKey((key) => key + 1);
      window.dispatchEvent(new CustomEvent(INQUIRIES_UPDATED_EVENT, { detail: { source: "dashboard" } }));
    } catch (requestError) {
      showToast(
        requestError instanceof Error ? requestError.message : "Status pengembalian belum dapat diperbarui.",
        "error"
      );
    } finally {
      setApprovingInquiryId(null);
    }
  };

  const sendReply = async (event: FormEvent<HTMLFormElement>, inquiryId: string) => {
    event.preventDefault();
    const message = (replyDrafts[inquiryId] ?? "").trim();
    if (!message) return;

    setReplySendingId(inquiryId);
    try {
      const response = await apiRequest<ApiData<InquiryReplyEntry>>(
        `/api/inquiries/${encodeURIComponent(inquiryId)}/replies`,
        {
          method: "POST",
          body: JSON.stringify({ message })
        }
      );
      setInquiries((current) =>
        current.map((inquiry) =>
          inquiry.id === inquiryId
            ? {
                ...inquiry,
                status: response.data.status ?? inquiry.status,
                replies: [...(inquiry.replies ?? []), response.data]
              }
            : inquiry
        )
      );
      setReplyDrafts((current) => ({ ...current, [inquiryId]: "" }));
      showToast("Balasan terkirim.", "success");
      window.dispatchEvent(new CustomEvent(INQUIRIES_UPDATED_EVENT, { detail: { source: "dashboard" } }));
    } catch (requestError) {
      showToast(requestError instanceof Error ? requestError.message : "Balasan belum dapat dikirim.", "error");
    } finally {
      setReplySendingId(null);
    }
  };

  const reports =
    summary?.recentItems.filter((item) => {
      if (filter === "active") return item.status !== "returned";
      if (filter === "done") return item.status === "returned";
      return true;
    }) ?? [];

  return (
    <div className={styles.pageShell}>
      <div className={styles.container}>
        <header className={styles.pageHeader}>
          <div>
            <div className={styles.eyebrow}>
              <span />
              RUANG PERSONAL
            </div>
            <h1>Dashboard Saya</h1>
            <p>Pantau laporan, rekomendasi kecocokan, dan pesan masuk.</p>
          </div>
          <button className="button button--outline" type="button" onClick={() => setRefreshKey((key) => key + 1)}>
            <RefreshCw size={15} aria-hidden="true" /> Perbarui
          </button>
        </header>

        <EmailVerificationNotice emailVerified={user?.emailVerified} variant="dashboard" />

        <div className={styles.dashboardMetrics}>
          <DashboardMetric label="Barang hilang" value={summary?.lost ?? 0} tone="red" loading={loading} />
          <DashboardMetric label="Barang ditemukan" value={summary?.found ?? 0} tone="green" loading={loading} />
          <DashboardMetric label="Rekomendasi cocok" value={summary?.matchCount ?? 0} tone="blue" loading={loading} />
          <DashboardMetric label="Selesai dikembalikan" value={summary?.returned ?? 0} tone="slate" loading={loading} />
        </div>

        <div className={styles.dashboardTabs} role="tablist" aria-label="Dashboard pribadi">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reports"}
            className={tab === "reports" ? styles.tabActive : ""}
            onClick={() => setTab("reports")}
          >
            Laporan saya <span>{summary?.recentItems.length ?? 0}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "archive"}
            className={tab === "archive" ? styles.tabActive : ""}
            onClick={() => setTab("archive")}
          >
            Arsip <span>{archiveTotal}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "matches"}
            className={tab === "matches" ? styles.tabActive : ""}
            onClick={() => setTab("matches")}
          >
            Barang cocok <span>{summary?.matchCount ?? matches.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "messages"}
            className={tab === "messages" ? styles.tabActive : ""}
            onClick={() => setTab("messages")}
          >
            Pesan <span>{inquiries.filter((inquiry) => inquiry.status === "pending").length}</span>
          </button>
        </div>

        {loadError && <div className={styles.formError} role="alert">{loadError}</div>}

        {tab === "reports" && (
          <section className={styles.dashboardPanel}>
            <div className={styles.panelHeading}>
              <div>
                <h2>Laporan Saya</h2>
                <p>Perbarui status setelah verifikasi dan serah terima.</p>
              </div>
              <div className={styles.filterPills}>
                {(["all", "active", "done"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={filter === value ? styles.pillActive : ""}
                    onClick={() => setFilter(value)}
                  >
                    {value === "all" ? "Semua" : value === "active" ? "Aktif" : "Selesai"}
                  </button>
                ))}
              </div>
            </div>
            {loading ? (
              <div className={styles.listSkeleton} aria-label="Memuat daftar laporan" />
            ) : reports.length ? (
              <div className={styles.reportList}>
                {reports.map((item) => (
                  <PersonalReportRow
                    key={item.id}
                    item={item}
                    renewing={renewingId === item.id}
                    onRenew={() => void renewReport(item.id)}
                  />
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>Belum ada laporan pada filter ini.</p>
                <Link className="button button--primary" to="/report">Buat Laporan</Link>
              </div>
            )}
          </section>
        )}

        {tab === "archive" && (
          <section className={styles.dashboardPanel}>
            <div className={styles.panelHeading}>
              <div>
                <h2>Arsip Laporan</h2>
                <p>Laporan yang masa aktifnya telah berakhir. Setiap laporan hanya dapat diperpanjang maksimal 1 kali agar daftar tetap tertata.</p>
              </div>
            </div>
            {loading ? (
              <div className={styles.listSkeleton} aria-label="Memuat arsip laporan" />
            ) : archivedItems.length ? (
              <>
                <div className={styles.reportList}>
                  {archivedItems.map((item) => (
                    <PersonalReportRow
                      key={item.id}
                      item={item}
                      archived
                      renewing={renewingId === item.id}
                      onRenew={() => void renewReport(item.id)}
                    />
                  ))}
                </div>
                {archiveTotal > 20 && (
                  <div className={styles.filterPills} aria-label="Halaman arsip">
                    <button type="button" disabled={archivePage <= 1} onClick={() => setArchivePage((p) => p - 1)}>
                      Sebelumnya
                    </button>
                    <span>{archivePage} / {Math.ceil(archiveTotal / 20)}</span>
                    <button
                      type="button"
                      disabled={archivePage >= Math.ceil(archiveTotal / 20)}
                      onClick={() => setArchivePage((p) => p + 1)}
                    >
                      Berikutnya
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className={styles.emptyState}>
                <p>Belum ada laporan yang diarsipkan.</p>
              </div>
            )}
          </section>
        )}

        {tab === "matches" && (
          <section className={styles.dashboardPanel}>
            <div className={styles.panelHeading}>
              <div>
                <h2>Rekomendasi Kecocokan</h2>
                <p>Perbandingan laporan aktif dari kategori dan zona kampus.</p>
              </div>
              <GitCompareArrows size={19} aria-hidden="true" />
            </div>
            {loading ? (
              <div className={styles.listSkeleton} aria-label="Memuat kecocokan" />
            ) : matches.length ? (
              <div className={styles.matchList}>
                {matches.map((match) => (
                  <article className={styles.matchRow} key={`${match.ownItem.id}-${match.candidate.id}`}>
                    <div className={styles.matchScore}>
                      <strong>{match.percentage}%</strong>
                      <span>{match.score} poin</span>
                    </div>
                    <div className={styles.matchPair}>
                      <div>
                        <small>LAPORAN SAYA</small>
                        <Link to={`/items/${match.ownItem.id}`}>{match.ownItem.title}</Link>
                        <StatusBadge status={match.ownItem.status} />
                      </div>
                      <ArrowRight size={17} aria-hidden="true" />
                      <div>
                        <small>LAPORAN LAIN</small>
                        <Link to={`/items/${match.candidate.id}`}>{match.candidate.title}</Link>
                        <StatusBadge status={match.candidate.status} />
                      </div>
                    </div>
                    <div className={styles.matchReasons}>
                      {match.reasons.map((reason) => (
                        <span key={reason}>{reason}</span>
                      ))}
                    </div>
                    <div className={styles.matchActions}>
                      <Link className="button button--primary" to={`/items/${match.candidate.id}#hubungi`}>
                        Hubungi Pelapor <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <GitCompareArrows size={22} aria-hidden="true" />
                <h2>Belum ada kecocokan</h2>
                <p>Rekomendasi akan muncul saat ada laporan aktif yang memenuhi ambang skor.</p>
              </div>
            )}
          </section>
        )}

        {tab === "messages" && (
          <section className={styles.dashboardPanel}>
            <div className={styles.panelHeading}>
              <div>
                <h2>Pesan dan Klaim</h2>
                <p>Diskusikan verifikasi tanpa membuka kontak pribadi.</p>
              </div>
              <Inbox size={19} aria-hidden="true" />
            </div>
            {loading ? (
              <div className={styles.listSkeleton} aria-label="Memuat pesan" />
            ) : inquiries.length ? (
              <div className={styles.inquiryList}>
                {inquiries.map((inquiry) => {
                  const incoming = inquiry.recipient.id === user?.id;
                  const participant = incoming ? inquiry.sender : inquiry.recipient;
                  return (
                    <article className={styles.inquiryRow} key={inquiry.id}>
                      <div className={styles.inquiryAvatar}>{participant.avatarInitials}</div>
                      <div className={styles.inquiryBody}>
                        <div className={styles.inquiryTitle}>
                          <strong>{participant.name}</strong>
                          <span>{inquiry.kind === "claim" ? "Klaim barang" : "Pertanyaan"}</span>
                        </div>
                        {inquiry.item ? (
                          <Link to={`/items/${inquiry.item.id}`}>{inquiry.item.title}</Link>
                        ) : (
                          <span>Laporan telah dihapus setelah masa retensi selesai.</span>
                        )}
                        <p>{inquiry.message}</p>
                        <small>
                          <Clock3 size={13} aria-hidden="true" />{" "}
                          {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(
                            new Date(inquiry.createdAt)
                          )}
                        </small>

                        {Boolean(inquiry.replies?.length) && (
                          <div className={styles.replyThread} aria-label="Balasan pesan">
                            {inquiry.replies!.map((reply) => (
                              <div key={reply.id} className={styles.replyBubble}>
                                <div className={styles.replyMeta}>
                                  <strong>{reply.sender.name}</strong>
                                  <time>
                                    {new Intl.DateTimeFormat("id-ID", {
                                      dateStyle: "short",
                                      timeStyle: "short"
                                    }).format(new Date(reply.createdAt))}
                                  </time>
                                </div>
                                <p>{reply.message}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {inquiry.status !== "resolved" && (
                          <form className={styles.replyForm} onSubmit={(event) => void sendReply(event, inquiry.id)}>
                            <input
                              type="text"
                              maxLength={2000}
                              required
                              aria-label={`Balas pesan terkait ${inquiry.item?.title ?? "laporan"}`}
                              placeholder="Tulis balasan untuk koordinasi verifikasi atau titik temu..."
                              value={replyDrafts[inquiry.id] ?? ""}
                              onChange={(event) =>
                                setReplyDrafts((current) => ({ ...current, [inquiry.id]: event.target.value }))
                              }
                            />
                            <button
                              type="submit"
                              className="button button--teal"
                              disabled={replySendingId === inquiry.id}
                            >
                              <Send size={14} aria-hidden="true" />
                              <span>{replySendingId === inquiry.id ? "Mengirim..." : "Balas"}</span>
                            </button>
                          </form>
                        )}
                      </div>
                      <div className={styles.inquiryActions}>
                        <span className={`${styles.inquiryStatus} ${styles[`inquiry_${inquiry.status}`]}`}>
                          {inquiry.status === "pending" ? "Menunggu" : inquiry.status === "replied" ? "Dibalas" : "Selesai"}
                        </span>
                        {inquiry.status !== "resolved" && incoming && inquiry.item && (
                          <button
                            type="button"
                            className={styles.approveReturnBtn}
                            disabled={approvingInquiryId === inquiry.id}
                            onClick={() => void approveAndReturn(inquiry)}
                          >
                            <CheckCircle2 size={14} aria-hidden="true" />{" "}
                            {approvingInquiryId === inquiry.id ? "Menyimpan..." : "Setujui & Kembalikan"}
                          </button>
                        )}
                        {inquiry.status !== "resolved" && incoming && (
                          <button
                            type="button"
                            onClick={() => void updateInquiry(inquiry.id, "resolved")}
                          >
                            <Check size={14} aria-hidden="true" /> Selesaikan Pesan
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <Inbox size={22} aria-hidden="true" />
                <h2>Belum ada pesan</h2>
                <p>Pesan terkait klaim atau pertanyaan akan muncul di sini.</p>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function PersonalReportRow({
  item,
  archived = false,
  renewing,
  onRenew
}: {
  item: ApiItem;
  archived?: boolean;
  renewing: boolean;
  onRenew: () => void;
}) {
  const date = archived ? item.archivedAt : item.expiresAt;
  const dateLabel = date
    ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(new Date(date))
    : "belum ditentukan";
  const renewalLimitReached = (item.renewalCount ?? 0) >= 1;

  return (
    <article className={styles.reportRow}>
      <div className={styles.reportTypeMark}>
        <span className={item.reportType === "lost" ? styles.markLost : styles.markFound} />
      </div>
      <div className={styles.reportRowMain}>
        <Link to={`/items/${item.id}`}>{item.title}</Link>
        <small>
          {[item.category, item.location, item.dropOffPoint ? `Titik temu: ${item.dropOffPoint}` : null]
            .filter((detail): detail is string => Boolean(detail))
            .join(" · ")}{" "}
          · {archived ? "Diarsipkan" : "Aktif hingga"} {dateLabel}
        </small>
        {item.status !== "returned" && (
          renewalLimitReached ? (
            <span
              className={styles.renewLimitBadge}
              title="Setiap laporan hanya dapat diperpanjang maksimal 1 kali"
            >
              <CheckCircle2 size={12} aria-hidden="true" /> Sudah diperpanjang (maks. 1x)
            </span>
          ) : (
            <button className={styles.renewButton} type="button" disabled={renewing} onClick={onRenew}>
              <RefreshCw size={12} aria-hidden="true" /> {renewing ? "Memperpanjang..." : "Perpanjang laporan (maks. 1x)"}
            </button>
          )
        )}
      </div>
      <StatusBadge status={item.status} />
      <Link className={styles.rowArrow} aria-label={`Lihat ${item.title}`} to={`/items/${item.id}`}>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </article>
  );
}

function DashboardMetric({
  label,
  value,
  tone,
  loading
}: {
  label: string;
  value: number;
  tone: "red" | "green" | "blue" | "slate";
  loading: boolean;
}) {
  return (
    <div className={`${styles.dashboardMetric} ${styles[`dashboardMetric_${tone}`]}`}>
      <span>{loading ? "..." : value.toLocaleString("id-ID")}</span>
      <small>{label}</small>
    </div>
  );
}
