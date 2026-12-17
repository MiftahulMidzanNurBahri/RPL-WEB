import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { authenticatedUser, requireAuth } from "../middleware/auth.js";
import { ApiError } from "../lib/errors.js";
import { itemDto, paginationDto, userDto } from "../lib/dto.js";
import { isEmailVerified } from "../lib/verification-status.js";
import { prisma } from "../lib/prisma.js";
import { profileFields } from "../lib/schemas.js";
import { parseInput, paginationSchema } from "../lib/validation.js";
import { inquiryCreateSchema, inquiryReplySchema, inquiryUpdateSchema } from "../lib/schemas.js";
import { scoreMatch } from "../services/matching.js";
import { activeReportWhere, archiveExpiredReports, loadItemRenewalCounts } from "../services/item-archiving.js";

export const domainRouter = Router();

const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    error: { code: "RATE_LIMITED", message: "Batas pengiriman pesan tercapai. Coba lagi nanti.", fields: {} }
  }
});

const participantSelect = { id: true, name: true, avatarInitials: true } as const;
const itemOwnerSelect = { id: true, name: true, avatarInitials: true } as const;

domainRouter.get("/dashboard/summary", async (_request, response) => {
  await archiveExpiredReports();
  const now = new Date();
  const activeWhere = activeReportWhere(now);
  const [lostActive, foundActive, returned, latestItems] = await Promise.all([
    prisma.item.count({ where: { ...activeWhere, status: "lost" } }),
    prisma.item.count({ where: { ...activeWhere, status: "found" } }),
    prisma.item.count({ where: { status: "returned", deletedAt: null } }),
    prisma.item.findMany({
      where: activeWhere,
      include: { reporter: { select: itemOwnerSelect } },
      orderBy: { createdAt: "desc" },
      take: 8
    })
  ]);
  response.json({
    data: {
      lostActive,
      foundActive,
      returned,
      latestItems: latestItems.map((item) => itemDto(item))
    }
  });
});

async function findMatches(userId: string) {
  const now = new Date();
  const activeWhere = activeReportWhere(now);
  const ownItems = await prisma.item.findMany({
    where: { ...activeWhere, reporterId: userId }
  });
  const candidateItems = await prisma.item.findMany({
    where: {
      ...activeWhere,
      reporterId: { not: userId },
    },
    include: { reporter: { select: itemOwnerSelect } }
  });

  return ownItems.flatMap((ownItem) => candidateItems
    .filter((candidate) => candidate.reportType !== ownItem.reportType)
    .map((candidate) => {
      const result = scoreMatch(ownItem, candidate);
      if (!result.hasIdentityEvidence || result.score < 30) return null;
      return {
        ownItem: itemDto(ownItem, { isMine: true, includePrivate: true }),
        candidate: itemDto(candidate),
        score: result.score,
        percentage: Math.round((result.score / 105) * 100),
        reasons: result.reasons
      };
    })
    .filter((match) => match !== null))
    .sort((first, second) => second.score - first.score);
}

domainRouter.get("/matches", requireAuth, async (request, response) => {
  await archiveExpiredReports();
  const query = parseInput(paginationSchema.extend({ itemId: z.string().max(100).optional() }).strict(), request.query);
  const userId = authenticatedUser(request).id;
  let matches = await findMatches(userId);
  if (query.itemId) matches = matches.filter((match) => match.ownItem.id === query.itemId);
  const total = matches.length;
  const start = (query.page - 1) * query.pageSize;
  response.json({
    data: matches.slice(start, start + query.pageSize),
    pagination: paginationDto(query.page, query.pageSize, total)
  });
});

domainRouter.get("/dashboard/me/archived", requireAuth, async (request, response) => {
  await archiveExpiredReports();
  const query = parseInput(paginationSchema, request.query);
  const userId = authenticatedUser(request).id;
  const where = { reporterId: userId, archivedAt: { not: null }, deletedAt: null };
  const [items, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      orderBy: { archivedAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    }),
    prisma.item.count({ where })
  ]);
  const renewalCounts = await loadItemRenewalCounts(items.map((item) => item.id));
  response.json({
    data: items.map((item) =>
      itemDto(item, {
        isMine: true,
        includePrivate: true,
        renewalCount: renewalCounts.get(item.id) ?? 0
      })
    ),
    pagination: paginationDto(query.page, query.pageSize, total)
  });
});

domainRouter.get("/dashboard/me", requireAuth, async (request, response) => {
  await archiveExpiredReports();
  const userId = authenticatedUser(request).id;
  const now = new Date();
  const activeWhere = activeReportWhere(now);
  const [lost, found, returned, matches, pendingInquiries, recentItems] = await Promise.all([
    prisma.item.count({ where: { ...activeWhere, reporterId: userId, status: "lost" } }),
    prisma.item.count({ where: { ...activeWhere, reporterId: userId, status: "found" } }),
    prisma.item.count({ where: { reporterId: userId, status: "returned", deletedAt: null } }),
    findMatches(userId),
    prisma.inquiry.count({ where: { recipientId: userId, status: "pending" } }),
    prisma.item.findMany({
      where: {
        reporterId: userId,
        deletedAt: null,
        archivedAt: null,
        OR: [{ status: "returned" }, { ...activeWhere }]
      },
      orderBy: { updatedAt: "desc" },
      take: 10
    })
  ]);
  const renewalCounts = await loadItemRenewalCounts(recentItems.map((item) => item.id));
  response.json({
    data: {
      lost,
      found,
      returned,
      matchCount: matches.length,
      pendingInquiries,
      recentItems: recentItems.map((item) =>
        itemDto(item, {
          isMine: true,
          includePrivate: true,
          renewalCount: renewalCounts.get(item.id) ?? 0
        })
      )
    }
  });
});

domainRouter.post("/items/:id/inquiries", requireAuth, inquiryLimiter, async (request, response) => {
  await archiveExpiredReports();
  const input = parseInput(inquiryCreateSchema, request.body);
  const user = authenticatedUser(request);
  const itemId = request.params.id;
  if (typeof itemId !== "string") throw new ApiError(400, "INVALID_ITEM_ID", "ID laporan tidak valid.");
  const item = await prisma.item.findFirst({
    where: { id: itemId, ...activeReportWhere() },
    select: { id: true, reporterId: true, title: true, status: true }
  });
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "Laporan barang tidak ditemukan.");
  if (item.reporterId === user.id) throw new ApiError(400, "OWN_ITEM", "Anda tidak dapat menghubungi diri sendiri.");
  if (item.status === "returned") throw new ApiError(409, "ITEM_ALREADY_RETURNED", "Laporan barang sudah selesai.");

  const inquiry = await prisma.$transaction(async (transaction) => {
    const created = await transaction.inquiry.create({
      data: {
        itemId: item.id,
        senderId: user.id,
        recipientId: item.reporterId,
        kind: input.kind,
        message: input.message
      },
      include: {
        item: { select: { id: true, title: true } },
        sender: { select: participantSelect },
        recipient: { select: participantSelect }
      }
    });
    await transaction.activityLog.create({
      data: { userId: user.id, itemId: item.id, action: `Mengirim pesan terkait laporan ${item.title}` }
    });
    await transaction.activityLog.create({
      data: { userId: item.reporterId, itemId: item.id, action: `Menerima pesan terkait laporan ${item.title}` }
    });
    return created;
  });
  response.status(201).json({ data: { ...inquiry, replies: [] } });
});

interface InquiryReplyDto {
  id: string;
  inquiryId: string;
  message: string;
  createdAt: Date;
  sender: { id: string; name: string; avatarInitials: string };
}

async function loadRepliesForInquiries(
  inquiries: Array<{ id: string; senderId: string; recipientId: string }>
): Promise<Map<string, InquiryReplyDto[]>> {
  const byInquiry = new Map<string, InquiryReplyDto[]>();
  if (inquiries.length === 0) return byInquiry;

  const inquiryIds = new Set(inquiries.map((inquiry) => inquiry.id));
  const participantIds = [...new Set(inquiries.flatMap((inquiry) => [inquiry.senderId, inquiry.recipientId]))];

  const logs = await prisma.activityLog.findMany({
    where: { userId: { in: participantIds } },
    orderBy: { createdAt: "asc" },
    include: { user: { select: participantSelect } }
  });

  for (const log of logs) {
    if (!log.metadata || typeof log.metadata !== "object" || Array.isArray(log.metadata)) continue;
    const meta = log.metadata as Record<string, unknown>;
    if (meta.type !== "inquiry_reply") continue;
    if (typeof meta.inquiryId !== "string" || !inquiryIds.has(meta.inquiryId)) continue;
    if (typeof meta.message !== "string") continue;

    const list = byInquiry.get(meta.inquiryId) ?? [];
    list.push({
      id: log.id,
      inquiryId: meta.inquiryId,
      message: meta.message,
      createdAt: log.createdAt,
      sender: log.user
    });
    byInquiry.set(meta.inquiryId, list);
  }

  return byInquiry;
}

domainRouter.get("/inquiries", requireAuth, async (request, response) => {
  const query = parseInput(paginationSchema, request.query);
  const userId = authenticatedUser(request).id;
  const where = { OR: [{ senderId: userId }, { recipientId: userId }] };
  const [inquiries, total] = await prisma.$transaction([
    prisma.inquiry.findMany({
      where,
      include: {
        item: { select: { id: true, title: true } },
        sender: { select: participantSelect },
        recipient: { select: participantSelect }
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    }),
    prisma.inquiry.count({ where })
  ]);
  const repliesByInquiry = await loadRepliesForInquiries(inquiries);
  const data = inquiries.map((inquiry) => ({
    ...inquiry,
    replies: repliesByInquiry.get(inquiry.id) ?? []
  }));
  response.json({ data, pagination: paginationDto(query.page, query.pageSize, total) });
});

domainRouter.get("/inquiries/:id", requireAuth, async (request, response) => {
  const inquiryId = request.params.id;
  if (typeof inquiryId !== "string") throw new ApiError(400, "INVALID_INQUIRY_ID", "ID pesan tidak valid.");
  const userId = authenticatedUser(request).id;
  const inquiry = await prisma.inquiry.findFirst({
    where: { id: inquiryId, OR: [{ senderId: userId }, { recipientId: userId }] },
    include: {
      item: { select: { id: true, title: true } },
      sender: { select: participantSelect },
      recipient: { select: participantSelect }
    }
  });
  if (!inquiry) throw new ApiError(404, "INQUIRY_NOT_FOUND", "Pesan tidak ditemukan.");
  const repliesByInquiry = await loadRepliesForInquiries([inquiry]);
  response.json({ data: { ...inquiry, replies: repliesByInquiry.get(inquiry.id) ?? [] } });
});

domainRouter.post("/inquiries/:id/replies", requireAuth, inquiryLimiter, async (request, response) => {
  const input = parseInput(inquiryReplySchema, request.body);
  const inquiryId = request.params.id;
  if (typeof inquiryId !== "string") throw new ApiError(400, "INVALID_INQUIRY_ID", "ID pesan tidak valid.");
  const user = authenticatedUser(request);

  const inquiry = await prisma.inquiry.findFirst({
    where: { id: inquiryId, OR: [{ senderId: user.id }, { recipientId: user.id }] },
    include: { item: { select: { id: true, title: true } } }
  });
  if (!inquiry) throw new ApiError(404, "INQUIRY_NOT_FOUND", "Pesan tidak ditemukan.");
  if (inquiry.status === "resolved") {
    throw new ApiError(409, "INQUIRY_RESOLVED", "Percakapan pesan ini sudah ditandai selesai.");
  }

  const nextStatus =
    inquiry.recipientId === user.id && inquiry.status === "pending" ? "replied" : inquiry.status;

  const replyLog = await prisma.$transaction(async (transaction) => {
    if (nextStatus !== inquiry.status) {
      await transaction.inquiry.update({
        where: { id: inquiry.id },
        data: { status: nextStatus }
      });
    }
    return transaction.activityLog.create({
      data: {
        userId: user.id,
        itemId: inquiry.itemId,
        action: inquiry.item
          ? `Membalas pesan terkait laporan ${inquiry.item.title}`
          : "Membalas pesan klaim/pertanyaan",
        metadata: {
          type: "inquiry_reply",
          inquiryId: inquiry.id,
          message: input.message
        }
      },
      include: { user: { select: participantSelect } }
    });
  });

  response.status(201).json({
    data: {
      id: replyLog.id,
      inquiryId: inquiry.id,
      message: input.message,
      createdAt: replyLog.createdAt,
      status: nextStatus,
      sender: replyLog.user
    }
  });
});

domainRouter.patch("/inquiries/:id", requireAuth, async (request, response) => {
  const input = parseInput(inquiryUpdateSchema, request.body);
  const inquiryId = request.params.id;
  if (typeof inquiryId !== "string") throw new ApiError(400, "INVALID_INQUIRY_ID", "ID pesan tidak valid.");
  const userId = authenticatedUser(request).id;
  const inquiry = await prisma.inquiry.findFirst({
    where: { id: inquiryId, recipientId: userId },
    select: { id: true, itemId: true }
  });
  if (!inquiry) throw new ApiError(404, "INQUIRY_NOT_FOUND", "Pesan tidak ditemukan.");
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.inquiry.update({
      where: { id: inquiry.id },
      data: { status: input.status },
      include: {
        item: { select: { id: true, title: true } },
        sender: { select: participantSelect },
        recipient: { select: participantSelect }
      }
    });
    const statusLabel = input.status === "replied" ? "dibalas" : input.status === "resolved" ? "selesai" : "menunggu";
    await transaction.activityLog.create({
      data: {
        userId,
        itemId: inquiry.itemId,
        action: `Memperbarui status pesan menjadi ${statusLabel}`
      }
    });
    return result;
  });
  const repliesByInquiry = await loadRepliesForInquiries([updated]);
  response.json({ data: { ...updated, replies: repliesByInquiry.get(updated.id) ?? [] } });
});

domainRouter.get("/profile", requireAuth, async (request, response) => {
  const user = await prisma.user.findUnique({ where: { id: authenticatedUser(request).id } });
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Akun tidak ditemukan.");
  const emailVerified = await isEmailVerified(user.id, user.email);
  response.json({ data: userDto(user, { emailVerified }) });
});

domainRouter.put("/profile", requireAuth, async (request, response) => {
  const input = parseInput(z.object(profileFields).strict(), request.body);
  const userId = authenticatedUser(request).id;
  const user = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.user.update({
      where: { id: userId },
      data: {
        name: input.name,
        ...(input.phone === undefined ? {} : { phone: input.phone }),
        ...(input.bio === undefined ? {} : { bio: input.bio }),
        avatarInitials: input.name.split(/\s+/).filter(Boolean).slice(0, 2)
          .map((part) => part[0]!.toUpperCase()).join("")
      }
    });
    await transaction.activityLog.create({ data: { userId, action: "Memperbarui profil" } });
    return updated;
  });
  const emailVerified = await isEmailVerified(user.id, user.email);
  response.json({ data: userDto(user, { emailVerified }) });
});

domainRouter.get("/activities", requireAuth, async (request, response) => {
  const query = parseInput(paginationSchema, request.query);
  const userId = authenticatedUser(request).id;
  const where = { userId };
  const [activities, total] = await prisma.$transaction([
    prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    }),
    prisma.activityLog.count({ where })
  ]);
  response.json({ data: activities, pagination: paginationDto(query.page, query.pageSize, total) });
});
