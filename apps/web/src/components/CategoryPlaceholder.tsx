import {
  BookOpen,
  Glasses,
  KeyRound,
  Laptop,
  PackageSearch,
  ShieldCheck,
  Shirt,
  Wallet
} from "lucide-react";
import styles from "../styles/CategoryPlaceholder.module.css";

interface CategoryPlaceholderProps {
  category: string | null | undefined;
  reportType?: "lost" | "found";
  compact?: boolean;
}

function categoryIcon(category: string | null | undefined) {
  switch (category) {
    case "Elektronik & Gadget":
      return Laptop;
    case "KTM & Dompet":
      return Wallet;
    case "Kunci Kendaraan":
      return KeyRound;
    case "Buku & Dokumen Kuliah":
      return BookOpen;
    case "Pakaian & Jaket Almamater":
      return Shirt;
    case "Kacamata":
      return Glasses;
    default:
      return PackageSearch;
  }
}

export function CategoryPlaceholder({
  category,
  reportType = "lost",
  compact = false
}: CategoryPlaceholderProps) {
  const Icon = categoryIcon(category);
  const label = category || "Barang Kampus";
  const proofNote =
    reportType === "lost" ? "Tanpa foto, verifikasi via ciri khusus" : "Pratinjau kategori barang";

  return (
    <div className={`${styles.box} ${compact ? styles.compact : ""}`} aria-hidden="true">
      <div className={styles.iconFrame}>
        <Icon size={compact ? 28 : 36} strokeWidth={1.7} />
      </div>
      <div className={styles.textBlock}>
        <strong>{label}</strong>
        <span className={styles.proofTag}>
          <ShieldCheck size={12} />
          <span>{proofNote}</span>
        </span>
      </div>
    </div>
  );
}
