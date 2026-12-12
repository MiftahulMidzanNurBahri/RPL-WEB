import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, GraduationCap, KeyRound, ShieldCheck } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { useToast } from "../components/Toast";
import styles from "../styles/Pages.module.css";

export function AuthPage() {
  const location = useLocation();
  const isRegister = location.pathname === "/register";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [studentNumber, setStudentNumber] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { signIn, register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const returnTo = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isRegister && password !== confirmPassword) {
      setError("Kata sandi dan konfirmasi kata sandi tidak sama.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      if (isRegister) {
        await register({ name, email, password, confirmPassword, ...(studentNumber ? { studentNumber } : {}) });
        showToast("Akun berhasil dibuat.", "success");
      } else {
        await signIn({ email, password });
        showToast("Selamat datang kembali.", "success");
      }
      navigate(returnTo || "/dashboard", { replace: true });
    } catch (requestError) {
      const message = requestError instanceof ApiClientError
        ? requestError.message
        : "Layanan autentikasi belum dapat dihubungi.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const useDemoAccount = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("password123");
    setSubmitting(true);
    setError("");
    try {
      await signIn({ email: demoEmail, password: "password123" });
      showToast("Masuk dengan akun demo.", "success");
      navigate(returnTo || "/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Akun demo belum dapat digunakan.");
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
            AKUN CIVITAS PRADITA
          </div>
          <h1>
            {isRegister ? "Mulai dari" : "Senang melihat"}
            <br />
            <span>{isRegister ? "sini." : "Anda kembali."}</span>
          </h1>
          <p>Gunakan akun institusi untuk mengelola laporan dan menghubungi pelapor dengan aman.</p>
          <div className={styles.authTrust}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>Kontak pribadi hanya digunakan untuk kebutuhan akun dan tidak ditampilkan di katalog.</span>
          </div>
        </section>

        <section className={styles.authPanel}>
          <div className={styles.authPanelHeading}>
            <div className={styles.authIcon}>
              <GraduationCap size={22} aria-hidden="true" />
            </div>
            <div>
              <div className={styles.eyebrow}>{isRegister ? "PENDAFTARAN" : "AKSES AKUN"}</div>
              <h2>{isRegister ? "Buat Akun Pradita" : "Masuk ke Akun"}</h2>
            </div>
          </div>

          <form className={styles.formStack} onSubmit={authenticate}>
            {isRegister && (
              <label className={styles.formField}>
                Nama lengkap
                <input
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            )}
            <label className={styles.formField}>
              Email institusi
              <input
                type="email"
                autoComplete="username"
                required
                maxLength={254}
                placeholder="nama@student.pradita.ac.id"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            {isRegister && email.endsWith("@student.pradita.ac.id") && (
              <label className={styles.formField}>
                <span>NIM <span className={styles.optional}>(opsional)</span></span>
                <input maxLength={40} value={studentNumber} onChange={(event) => setStudentNumber(event.target.value)} />
              </label>
            )}
            <div className={styles.formField}>
              <div className={styles.fieldLabelRow}>
                <label htmlFor="auth-password-input">Kata sandi</label>
                {!isRegister && (
                  <Link className={styles.forgotLink} to="/forgot-password">
                    Lupa kata sandi?
                  </Link>
                )}
              </div>
              <span className={styles.passwordInputWrap}>
                <input
                  id="auth-password-input"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  required
                  minLength={isRegister ? 8 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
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
              {isRegister && <small>Minimal 8 karakter.</small>}
            </div>
            {isRegister && (
              <label className={styles.formField}>
                Konfirmasi kata sandi
                <span className={styles.passwordInputWrap}>
                  <input
                    type={confirmPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                  <button
                    className={styles.passwordToggle}
                    type="button"
                    aria-label={confirmPasswordVisible ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                    aria-pressed={confirmPasswordVisible}
                    onClick={() => setConfirmPasswordVisible((visible) => !visible)}
                  >
                    {confirmPasswordVisible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </span>
              </label>
            )}
            {error && <div className={styles.formError} role="alert">{error}</div>}
            <button className="button button--primary button--wide" disabled={submitting} type="submit">
              {submitting ? "Memproses..." : isRegister ? "Buat Akun" : "Masuk"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>

          <div className={styles.authSwitch}>
            {isRegister ? "Sudah memiliki akun?" : "Belum memiliki akun?"}
            <Link to={isRegister ? "/login" : "/register"}>{isRegister ? "Masuk" : "Daftar"}</Link>
          </div>

          {!isRegister && import.meta.env.DEV && (
            <div className={styles.demoAccounts}>
              <div className={styles.demoHeading}>
                <KeyRound size={15} aria-hidden="true" /> AKSES DEMO
              </div>
              <button type="button" disabled={submitting} onClick={() => void useDemoAccount("alex.rivera@student.pradita.ac.id")}>
                <span>
                  <strong>Alex Rivera</strong>
                  <small>Mahasiswa</small>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" disabled={submitting} onClick={() => void useDemoAccount("sarah.jenkins@pradita.ac.id")}>
                <span>
                  <strong>Dr. Sarah Jenkins</strong>
                  <small>Dosen / staf</small>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
