import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { CategoryPlaceholder } from "./CategoryPlaceholder";
import { StatusBadge, type ItemStatus } from "./StatusBadge";
import styles from "../styles/ItemCard.module.css";

export interface ItemCardData {
  id: string;
  title: string;
  category: string | null;
  reportType?: "lost" | "found";
  status: ItemStatus;
  location: string | null;
  dropOffPoint?: string | null;
  incidentDate: string | null;
  createdAt?: string;
  expiresAt?: string | null;
  imageUrl?: string | null;
  reporter?: { name: string; avatarInitials: string };
}

interface ItemCardProps {
  item: ItemCardData;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" })
    .format(new Date(value));
}

function computeRetentionRail(item: ItemCardData): {
  percent: number;
  valueLabel: string;
  topLabel: string;
  bottomLabel: string;
} {
  if (item.status === "returned") {
    return {
      percent: 100,
      valueLabel: "100%",
      topLabel: "Status",
      bottomLabel: "Selesai"
    };
  }
  if (!item.expiresAt || !item.createdAt) {
    return {
      percent: 100,
      valueLabel: "Aktif",
      topLabel: "Masa",
      bottomLabel: "14 hari"
    };
  }
  const start = new Date(item.createdAt).getTime();
  const end = new Date(item.expiresAt).getTime();
  const now = Date.now();
  const totalMs = Math.max(1, end - start);
  const remainingMs = Math.max(0, end - now);
  const ratio = Math.min(1, Math.max(0.08, remainingMs / totalMs));
  const daysLeft = Math.max(0, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));

  return {
    percent: Math.round(ratio * 100),
    valueLabel: `${daysLeft}h`,
    topLabel: "Sisa",
    bottomLabel: "14 hari"
  };
}

export function ItemCard({ item }: ItemCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const rail = computeRetentionRail(item);
  const displayPlace = item.location || (item.dropOffPoint ? `Titik temu: ${item.dropOffPoint}` : "Area Kampus Pradita");

  return (
    <article className={`${styles.card} ${styles[`card_${item.status}`]}`}>
      <Link className={styles.link} to={`/items/${item.id}`} aria-label={`Lihat ${item.title}`}>
        <div className={styles.rail} aria-hidden="true">
          <div className={styles.railMetric}>
            <small>{rail.topLabel}</small>
            <strong>{rail.valueLabel}</strong>
          </div>
          <div className={styles.railTrack}>
            <div className={styles.railFill} style={{ height: `${rail.percent}%` }} />
          </div>
          <div className={styles.railMetric}>
            <small>Batas</small>
            <span>{rail.bottomLabel}</span>
          </div>
        </div>

        <div className={styles.main}>
          <div className={styles.imageFrame}>
            {item.imageUrl && !imageFailed ? (
              <img
                className={styles.image}
                src={item.imageUrl}
                alt={item.title}
                loading="lazy"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <CategoryPlaceholder
                category={item.category}
                reportType={item.reportType ?? (item.status === "found" ? "found" : "lost")}
                compact
              />
            )}
            <StatusBadge className={styles.status} status={item.status} />
          </div>

          <div className={styles.content}>
            {item.category && <div className={styles.category}>{item.category}</div>}
            <h3>{item.title}</h3>
            <div className={styles.meta}>
              <div className={styles.location}>
                <MapPin size={14} aria-hidden="true" />
                <span>{displayPlace}</span>
              </div>
              {item.incidentDate && (
                <div className={styles.dateRow}>
                  <CalendarDays size={14} aria-hidden="true" />
                  <time dateTime={item.incidentDate}>{formatDate(item.incidentDate)}</time>
                </div>
              )}
            </div>
          </div>

          <div className={styles.ctaBar}>
            <span>Lihat Detail Laporan</span>
            <ArrowRight size={15} aria-hidden="true" />
          </div>
        </div>
      </Link>
    </article>
  );
}
