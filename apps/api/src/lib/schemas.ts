import { z } from "zod";
import { ApiError } from "./errors.js";
import {
  DropOffPoints,
  InquiryKinds,
  InquiryStatuses,
  ItemCategories,
  ItemStatuses,
  ReportTypes
} from "../../../../packages/shared/src/index.js";

export const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());

export const profileFields = {
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(32).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional()
};

export const itemCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(ItemCategories).nullable().optional(),
  reportType: z.enum(ReportTypes),
  description: z.string().trim().min(1).max(3000),
  additionalInfo: z.string().trim().max(1000).nullable().optional(),
  location: z.string().trim().min(1).max(250).nullable().optional(),
  dropOffPoint: z.enum(DropOffPoints).nullable().optional(),
  incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  incidentTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  meetUpTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional()
}).strict().superRefine((input, context) => {
  if (input.reportType !== "lost") {
    if (input.meetUpTime && (input.meetUpTime < "09:00" || input.meetUpTime > "19:00")) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["meetUpTime"],
        message: "Waktu penyerahan/pertemuan harus antara 09:00 dan 19:00 WIB. Pilih waktu pada rentang tersebut atau jadwalkan penyerahan pada hari operasional kampus."
      });
    }
    return;
  }

  if (!input.category) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["category"], message: "Kategori wajib dipilih untuk laporan kehilangan." });
  }
  if (!input.location) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["location"], message: "Lokasi wajib diisi untuk laporan kehilangan." });
  }
  if (!input.incidentDate) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["incidentDate"], message: "Tanggal kejadian wajib diisi untuk laporan kehilangan." });
  }
});

export const itemQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  reportType: z.enum(ReportTypes).optional(),
  status: z.enum(ItemStatuses).optional(),
  category: z.enum(ItemCategories).optional(),
  location: z.string().trim().max(250).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
}).strict();

export const itemReturnSchema = z.object({
  inquiryId: z.string().trim().min(1).max(100).optional()
}).strict();

export const inquiryCreateSchema = z.object({
  kind: z.enum(InquiryKinds).default("inquiry"),
  message: z.string().trim().min(1).max(2000)
}).strict();

export const inquiryReplySchema = z.object({
  message: z.string().trim().min(1).max(2000)
}).strict();

export const inquiryUpdateSchema = z.object({
  status: z.enum(InquiryStatuses)
}).strict();

export function parseIncidentDate(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, "INVALID_DATE", "Tanggal kejadian tidak valid.", {
      incidentDate: ["Gunakan tanggal yang valid dengan format YYYY-MM-DD."]
    });
  }
  // Bandingkan batas hari terhadap zona waktu kampus WIB (UTC+7).
  const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const tomorrow = new Date(Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate() + 1));
  if (date >= tomorrow) {
    throw new ApiError(400, "INVALID_DATE", "Tanggal kejadian tidak boleh di masa depan.", {
      incidentDate: ["Pilih tanggal hari ini atau tanggal sebelumnya."]
    });
  }
  return date;
}

export const registrationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  studentNumber: z.string().trim().min(1).max(40).optional(),
  phone: z.string().trim().max(32).optional()
}).strict().refine((input) => input.password === input.confirmPassword, {
  message: "Kata sandi dan konfirmasi kata sandi tidak sama.",
  path: ["confirmPassword"]
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128)
}).strict();

export const emailVerificationConfirmSchema = z.object({
  token: z.string().trim().min(10).max(2048)
}).strict();

export const forgotPasswordSchema = z.object({
  email: emailSchema
}).strict();

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(2048),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128)
}).strict().refine((input) => input.newPassword === input.confirmPassword, {
  message: "Kata sandi baru dan konfirmasi kata sandi tidak sama.",
  path: ["confirmPassword"]
});

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("");
}
