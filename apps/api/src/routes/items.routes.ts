import { fileTypeFromBuffer } from "file-type";
import { Request, Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/errors.js";
import { itemDto, paginationDto } from "../lib/dto.js";
import { sanitizeImageBuffer } from "../lib/image-sanitizer.js";
import {
  itemCreateSchema,
  itemQuerySchema,
  itemReturnSchema,
  parseIncidentDate,
} from "../lib/schemas.js";
import { parseInput } from "../lib/validation.js";
import {
  authenticatedUser,
  optionalAuth,
  requireAuth,
} from "../middleware/auth.js";
import {
  activeReportWhere,
  archiveExpiredReports,
  countItemRenewals,
  hasReachedRenewalLimit,
  ItemRenewedAction,
  reportExpirationDate,
} from "../services/item-archiving.js";
import { deleteItemImage, uploadItemImage } from "../lib/storage.js";
export const itemsRouter = Router();

const MaxActiveReportsPerUser = 15;
const reportWriteLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    error: {
      code: "RATE_LIMITED",
      message: "Terlalu banyak pembuatan atau pembaruan laporan dalam 1 jam. Coba lagi nanti.",
      fields: {},
    },
  },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const imageMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const reporterSelect = { id: true, name: true, avatarInitials: true } as const;
const operatingHoursMessage =
  "Waktu penyerahan/pertemuan harus antara 09:00 dan 19:00 WIB. Pilih waktu pada rentang tersebut atau jadwalkan penyerahan pada hari operasional kampus.";

function itemIdFrom(request: Request): string {
  const itemId = request.params.id;
  if (typeof itemId !== "string" || itemId.length > 100) {
    throw new ApiError(400, "INVALID_ITEM_ID", "ID laporan tidak valid.");
  }
  return itemId;
}

async function saveImage(
  file: Express.Multer.File | undefined,
): Promise<string | undefined> {
  if (!file) return undefined;

  const detected = await fileTypeFromBuffer(file.buffer);

  if (!detected || !imageMimeTypes.has(detected.mime)) {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "Unggah gambar JPEG, PNG, atau WebP yang valid.",
    );
  }

  const sanitized = sanitizeImageBuffer(file.buffer, detected.mime);
  if (!sanitized) {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "File gambar rusak, berdimensi tidak wajar, atau mengandung struktur tidak valid.",
    );
  }

  try {
    return await uploadItemImage(sanitized, detected.mime, detected.ext);
  } catch (error) {
    console.error("Image upload failed:", error);
    throw new ApiError(
      500,
      "IMAGE_UPLOAD_FAILED",
      "Gagal mengunggah gambar. Silakan coba lagi.",
    );
  }
}

async function removeImage(imagePath: string | null): Promise<void> {
  if (!imagePath || imagePath.startsWith("uploads/")) return;

  await deleteItemImage(imagePath);
}
function incidentDate(input: string | null | undefined): Date | null {
  return input ? parseIncidentDate(input) : null;
}

itemsRouter.get("/", async (request, response) => {
  await archiveExpiredReports();
  const query = parseInput(itemQuerySchema, request.query);
  const now = new Date();
  const lifecycleWhere =
    query.status === "returned"
      ? { status: "returned", deletedAt: null }
      : activeReportWhere(now);
  const where = {
    AND: [
      lifecycleWhere,
      {
        ...(query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: "insensitive" as const } },
                { description: { contains: query.q, mode: "insensitive" as const } },
                { location: { contains: query.q, mode: "insensitive" as const } },
                { dropOffPoint: { contains: query.q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...(query.reportType ? { reportType: query.reportType } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.location
          ? { location: { contains: query.location, mode: "insensitive" as const } }
          : {}),
        ...(query.dateFrom || query.dateTo
          ? {
              incidentDate: {
                ...(query.dateFrom
                  ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) }
                  : {}),
                ...(query.dateTo
                  ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) }
                  : {}),
              },
            }
          : {}),
      },
    ],
  };
  const skip = (query.page - 1) * query.pageSize;
  const [items, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      include: { reporter: { select: reporterSelect } },
      orderBy: { createdAt: query.sort === "newest" ? "desc" : "asc" },
      skip,
      take: query.pageSize,
    }),
    prisma.item.count({ where }),
  ]);

  response.json({
    data: items.map((item) => itemDto(item)),
    pagination: paginationDto(query.page, query.pageSize, total),
  });
});

itemsRouter.post(
  "/",
  requireAuth,
  reportWriteLimiter,
  upload.single("image"),
  async (request, response) => {
    const input = parseInput(itemCreateSchema, request.body);
    const currentUser = authenticatedUser(request);

    if (input.reportType === "found" && !request.file) {
      throw new ApiError(
        400,
        "IMAGE_REQUIRED",
        "Foto barang temuan wajib diunggah.",
      );
    }

    if (input.reportType === "lost" && !request.file && !input.additionalInfo?.trim()) {
      throw new ApiError(
        400,
        "PROOF_REQUIRED",
        "Karena tidak ada foto barang, isi minimal satu bukti kepemilikan pribadi pada kolom ciri verifikasi.",
        { additionalInfo: ["Bukti kepemilikan wajib diisi saat melapor tanpa foto."] },
      );
    }

    if (input.reportType === "found" && input.meetUpTime) {
      if (input.meetUpTime < "09:00" || input.meetUpTime > "19:00") {
        throw new ApiError(
          400,
          "OUTSIDE_OPERATING_HOURS",
          operatingHoursMessage,
        );
      }
    }

    const activeCount = await prisma.item.count({
      where: { reporterId: currentUser.id, ...activeReportWhere() },
    });
    if (activeCount >= MaxActiveReportsPerUser) {
      throw new ApiError(
        409,
        "ACTIVE_REPORT_QUOTA_EXCEEDED",
        `Batas maksimal ${MaxActiveReportsPerUser} laporan aktif per akun telah tercapai. Selesaikan atau hapus laporan lama terlebih dahulu.`,
      );
    }

    const imagePath = await saveImage(request.file);

    try {
      const item = await prisma.$transaction(async (transaction) => {
        const createdItem = await transaction.item.create({
          data: {
            reporterId: currentUser.id,
            title: input.title,
            category: input.category ?? null,
            reportType: input.reportType,
            status: input.reportType,
            description: input.description,
            additionalInfo: input.additionalInfo || null,
            location: input.location ?? null,
            dropOffPoint:
              input.reportType === "found" ? input.dropOffPoint || null : null,
            incidentDate: incidentDate(input.incidentDate),
            incidentTime: input.incidentTime || null,
            meetUpTime:
              input.reportType === "found" ? input.meetUpTime || null : null,
            imagePath,
            expiresAt: reportExpirationDate(),
          },
          include: { reporter: { select: reporterSelect } },
        });
        const reportTypeLabel = input.reportType === "lost" ? "hilang" : "temuan";
        const placeLabel = input.reportType === "lost" ? input.location : input.dropOffPoint;
        await transaction.activityLog.create({
          data: {
            userId: currentUser.id,
            itemId: createdItem.id,
            action: `Melaporkan barang ${reportTypeLabel}${placeLabel ? ` di ${placeLabel}` : ""}`,
          },
        });
        return createdItem;
      });

      response
        .status(201)
        .json({ data: itemDto(item, { isMine: true, includePrivate: true, renewalCount: 0 }) });
    } catch (error) {
      try {
        await removeImage(imagePath ?? null);
      } catch (cleanupError) {
        console.error("Failed to clean up uploaded image:", cleanupError);
      }

      throw error;
    }
  },
);

itemsRouter.get("/:id", optionalAuth, async (request, response) => {
  await archiveExpiredReports();
  const item = await prisma.item.findFirst({
    where: { id: itemIdFrom(request), deletedAt: null },
    include: { reporter: { select: reporterSelect } },
  });
  if (!item)
    throw new ApiError(
      404,
      "ITEM_NOT_FOUND",
      "Laporan barang tidak ditemukan.",
    );

  const isMine = request.authUser?.id === item.reporterId;
  if (item.archivedAt && !isMine)
    throw new ApiError(
      404,
      "ITEM_NOT_FOUND",
      "Laporan barang tidak ditemukan.",
    );
  const renewalCount = isMine ? await countItemRenewals(item.id) : undefined;
  response.json({
    data: itemDto(item, {
      isMine,
      includePrivate: isMine,
      ...(renewalCount === undefined ? {} : { renewalCount }),
    }),
  });
});

itemsRouter.put(
  "/:id",
  requireAuth,
  reportWriteLimiter,
  upload.single("image"),
  async (request, response) => {
    const input = parseInput(itemCreateSchema, request.body);
    const currentUser = authenticatedUser(request);
    const existingItem = await prisma.item.findFirst({
      where: {
        id: itemIdFrom(request),
        reporterId: currentUser.id,
        deletedAt: null,
      },
    });
    if (!existingItem)
      throw new ApiError(
        404,
        "ITEM_NOT_FOUND",
        "Laporan barang tidak ditemukan.",
      );
    if (existingItem.status === "returned") {
      throw new ApiError(
        409,
        "ITEM_ALREADY_RETURNED",
        "Laporan yang selesai tidak dapat diubah.",
      );
    }

    if (input.reportType !== existingItem.reportType) {
      throw new ApiError(
        409,
        "REPORT_TYPE_LOCKED",
        "Jenis laporan (hilang/temuan) tidak dapat diubah setelah diterbitkan. Hapus laporan lama atau buat laporan baru untuk mengganti konteks laporan.",
      );
    }

    if (
      input.reportType === "found" &&
      !request.file &&
      !existingItem.imagePath
    ) {
      throw new ApiError(
        400,
        "IMAGE_REQUIRED",
        "Foto barang temuan wajib diunggah.",
      );
    }

    if (
      input.reportType === "lost" &&
      !request.file &&
      !existingItem.imagePath &&
      !input.additionalInfo?.trim()
    ) {
      throw new ApiError(
        400,
        "PROOF_REQUIRED",
        "Karena tidak ada foto barang, isi minimal satu bukti kepemilikan pribadi pada kolom ciri verifikasi.",
        { additionalInfo: ["Bukti kepemilikan wajib diisi saat melapor tanpa foto."] },
      );
    }

    if (input.reportType === "found" && input.meetUpTime) {
      if (input.meetUpTime < "09:00" || input.meetUpTime > "19:00") {
        throw new ApiError(
          400,
          "OUTSIDE_OPERATING_HOURS",
          operatingHoursMessage,
        );
      }
    }

    const replacementImage = await saveImage(request.file);

    let item;

    try {
      item = await prisma.$transaction(async (transaction) => {
        const updatedItem = await transaction.item.update({
          where: { id: existingItem.id },
          data: {
            title: input.title,
            category: input.category ?? null,
            reportType: existingItem.reportType,
            status: existingItem.status,
            description: input.description,
            additionalInfo: input.additionalInfo || null,
            location: input.location ?? null,
            dropOffPoint:
              input.reportType === "found" ? input.dropOffPoint || null : null,
            incidentDate: incidentDate(input.incidentDate),
            incidentTime: input.incidentTime || null,
            meetUpTime:
              input.reportType === "found" ? input.meetUpTime || null : null,
            ...(replacementImage ? { imagePath: replacementImage } : {}),
          },
          include: { reporter: { select: reporterSelect } },
        });

        await transaction.activityLog.create({
          data: {
            userId: currentUser.id,
            itemId: updatedItem.id,
            action: "Memperbarui laporan barang",
          },
        });

        return updatedItem;
      });
    } catch (error) {
      if (replacementImage) {
        try {
          await removeImage(replacementImage);
        } catch (cleanupError) {
          console.error("Failed to clean up replacement image:", cleanupError);
        }
      }

      throw error;
    }

    // Hapus gambar lama setelah database berhasil diperbarui.
    if (replacementImage) {
      try {
        await removeImage(existingItem.imagePath);
      } catch (cleanupError) {
        console.error("Failed to delete previous image:", cleanupError);
      }
    }

    const renewalCount = await countItemRenewals(item.id);
    response.json({
      data: itemDto(item, { isMine: true, includePrivate: true, renewalCount }),
    });
  },
);

itemsRouter.post("/:id/renew", requireAuth, async (request, response) => {
  const currentUser = authenticatedUser(request);
  const itemId = itemIdFrom(request);
  const now = new Date();
  const { item, renewalCount } = await prisma.$transaction(async (transaction) => {
    await transaction.$executeRaw`
      SELECT "id"
      FROM "Item"
      WHERE "id" = ${itemId}
        AND "reporterId" = ${currentUser.id}
        AND "deletedAt" IS NULL
      FOR UPDATE
    `;

    const existing = await transaction.item.findFirst({
      where: { id: itemId, reporterId: currentUser.id, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new ApiError(
        404,
        "ITEM_NOT_FOUND",
        "Laporan barang tidak ditemukan.",
      );
    }
    if (!["lost", "found"].includes(existing.status)) {
      throw new ApiError(
        409,
        "ITEM_NOT_RENEWABLE",
        "Laporan yang sudah dikembalikan tidak dapat diperpanjang.",
      );
    }

    const previousRenewals = await countItemRenewals(itemId, transaction);
    if (hasReachedRenewalLimit(previousRenewals)) {
      throw new ApiError(
        409,
        "ITEM_RENEWAL_LIMIT_REACHED",
        "Laporan ini sudah diperpanjang 1 kali. Setiap laporan maksimal dapat diperpanjang 1 kali agar daftar laporan tetap tertata.",
      );
    }

    const updated = await transaction.item.update({
      where: { id: itemId },
      data: { archivedAt: null, expiresAt: reportExpirationDate(now) },
      include: { reporter: { select: reporterSelect } },
    });
    await transaction.activityLog.create({
      data: {
        userId: currentUser.id,
        itemId,
        action: ItemRenewedAction,
      },
    });
    return { item: updated, renewalCount: previousRenewals + 1 };
  });
  response.json({
    data: itemDto(item, { isMine: true, includePrivate: true, renewalCount }),
  });
});

itemsRouter.delete("/:id", requireAuth, async (request, response) => {
  const currentUser = authenticatedUser(request);
  const item = await prisma.item.findFirst({
    where: {
      id: itemIdFrom(request),
      reporterId: currentUser.id,
      deletedAt: null,
    },
  });
  if (!item)
    throw new ApiError(
      404,
      "ITEM_NOT_FOUND",
      "Laporan barang tidak ditemukan.",
    );

  await prisma.$transaction([
    prisma.item.update({
      where: { id: item.id },
      data: { deletedAt: new Date() },
    }),
    prisma.activityLog.create({
      data: {
        userId: currentUser.id,
        itemId: item.id,
        action: "Menghapus laporan barang",
      },
    }),
  ]);
  response.status(204).end();
});

itemsRouter.post("/:id/return", requireAuth, async (request, response) => {
  const currentUser = authenticatedUser(request);
  const itemId = itemIdFrom(request);
  const input = parseInput(itemReturnSchema, request.body ?? {});
  const returnedAt = new Date();
  const updatedItem = await prisma.$transaction(async (transaction) => {
    let matchedInquiry:
      | { id: string; senderId: string; sender: { id: string; name: string } }
      | null = null;
    if (input.inquiryId) {
      matchedInquiry = await transaction.inquiry.findFirst({
        where: {
          id: input.inquiryId,
          itemId,
          recipientId: currentUser.id,
        },
        select: {
          id: true,
          senderId: true,
          sender: { select: { id: true, name: true } },
        },
      });
      if (!matchedInquiry) {
        throw new ApiError(
          404,
          "INQUIRY_NOT_FOUND",
          "Pesan klaim yang dipilih tidak ditemukan.",
        );
      }
    }

    const result = await transaction.item.updateMany({
      where: {
        id: itemId,
        reporterId: currentUser.id,
        status: { in: ["lost", "found"] },
        deletedAt: null,
      },
      data: { status: "returned", returnedAt, archivedAt: null },
    });
    if (result.count === 0) {
      const existing = await transaction.item.findFirst({
        where: { id: itemId, reporterId: currentUser.id, deletedAt: null },
        select: { id: true },
      });
      if (!existing)
        throw new ApiError(
          404,
          "ITEM_NOT_FOUND",
          "Laporan barang tidak ditemukan.",
        );
      throw new ApiError(
        409,
        "ITEM_ALREADY_RETURNED",
        "Barang sudah ditandai selesai.",
      );
    }

    if (matchedInquiry) {
      await transaction.inquiry.update({
        where: { id: matchedInquiry.id },
        data: { status: "resolved" },
      });
    }

    const item = await transaction.item.findUniqueOrThrow({
      where: { id: itemId },
      include: { reporter: { select: reporterSelect } },
    });
    await transaction.activityLog.create({
      data: {
        userId: currentUser.id,
        itemId,
        action: matchedInquiry
          ? `Menandai barang telah dikembalikan (${matchedInquiry.sender.name})`
          : "Menandai barang telah dikembalikan",
        ...(matchedInquiry
          ? {
              metadata: {
                inquiryId: matchedInquiry.id,
                recipientUserId: matchedInquiry.senderId,
                recipientName: matchedInquiry.sender.name,
              },
            }
          : {}),
      },
    });
    return item;
  });
  const renewalCount = await countItemRenewals(updatedItem.id);
  response.json({
    data: itemDto(updatedItem, { isMine: true, includePrivate: true, renewalCount }),
  });
});
