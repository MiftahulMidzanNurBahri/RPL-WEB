import type { PrismaClient } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

export const ReportRetentionDays = 14;
export const MaxItemRenewals = 1;
export const ItemRenewedAction = "Memperpanjang masa aktif laporan selama 14 hari";
const RetentionMilliseconds = ReportRetentionDays * 24 * 60 * 60 * 1000;
type RenewalReader = Pick<PrismaClient, "activityLog">;

export function reportExpirationDate(from = new Date()): Date {
  return new Date(from.getTime() + RetentionMilliseconds);
}

export function hasReachedRenewalLimit(
  renewalCount: number,
  maxRenewals = MaxItemRenewals
): boolean {
  return renewalCount >= maxRenewals;
}

export async function countItemRenewals(
  itemId: string,
  database: RenewalReader = prisma
): Promise<number> {
  return database.activityLog.count({
    where: { itemId, action: ItemRenewedAction }
  });
}

export async function loadItemRenewalCounts(itemIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (itemIds.length === 0) return counts;

  const grouped = await prisma.activityLog.groupBy({
    by: ["itemId"],
    where: {
      itemId: { in: itemIds },
      action: ItemRenewedAction
    },
    _count: { _all: true }
  });

  for (const row of grouped) {
    if (row.itemId) counts.set(row.itemId, row._count._all);
  }
  return counts;
}

export async function archiveExpiredReports(now = new Date()): Promise<void> {
  await prisma.item.updateMany({
    where: {
      status: { in: ["lost", "found"] },
      archivedAt: null,
      deletedAt: null,
      expiresAt: { lte: now }
    },
    data: { archivedAt: now }
  });
}

export function activeReportWhere(now = new Date()) {
  return {
    status: { in: ["lost", "found"] },
    archivedAt: null,
    deletedAt: null,
    expiresAt: { gt: now }
  };
}
