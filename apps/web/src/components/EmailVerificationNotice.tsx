import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail, MailCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import styles from "../styles/Pages.module.css";

interface SendVerificationResponse {
  data: {
    emailVerified: boolean;
    sent: boolean;
    mode?: string;
    previewUrl?: string;
    message?: string;
  };
}

interface EmailVerificationBannerProps {
  emailVerified?: boolean;
  variant: "profile" | "dashboard";
}

function toInternalRoute(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url.startsWith("/") ? url : null;
  }
}

export function EmailVerificationNotice({ emailVerified, variant }: EmailVerificationBannerProps) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  if (variant === "dashboard" && emailVerified !== false) {
    return null;
  }

  const handleSend = async () => {
    setSending(true);
    setError(null);
    setMessage(null);
    setPreviewUrl(null);
    try {
      const response = await apiRequest<SendVerificationResponse>("/api/auth/verification/send", {
        method: "POST"
      });
      setMessage(
        response.data.message ||
          (response.data.emailVerified
            ? "Email Anda sudah terverifikasi."
            : "Tautan verifikasi email berhasil dibuat.")
      );
      if (response.data.previewUrl) {
        setPreviewUrl(response.data.previewUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim tautan verifikasi.");
    } finally {
      setSending(false);
    }
  };

  const previewRoute = previewUrl ? toInternalRoute(previewUrl) : null;

  if (variant === "profile") {
    return (
      <div className={styles.profileMeta}>
        <span>Status verifikasi email</span>
        {emailVerified ? (
          <strong className={styles.verifyStatusOk}>
            <MailCheck size={15} aria-hidden="true" /> Terverifikasi
          </strong>
        ) : (
          <div className={styles.verifyPendingStack}>
            <strong className={styles.verifyStatusPending}>
              <Mail size={15} aria-hidden="true" /> Belum Terverifikasi
            </strong>
            <div className={styles.verifyBannerActions}>
              <button
                className="button button--outline"
                type="button"
                disabled={sending}
                onClick={handleSend}
              >
                {sending ? "Mengirim..." : "Kirim Tautan Verifikasi"}
              </button>
              <Link className="button button--teal" to="/verify-email">
                Buka Halaman Verifikasi
              </Link>
            </div>
            {message && <p className={styles.verifyFeedbackOk}>{message}</p>}
            {error && <p className={styles.verifyFeedbackErr}>{error}</p>}
            {previewUrl && (
              <div className={styles.devPreviewBox}>
                <strong>Mode Dev Lokal (tanpa SMTP)</strong>
                <p>Buka tautan verifikasi berikut untuk langsung menyelesaikan verifikasi:</p>
                {previewRoute ? (
                  <Link className="button button--primary" to={previewRoute}>
                    Buka Tautan Verifikasi
                  </Link>
                ) : (
                  <a className="button button--primary" href={previewUrl}>
                    Buka Tautan Verifikasi
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className={styles.verifyBanner} aria-label="Status verifikasi email">
      <div className={styles.verifyBannerContent}>
        <span className={styles.verifyIconPending} aria-hidden="true">
          <Mail size={18} />
        </span>
        <div>
          <strong>Email akun Anda belum terverifikasi</strong>
          <p>
            Verifikasi email institusi agar pemulihan kata sandi dan notifikasi laporan berjalan lancar.
          </p>
          {message && <p className={styles.verifyFeedbackOk}>{message}</p>}
          {error && <p className={styles.verifyFeedbackErr}>{error}</p>}
          {previewUrl && (
            <div className={styles.devPreviewBox}>
              <strong>Mode Dev Lokal:</strong>
              {previewRoute ? (
                <Link className="button button--teal" to={previewRoute}>
                  Verifikasi Sekarang
                </Link>
              ) : (
                <a className="button button--teal" href={previewUrl}>
                  Verifikasi Sekarang
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      <div className={styles.verifyBannerActions}>
        <button
          className="button button--primary"
          type="button"
          disabled={sending}
          onClick={handleSend}
        >
          {sending ? "Mengirim..." : "Kirim Tautan"}
        </button>
        <Link className="button button--outline" to="/verify-email">
          Verifikasi Sekarang
        </Link>
      </div>
    </section>
  );
}
