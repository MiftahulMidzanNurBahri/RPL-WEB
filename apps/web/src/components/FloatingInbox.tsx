import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Inbox, Mail, RefreshCw, Send, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { apiRequest, type ApiData, type ApiList, type InquiryEntry, type InquiryReplyEntry } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { useToast } from "./Toast";
import styles from "../styles/FloatingInbox.module.css";

const POLL_INTERVAL_MS = 25000;
export const INQUIRIES_UPDATED_EVENT = "praditafind:inquiries-updated";

const statusLabels: Record<InquiryEntry["status"], string> = {
  pending: "Belum Dibalas",
  replied: "Sudah Dibalas",
  resolved: "Selesai"
};

function formatDateTime(value: string): string {
  try {
    return new Date(value).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return value;
  }
}

function prioritizeInquiries(list: InquiryEntry[], userId: string): InquiryEntry[] {
  const rank = (entry: InquiryEntry) => {
    const incoming = entry.recipient.id === userId;
    if (incoming && entry.status === "pending") return 0;
    if (incoming && entry.status === "replied") return 1;
    if (incoming) return 2;
    if (entry.status !== "resolved") return 3;
    return 4;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function FloatingInbox() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const fabRef = useRef<HTMLButtonElement | null>(null);

  const [inquiries, setInquiries] = useState<InquiryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"detail" | "list">("detail");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dismissedTeaserId, setDismissedTeaserId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);

  const loadInquiries = useCallback(async (quiet = true) => {
    if (!user) return;
    if (!quiet) setLoading(true);
    try {
      const response = await apiRequest<ApiList<InquiryEntry>>("/api/inquiries?page=1&pageSize=20");
      setInquiries(response.data);
    } catch {
      // Keep previous list if transient poll fails.
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setInquiries([]);
      setOpen(false);
      setSelectedId(null);
      setDismissedTeaserId(null);
      return;
    }

    void loadInquiries(true);

    const onUpdated = () => {
      void loadInquiries(true);
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") void loadInquiries(true);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadInquiries(true);
    }, POLL_INTERVAL_MS);

    window.addEventListener(INQUIRIES_UPDATED_EVENT, onUpdated);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(INQUIRIES_UPDATED_EVENT, onUpdated);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadInquiries, location.pathname, user]);

  const orderedInquiries = useMemo(
    () => (user ? prioritizeInquiries(inquiries, user.id) : []),
    [inquiries, user]
  );

  const incomingPending = useMemo(
    () => (user ? orderedInquiries.filter((q) => q.recipient.id === user.id && q.status === "pending") : []),
    [orderedInquiries, user]
  );

  const latestIncoming = incomingPending[0] ?? null;

  const selectedInquiry = useMemo(() => {
    if (orderedInquiries.length === 0) return null;
    if (selectedId) {
      const match = orderedInquiries.find((q) => q.id === selectedId);
      if (match) return match;
    }
    return latestIncoming ?? orderedInquiries[0];
  }, [latestIncoming, orderedInquiries, selectedId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        fabRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!user) return null;

  const openPanelToMessage = (inquiry?: InquiryEntry | null) => {
    const target = inquiry ?? latestIncoming ?? orderedInquiries[0] ?? null;
    if (target) {
      setSelectedId(target.id);
      setViewMode("detail");
      if (target.id === latestIncoming?.id) setDismissedTeaserId(target.id);
    } else {
      setViewMode("list");
    }
    setOpen(true);
    void loadInquiries(false);
  };

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    openPanelToMessage();
  };

  const handleSendReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedInquiry) return;
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) {
      showToast("Tulis balasan minimal 2 karakter.", "error");
      return;
    }

    setSending(true);
    try {
      const response = await apiRequest<ApiData<InquiryReplyEntry>>(
        `/api/inquiries/${encodeURIComponent(selectedInquiry.id)}/replies`,
        {
          method: "POST",
          body: JSON.stringify({ message: trimmed })
        }
      );
      setInquiries((current) =>
        current.map((entry) =>
          entry.id === selectedInquiry.id
            ? {
                ...entry,
                status: response.data.status ?? (entry.status === "pending" ? "replied" : entry.status),
                replies: [...(entry.replies ?? []), response.data]
              }
            : entry
        )
      );
      setReplyDraft("");
      showToast("Balasan terkirim.", "success");
      window.dispatchEvent(new CustomEvent(INQUIRIES_UPDATED_EVENT, { detail: { source: "floating" } }));
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Gagal mengirim balasan.", "error");
    } finally {
      setSending(false);
    }
  };

  const handleResolve = async () => {
    if (!selectedInquiry || selectedInquiry.status === "resolved") return;
    setResolving(true);
    try {
      await apiRequest(`/api/inquiries/${encodeURIComponent(selectedInquiry.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "resolved" })
      });
      setInquiries((current) =>
        current.map((entry) => (entry.id === selectedInquiry.id ? { ...entry, status: "resolved" } : entry))
      );
      showToast("Pesan ditandai selesai.", "success");
      window.dispatchEvent(new CustomEvent(INQUIRIES_UPDATED_EVENT, { detail: { source: "floating" } }));
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Status pesan gagal diperbarui.", "error");
    } finally {
      setResolving(false);
    }
  };

  const showTeaser = !open && latestIncoming !== null && dismissedTeaserId !== latestIncoming.id;

  return (
    <div className={styles.floatingRoot} data-testid="floating-inbox">
      {showTeaser ? (
        <div className={styles.teaserRow} role="status">
          <button
            type="button"
            className={styles.teaserButton}
            onClick={() => openPanelToMessage(latestIncoming)}
          >
            <span className={styles.teaserLabel}>
              <Mail size={12} aria-hidden="true" />
              Pesan masuk dari {latestIncoming.sender.name}
            </span>
            <span className={styles.teaserTitle}>
              {latestIncoming.item?.title ?? "Laporan barang Anda"}
            </span>
            <span className={styles.teaserSnippet}>{latestIncoming.message}</span>
          </button>
          <button
            type="button"
            className={styles.teaserClose}
            aria-label="Tutup pratinjau pesan masuk"
            onClick={() => setDismissedTeaserId(latestIncoming.id)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {open ? (
        <section
          id="floating-inbox-panel"
          className={styles.panel}
          role="dialog"
          aria-modal="false"
          aria-label="Kotak Pesan Masuk PraditaFind"
        >
          <header className={styles.panelHeader}>
            <div className={styles.panelHeadingGroup}>
              {viewMode === "detail" && orderedInquiries.length > 1 ? (
                <button
                  type="button"
                  className={styles.headerAction}
                  aria-label="Lihat semua pesan"
                  title="Lihat semua pesan"
                  onClick={() => setViewMode("list")}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Semua ({orderedInquiries.length})</span>
                </button>
              ) : (
                <Inbox size={18} aria-hidden="true" />
              )}
              <div>
                <h2 className={styles.panelTitle}>
                  {viewMode === "detail" && selectedInquiry
                    ? "Isi Pesan Masuk"
                    : `Pesan Barang (${orderedInquiries.length})`}
                </h2>
                <p className={styles.panelSubtitle}>
                  {incomingPending.length > 0
                    ? `${incomingPending.length} pesan menunggu balasan Anda`
                    : "Terhubung langsung ke Dashboard Saya"}
                </p>
              </div>
            </div>

            <div className={styles.panelHeaderActions}>
              <button
                type="button"
                className={styles.headerAction}
                aria-label="Muat ulang pesan"
                title="Muat ulang pesan"
                onClick={() => void loadInquiries(false)}
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.headerAction}
                aria-label="Tutup kotak pesan"
                onClick={() => setOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className={styles.panelBody}>
            {loading && orderedInquiries.length === 0 ? (
              <div className={styles.emptyState}>
                <p>Memuat pesan terbaru...</p>
              </div>
            ) : orderedInquiries.length === 0 ? (
              <div className={styles.emptyState}>
                <Mail size={28} aria-hidden="true" />
                <p>
                  Belum ada pesan masuk dari penemu atau pelapor lain. Saat ada yang menghubungi laporan Anda, isinya akan langsung muncul di sini.
                </p>
              </div>
            ) : viewMode === "list" || !selectedInquiry ? (
              <div className={styles.listGrid}>
                {orderedInquiries.map((entry) => {
                  const isIncoming = entry.recipient.id === user.id;
                  const counterpart = isIncoming ? entry.sender : entry.recipient;
                  const badgeStatusClass =
                    entry.status === "resolved"
                      ? styles.badgeResolved
                      : entry.status === "replied"
                        ? styles.badgeReplied
                        : styles.badgePending;

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`${styles.listItem} ${entry.status === "pending" && isIncoming ? styles.listItemPending : ""}`}
                      onClick={() => {
                        setSelectedId(entry.id);
                        setViewMode("detail");
                        setReplyDraft("");
                      }}
                    >
                      <div className={styles.listItemTop}>
                        <div className={styles.pillRow}>
                          {isIncoming ? <span className={`${styles.badge} ${styles.badgeIncoming}`}>Pesan Masuk</span> : null}
                          <span className={`${styles.badge} ${badgeStatusClass}`}>{statusLabels[entry.status]}</span>
                        </div>
                        <span className={styles.timestamp}>{formatDateTime(entry.createdAt)}</span>
                      </div>
                      <div className={styles.listItemTitle}>
                        {isIncoming ? `Dari ${counterpart.name}` : `Kepada ${counterpart.name}`} · {entry.item?.title ?? "Barang terkait"}
                      </div>
                      <p className={styles.listItemMessage}>{entry.message}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              (() => {
                const isIncoming = selectedInquiry.recipient.id === user.id;
                const counterpart = isIncoming ? selectedInquiry.sender : selectedInquiry.recipient;
                const badgeStatusClass =
                  selectedInquiry.status === "resolved"
                    ? styles.badgeResolved
                    : selectedInquiry.status === "replied"
                      ? styles.badgeReplied
                      : styles.badgePending;
                const replies = selectedInquiry.replies ?? [];

                return (
                  <>
                    <div className={styles.detailCard}>
                      <div className={styles.metaRow}>
                        <div className={styles.pillRow}>
                          <span className={`${styles.badge} ${styles.badgeKind}`}>
                            {selectedInquiry.kind === "claim" ? "Klaim / Temuan" : "Pertanyaan"}
                          </span>
                          <span className={`${styles.badge} ${badgeStatusClass}`}>
                            {statusLabels[selectedInquiry.status]}
                          </span>
                        </div>
                        <span className={styles.timestamp}>{formatDateTime(selectedInquiry.createdAt)}</span>
                      </div>

                      <div className={styles.senderRow}>
                        <span className={styles.avatar} aria-hidden="true">
                          {counterpart.avatarInitials}
                        </span>
                        <div>
                          <div className={styles.senderName}>{counterpart.name}</div>
                          <div className={styles.senderRole}>
                            {isIncoming ? "Menghubungi Anda terkait barang ini" : "Anda mengirim pesan ke pelapor ini"}
                          </div>
                        </div>
                      </div>

                      {selectedInquiry.item ? (
                        <Link
                          className={styles.itemRef}
                          to={`/items/${selectedInquiry.item.id}`}
                          onClick={() => setOpen(false)}
                        >
                          Barang: {selectedInquiry.item.title}
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      ) : null}

                      <p className={styles.fullMessage} data-testid="floating-inbox-message-body">
                        {selectedInquiry.message}
                      </p>
                    </div>

                    {replies.length > 0 ? (
                      <div className={styles.threadSection}>
                        <h3 className={styles.threadHeading}>Balasan ({replies.length})</h3>
                        {replies.map((reply) => {
                          const fromMe = reply.sender.id === user.id;
                          return (
                            <div
                              key={reply.id}
                              className={`${styles.replyItem} ${fromMe ? styles.replyItemMine : ""}`}
                            >
                              <div className={styles.replyMeta}>
                                <strong>{fromMe ? "Anda" : reply.sender.name}</strong>
                                <span className={styles.timestamp}>{formatDateTime(reply.createdAt)}</span>
                              </div>
                              <p className={styles.replyBody}>{reply.message}</p>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    {selectedInquiry.status !== "resolved" ? (
                      <form className={styles.replyForm} onSubmit={handleSendReply}>
                        <label htmlFor="floating-reply-input" className={styles.threadHeading}>
                          Balas langsung
                        </label>
                        <textarea
                          id="floating-reply-input"
                          className={styles.replyTextarea}
                          placeholder="Tulis balasan atau koordinasi serah terima di pos kampus..."
                          value={replyDraft}
                          onChange={(event) => setReplyDraft(event.target.value)}
                          maxLength={1000}
                        />
                        <div className={styles.replyActions}>
                          <button type="submit" className={styles.replySubmit} disabled={sending}>
                            <Send size={13} aria-hidden="true" />
                            <span>{sending ? "Mengirim..." : "Kirim Balasan"}</span>
                          </button>
                          {isIncoming ? (
                            <button
                              type="button"
                              className={styles.resolveButton}
                              disabled={resolving}
                              onClick={handleResolve}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                              <span>{resolving ? "Menyimpan..." : "Tandai Selesai"}</span>
                            </button>
                          ) : null}
                        </div>
                      </form>
                    ) : null}
                  </>
                );
              })()
            )}
          </div>

          <footer className={styles.panelFooter}>
            <Link className={styles.dashboardLink} to="/dashboard" onClick={() => setOpen(false)}>
              <span>Buka Dashboard Saya</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            {viewMode === "list" && selectedInquiry ? (
              <button
                type="button"
                className={styles.resolveButton}
                onClick={() => setViewMode("detail")}
              >
                Buka Pesan Terpilih
              </button>
            ) : null}
          </footer>
        </section>
      ) : null}

      <button
        ref={fabRef}
        type="button"
        className={styles.fabButton}
        aria-expanded={open}
        aria-controls="floating-inbox-panel"
        aria-label={
          incomingPending.length > 0
            ? `Pesan masuk (${incomingPending.length} belum dibalas)`
            : "Buka kotak pesan masuk"
        }
        onClick={toggleOpen}
      >
        {incomingPending.length > 0 && !open ? <span className={styles.fabPulse} aria-hidden="true" /> : null}
        <Mail size={20} aria-hidden="true" />
        <span className={styles.fabLabel}>
          {incomingPending.length > 0 ? "Pesan Masuk" : "Pesan"}
        </span>
        {incomingPending.length > 0 ? (
          <span className={styles.fabBadge}>{incomingPending.length > 99 ? "99+" : incomingPending.length}</span>
        ) : null}
      </button>
    </div>
  );
}
