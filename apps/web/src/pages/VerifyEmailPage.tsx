import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, MailCheck, RefreshCw, ShieldAlert } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiClientError, apiRequest, type ApiData } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

interface SendVerificationResponse {
  emailVerified: boolean;
  sent: boolean;
  mode?: string;
  previewUrl?: string;
  message?: string;
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [status, setStatus] = useState<"verifying" | "verified" | "error" | "idle">(
    token ? "verifying" : "idle"
  );
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus(user?.emailVerified ? "verified" : "idle");
      return;
    }

    let active = true;
    setStatus("verifying");
    apiRequest<ApiData<{ emailVerified: boolean; email: string }>>("/api/auth/verification/confirm", {
      method: "POST",
      body: JSON.stringify({ token })
    })
      .then(async (response) => {
        if (!active) return;
        setStatus("verified");
        setMessage(`Email ${response.data.email} berhasil diverifikasi.`);
        await refreshUser().catch(() => {});
      })
      .catch((requestError) => {
        if (!active) return;
        setStatus("error");
        setMessage(
          requestError instanceof ApiClientError
            ? requestError.message
            : "Tautan verifikasi tidak valid atau sudah kedaluwarsa."
        );
      });

    return () => {
      active = false;
    };
  }, [token, refreshUser, user?.emailVerified]);

  const resendVerification = async () => {
    setSending(true);
    try {
      const response = await apiRequest<ApiData<SendVerificationResponse>>("/api/auth/verification/send", {
        method: "POST"
      });
      if (response.data.emailVerified) {
        setStatus("verified");
        setMessage("Email institusi Anda sudah terverifikasi.");
        await refreshUser().catch(() => {});
        return;
      }
      setPreviewUrl(response.data.previewUrl ?? null);
      showToast("Tautan verifikasi baru telah dibuat/dikirim.", "success");
    } catch (requestError) {
      showToast(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Tautan verifikasi belum dapat dikirim.",
        "error"
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={styles.pageShell}>
      <div className={styles.container}>
        <div className={styles.verifyCard}>
          <div className={styles.eyebrow}>
            <span />
            VERIFIKASI EMAIL INSTITUSI
          </div>

          {status === "verifying" && (
            <>
              <h1>Memverifikasi Email Anda...</h1>
              <p>Mohon tunggu sebentar selagi kami memeriksa tautan verifikasi.</p>
            </>
          )}

          {status === "verified" && (
            <>
              <div className={styles.verifyIconOk}>
                <CheckCircle2 size={28} aria-hidden="true" />
              </div>
              <h1>Email Terverifikasi</h1>
              <p>{message || "Email institusi Universitas Pradita Anda telah aktif dan terverifikasi."}</p>
              <div className={styles.diagonalBannerActions}>
                <Link className="button button--primary" to="/dashboard">
                  Buka Dashboard Saya <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <Link className="button button--teal" to="/report">
                  Buat Laporan
                </Link>
              </div>
            </>
          )}

          {status === "error" && (
            <>
              <div className={styles.verifyIconError}>
                <ShieldAlert size={28} aria-hidden="true" />
              </div>
              <h1>Verifikasi Belum Berhasil</h1>
              <p>{message}</p>
              {user ? (
                <button
                  type="button"
                  className="button button--primary"
                  disabled={sending}
                  onClick={() => void resendVerification()}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>{sending ? "Mengirim..." : "Kirim Ulang Tautan Verifikasi"}</span>
                </button>
              ) : (
                <Link className="button button--primary" to="/login">
                  Masuk untuk Minta Tautan Baru
                </Link>
              )}
            </>
          )}

          {status === "idle" && (
            <>
              <div className={styles.verifyIconPending}>
                <MailCheck size={28} aria-hidden="true" />
              </div>
              <h1>Verifikasi Email Kampus Anda</h1>
              <p>
                {user
                  ? `Kirim tautan verifikasi ke ${user.email} untuk mengonfirmasi kepemilikan akun institusi Anda.`
                  : "Masuk ke akun Anda untuk meminta tautan verifikasi email institusi."}
              </p>
              {user ? (
                <button
                  type="button"
                  className="button button--primary"
                  disabled={sending}
                  onClick={() => void resendVerification()}
                >
                  {sending ? "Mengirim..." : "Kirim Tautan Verifikasi"}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              ) : (
                <Link className="button button--primary" to="/login">
                  Masuk ke Akun
                </Link>
              )}
            </>
          )}

          {previewUrl && (
            <div className={styles.devPreviewBox}>
              <strong>Mode Dev Lokal (tanpa SMTP)</strong>
              <p>Klik tombol di bawah untuk langsung menyelesaikan verifikasi email:</p>
              <Link className="button button--teal" to={new URL(previewUrl).pathname + new URL(previewUrl).search}>
                Verifikasi Email Sekarang <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
