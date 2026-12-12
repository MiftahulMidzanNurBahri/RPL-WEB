import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, MailCheck, ShieldCheck } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ApiClientError, apiRequest, type ApiData } from "../api/client";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

interface ForgotResponse {
  sent: boolean;
  message: string;
  mode?: string;
  previewUrl?: string;
}

export function PasswordRecoveryPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isReset = location.pathname === "/reset-password";
  const { showToast } = useToast();

  // Forgot state
  const [email, setEmail] = useState("");
  const [forgotDone, setForgotDone] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Reset state
  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submitForgot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await apiRequest<ApiData<ForgotResponse>>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      setForgotDone(true);
      setForgotMessage(response.data.message);
      setPreviewUrl(response.data.previewUrl ?? null);
      showToast("Permintaan atur ulang kata sandi diproses.", "success");
    } catch (requestError) {
      setError(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Permintaan atur ulang kata sandi belum dapat diproses."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("Kata sandi baru dan konfirmasi kata sandi tidak sama.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword, confirmPassword })
      });
      setResetDone(true);
      showToast("Kata sandi berhasil diatur ulang.", "success");
    } catch (requestError) {
      setError(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Kata sandi belum dapat diatur ulang."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.pageShell}>
      <div className={`${styles.container} ${styles.authPage}`}>
        <section className={styles.authIntro}>
          <span className={styles.cornerTopLeft} aria-hidden="true" />
          <span className={styles.cornerBottomRight} aria-hidden="true" />
          <div className={styles.eyebrow}>
            <span />
            PEMULIHAN AKUN PRADITA
          </div>
          <h1>
            {isReset ? "Buat Kata Sandi" : "Lupa Kata"}
            <br />
            <span>{isReset ? "Baru Anda." : "Sandi Akun?"}</span>
          </h1>
          <p>
            {isReset
              ? "Masukkan kata sandi baru minimal 8 karakter. Semua sesi sebelumnya akan otomatis keluar."
              : "Masukkan email institusi Anda untuk menerima tautan pengaturan ulang kata sandi yang berlaku 30 menit."}
          </p>
          <div className={styles.authTrust}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Tautan reset hanya berlaku satu kali dan terikat dengan akun resmi Universitas Pradita.</span>
          </div>
        </section>

        <section className={styles.authPanel}>
          <div className={styles.authPanelHeading}>
            <div className={styles.authIcon}>
              <KeyRound size={22} aria-hidden="true" />
            </div>
            <div>
              <div className={styles.eyebrow}>{isReset ? "ATUR ULANG SANDI" : "LUPA KATA SANDI"}</div>
              <h2>{isReset ? "Kata Sandi Baru" : "Kirim Tautan Reset"}</h2>
            </div>
          </div>

          {!isReset ? (
            forgotDone ? (
              <div className={styles.recoverySuccess}>
                <div className={styles.noPhotoStatus}>
                  <MailCheck size={18} aria-hidden="true" />
                  <strong>Permintaan Terkirim</strong>
                </div>
                <p>{forgotMessage}</p>
                {previewUrl && (
                  <div className={styles.devPreviewBox}>
                    <strong>Mode Dev Lokal (tanpa SMTP)</strong>
                    <p>Gunakan tautan pratinjau berikut untuk langsung mencoba halaman reset kata sandi:</p>
                    <Link className="button button--primary button--wide" to={new URL(previewUrl).pathname + new URL(previewUrl).search}>
                      Buka Halaman Atur Ulang Sandi <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                )}
                <Link className={styles.backLink} to="/login">
                  <ArrowLeft size={15} aria-hidden="true" /> Kembali ke Halaman Masuk
                </Link>
              </div>
            ) : (
              <form className={styles.formStack} onSubmit={submitForgot}>
                <label className={styles.formField}>
                  Email institusi
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="nama@student.pradita.ac.id"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                {error && <div className={styles.formError} role="alert">{error}</div>}
                <button className="button button--primary button--wide" disabled={submitting} type="submit">
                  {submitting ? "Mengirim..." : "Kirim Tautan Reset"}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <div className={styles.authSwitch}>
                  Sudah ingat kata sandi? <Link to="/login">Masuk</Link>
                </div>
              </form>
            )
          ) : resetDone ? (
            <div className={styles.recoverySuccess}>
              <div className={styles.noPhotoStatus}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <strong>Kata Sandi Diperbarui</strong>
              </div>
              <p>Kata sandi Anda telah berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.</p>
              <Link className="button button--primary button--wide" to="/login">
                Masuk Sekarang <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <form className={styles.formStack} onSubmit={submitReset}>
              {!searchParams.get("token") && (
                <label className={styles.formField}>
                  Token atur ulang
                  <input
                    required
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder="Tempel token dari email"
                  />
                </label>
              )}
              <label className={styles.formField}>
                Kata sandi baru
                <span className={styles.passwordInputWrap}>
                  <input
                    type={passwordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <button
                    className={styles.passwordToggle}
                    type="button"
                    aria-label={passwordVisible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    aria-pressed={passwordVisible}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </span>
                <small>Minimal 8 karakter.</small>
              </label>
              <label className={styles.formField}>
                Konfirmasi kata sandi baru
                <span className={styles.passwordInputWrap}>
                  <input
                    type={confirmVisible ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                  <button
                    className={styles.passwordToggle}
                    type="button"
                    aria-label={confirmVisible ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                    aria-pressed={confirmVisible}
                    onClick={() => setConfirmVisible((visible) => !visible)}
                  >
                    {confirmVisible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </span>
              </label>
              {error && <div className={styles.formError} role="alert">{error}</div>}
              <button className="button button--primary button--wide" disabled={submitting} type="submit">
                {submitting ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
