import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Clock3,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PackageSearch,
  PlusSquare,
  ShieldCheck,
  Sun,
  X
} from "lucide-react";
import { apiRequest, type ApiData } from "../api/client";
import { useAuth } from "../auth/AuthProvider";
import { useToast } from "./Toast";
import { INQUIRIES_UPDATED_EVENT } from "./FloatingInbox";
import { useTheme } from "../theme/ThemeContext";
import styles from "../styles/Navbar.module.css";

const links = [
  { to: "/", label: "Beranda", end: true },
  { to: "/items", label: "Cari Barang", end: false },
  { to: "/report", label: "Buat Laporan", end: false },
  { to: "/dashboard", label: "Dashboard Saya", end: false }
];

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [attentionCount, setAttentionCount] = useState(0);
  const { user, signOut } = useAuth();
  const { showToast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();

  useEffect(() => {
    if (!user) {
      setAttentionCount(0);
      return;
    }
    let active = true;
    const refreshAttention = () => {
      apiRequest<ApiData<{ matchCount?: number; pendingInquiries?: number }>>("/api/dashboard/me")
        .then((res) => {
          if (!active) return;
          const count = (res.data.pendingInquiries ?? 0) + (res.data.matchCount ?? 0);
          setAttentionCount(count);
        })
        .catch(() => {
          if (active) setAttentionCount(0);
        });
    };

    refreshAttention();
    window.addEventListener(INQUIRIES_UPDATED_EVENT, refreshAttention);
    return () => {
      active = false;
      window.removeEventListener(INQUIRIES_UPDATED_EVENT, refreshAttention);
    };
  }, [user, location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const logout = async () => {
    try {
      await signOut();
      setMenuOpen(false);
      window.location.replace("/");
    } catch {
      showToast("Sesi belum dapat diakhiri.", "error");
    }
  };

  return (
    <header className={styles.header}>
      <div className={styles.topBar}>
        <div className={styles.topInner}>
          <Link className={styles.brand} to="/" aria-label="PraditaFind - Lost &amp; Found Universitas Pradita" onClick={() => setMenuOpen(false)}>
            <span className={styles.brandMark} aria-hidden="true">
              <PackageSearch size={20} strokeWidth={2.2} />
            </span>
            <span className={styles.brandText}>
              <strong>
                Pradita<span>Find</span>
              </strong>
              <small>LOST &amp; FOUND UNIVERSITAS PRADITA</small>
            </span>
          </Link>

          <div className={styles.utilityList} aria-label="Informasi layanan kampus">
            <div className={styles.utilityItem}>
              <span className={styles.utilityIcon} aria-hidden="true"><Clock3 size={16} /></span>
              <span>
                <small>Jam Layanan</small>
                <strong>09:00 - 19:00 WIB</strong>
              </span>
            </div>
            <div className={styles.utilityItem}>
              <span className={styles.utilityIcon} aria-hidden="true"><ShieldCheck size={16} /></span>
              <span>
                <small>Titik Penyerahan</small>
                <strong>Student Lounge Gd. A Lt. 2</strong>
              </span>
            </div>
            <div className={styles.utilityItem}>
              <span className={styles.utilityIcon} aria-hidden="true"><MapPin size={16} /></span>
              <span>
                <small>Area Kampus</small>
                <strong>Gading Serpong</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.navBarWrap}>
        <div className={styles.navBar}>
          <div className={styles.mobileBar}>
            <button
              className={styles.menuToggle}
              type="button"
              aria-label={menuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
              <span>Menu</span>
            </button>
          </div>

          <nav className={`${styles.navigation} ${menuOpen ? styles.navigationOpen : ""}`} aria-label="Navigasi utama">
            <div className={styles.navLinks}>
              {links.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) => `${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
                  onClick={() => setMenuOpen(false)}
                >
                  <span>{label}</span>
                  {to === "/dashboard" && user && attentionCount > 0 && (
                    <span
                      className={styles.navBadge}
                      aria-label={`${attentionCount} pembaruan pesan atau kecocokan`}
                    >
                      {attentionCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>

            <div className={styles.accountLinks}>
              <button
                className={styles.squareAction}
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
                title={theme === "dark" ? "Mode terang" : "Mode gelap"}
              >
                {theme === "dark" ? <Sun size={17} strokeWidth={2.1} aria-hidden="true" /> : <Moon size={17} strokeWidth={2.1} aria-hidden="true" />}
              </button>

              <Link
                className={`${styles.squareAction} ${styles.quickReportMobile}`}
                to="/report"
                aria-label="Buat laporan baru"
                title="Buat laporan baru"
                onClick={() => setMenuOpen(false)}
              >
                <PlusSquare size={17} aria-hidden="true" />
              </Link>

              {user ? (
                <>
                  <NavLink
                    className={({ isActive }) => `${styles.profileLink} ${isActive ? styles.profileLinkActive : ""}`}
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className={styles.avatar}>{user.avatarInitials}</span>
                    <span>{user.name.split(" ")[0]}</span>
                  </NavLink>
                  <button
                    className={styles.squareAction}
                    type="button"
                    title="Keluar dari akun"
                    aria-label="Keluar dari akun"
                    onClick={() => void logout()}
                  >
                    <LogOut size={17} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <Link className={styles.loginLink} to="/login" onClick={() => setMenuOpen(false)}>
                  <LogIn size={15} aria-hidden="true" />
                  <span>Masuk</span>
                </Link>
              )}

              {user && (
                <Link
                  className={styles.squareAction}
                  to="/dashboard"
                  title="Buka Dashboard Saya"
                  aria-label="Buka Dashboard Saya"
                  onClick={() => setMenuOpen(false)}
                >
                  <LayoutDashboard size={17} aria-hidden="true" />
                </Link>
              )}
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}
