import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { compare, hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/errors.js";
import { parseInput } from "../lib/validation.js";
import {
  emailVerificationConfirmSchema,
  forgotPasswordSchema,
  initials,
  loginSchema,
  registrationSchema,
  resetPasswordSchema
} from "../lib/schemas.js";
import { clearSessionCookies, createSession } from "../lib/sessions.js";
import {
  createEmailVerificationToken,
  createPasswordResetToken,
  passwordFingerprint,
  verifyEmailVerificationToken,
  verifyPasswordResetToken
} from "../lib/auth-tokens.js";
import { deliverAuthEmail, isMailProviderConfigured, resolveWebAppOrigin } from "../lib/mailer.js";
import {
  EmailVerifiedAction,
  PasswordResetAction,
  isEmailVerified,
  isPasswordResetTokenUsed
} from "../lib/verification-status.js";
import { authenticatedUser, requireAuth } from "../middleware/auth.js";
import { userDto } from "../lib/dto.js";

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: {
    error: { code: "RATE_LIMITED", message: "Terlalu banyak percobaan. Coba kembali beberapa menit lagi.", fields: {} }
  }
});

async function sendVerificationForUser(
  user: { id: string; name: string; email: string },
  originHeader?: string
) {
  const token = createEmailVerificationToken(user);
  const origin = resolveWebAppOrigin(originHeader);
  const verifyUrl = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  return deliverAuthEmail({
    to: user.email,
    subject: "Verifikasi Email Akun PraditaFind",
    actionUrl: verifyUrl,
    text: `Halo ${user.name}, verifikasi email institusi Anda untuk PraditaFind dengan membuka tautan berikut (berlaku 24 jam): ${verifyUrl}`,
    html: `<p>Halo <strong>${user.name}</strong>,</p><p>Klik tautan berikut untuk memverifikasi email institusi akun PraditaFind (Lost &amp; Found Universitas Pradita) Anda (berlaku 24 jam):</p><p><a href="${verifyUrl}">Verifikasi Email Sekarang</a></p>`
  });
}

authRouter.post("/register", authLimiter, async (request, response) => {
  const input = parseInput(registrationSchema, request.body);
  const role = input.email.endsWith("@student.pradita.ac.id")
    ? "student"
    : input.email.endsWith("@pradita.ac.id")
      ? "faculty_staff"
      : null;

  if (!role) {
    throw new ApiError(400, "INSTITUTION_EMAIL_REQUIRED", "Gunakan email resmi Universitas Pradita.", {
      email: ["Email harus berakhiran @student.pradita.ac.id atau @pradita.ac.id."]
    });
  }

  if (role === "faculty_staff" && input.studentNumber) {
    throw new ApiError(400, "INVALID_STUDENT_NUMBER", "Nomor mahasiswa hanya berlaku untuk akun mahasiswa.");
  }

  const passwordHash = await hash(input.password, 12);
  const user = await prisma.$transaction(async (transaction) => {
    const createdUser = await transaction.user.create({
      data: {
        name: input.name,
        email: input.email,
        studentNumber: role === "student" ? input.studentNumber : null,
        phone: input.phone,
        role,
        avatarInitials: initials(input.name),
        passwordHash
      }
    });
    await transaction.activityLog.create({
      data: { userId: createdUser.id, action: "Membuat akun PraditaFind" }
    });
    return createdUser;
  });

  let verificationDelivery: { mode: string; previewUrl?: string } | undefined;
  try {
    const result = await sendVerificationForUser(user, request.get("origin"));
    verificationDelivery = {
      mode: result.mode,
      ...(result.previewUrl ? { previewUrl: result.previewUrl } : {})
    };
  } catch (mailError) {
    console.error("Failed to send verification email during registration:", mailError);
  }

  await createSession(user, response);
  response.status(201).json({
    data: userDto(user, { emailVerified: false }),
    ...(verificationDelivery ? { verification: verificationDelivery } : {})
  });
});

authRouter.post("/login", authLimiter, async (request, response) => {
  const input = parseInput(loginSchema, request.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !(await compare(input.password, user.passwordHash))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau kata sandi tidak sesuai.");
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() }
  });
  const emailVerified = await isEmailVerified(updatedUser.id, updatedUser.email);
  await createSession(updatedUser, response);
  response.json({ data: userDto(updatedUser, { emailVerified }) });
});

authRouter.get("/me", requireAuth, async (request, response) => {
  const user = await prisma.user.findUnique({ where: { id: authenticatedUser(request).id } });
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Akun tidak ditemukan.");
  const emailVerified = await isEmailVerified(user.id, user.email);
  response.json({ data: userDto(user, { emailVerified }) });
});

authRouter.post("/verification/send", requireAuth, authLimiter, async (request, response) => {
  const currentUser = authenticatedUser(request);
  const user = await prisma.user.findUnique({ where: { id: currentUser.id } });
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Akun tidak ditemukan.");

  const alreadyVerified = await isEmailVerified(user.id, user.email);
  if (alreadyVerified) {
    response.json({ data: { emailVerified: true, sent: false, message: "Email institusi Anda sudah terverifikasi." } });
    return;
  }

  if (process.env.NODE_ENV === "production" && !isMailProviderConfigured()) {
    throw new ApiError(
      503,
      "EMAIL_SERVICE_UNCONFIGURED",
      "Layanan pengiriman email belum dikonfigurasi pada server produksi. Hubungi pengelola untuk mengisi RESEND_API_KEY."
    );
  }

  const result = await sendVerificationForUser(user, request.get("origin"));
  response.json({
    data: {
      emailVerified: false,
      sent: result.delivered,
      mode: result.mode,
      ...(result.previewUrl ? { previewUrl: result.previewUrl } : {})
    }
  });
});

authRouter.post("/verification/confirm", authLimiter, async (request, response) => {
  const input = parseInput(emailVerificationConfirmSchema, request.body);
  const payload = verifyEmailVerificationToken(input.token);
  if (!payload) {
    throw new ApiError(400, "INVALID_VERIFICATION_TOKEN", "Tautan verifikasi tidak valid atau sudah kedaluwarsa.");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || user.email.toLowerCase() !== payload.email.toLowerCase()) {
    throw new ApiError(404, "USER_NOT_FOUND", "Akun untuk verifikasi tidak ditemukan.");
  }

  const alreadyVerified = await isEmailVerified(user.id, user.email);
  if (!alreadyVerified) {
    await prisma.activityLog.create({
      data: {
        userId: user.id,
        action: EmailVerifiedAction,
        metadata: { type: "email_verified", email: user.email.toLowerCase(), jti: payload.jti }
      }
    });
  }

  response.json({ data: { emailVerified: true, email: user.email } });
});

authRouter.post("/forgot-password", authLimiter, async (request, response) => {
  const input = parseInput(forgotPasswordSchema, request.body);

  if (process.env.NODE_ENV === "production" && !isMailProviderConfigured()) {
    throw new ApiError(
      503,
      "EMAIL_SERVICE_UNCONFIGURED",
      "Layanan pengaturan ulang kata sandi melalui email belum dikonfigurasi di server produksi."
    );
  }

  const user = await prisma.user.findUnique({ where: { email: input.email } });
  let previewUrl: string | undefined;

  if (user) {
    const token = createPasswordResetToken(user);
    const origin = resolveWebAppOrigin(request.get("origin"));
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
    const result = await deliverAuthEmail({
      to: user.email,
      subject: "Atur Ulang Kata Sandi PraditaFind",
      actionUrl: resetUrl,
      text: `Halo ${user.name}, gunakan tautan berikut untuk mengatur ulang kata sandi akun PraditaFind Anda (berlaku 30 menit): ${resetUrl}`,
      html: `<p>Halo <strong>${user.name}</strong>,</p><p>Kami menerima permintaan atur ulang kata sandi akun PraditaFind (Lost &amp; Found Universitas Pradita) Anda. Tautan ini berlaku 30 menit:</p><p><a href="${resetUrl}">Atur Ulang Kata Sandi</a></p>`
    });
    if (result.previewUrl) previewUrl = result.previewUrl;
  }

  response.json({
    data: {
      sent: true,
      message: "Jika email terdaftar di sistem, tautan atur ulang kata sandi telah dikirim.",
      ...(previewUrl ? { mode: "local_preview", previewUrl } : {})
    }
  });
});

authRouter.post("/reset-password", authLimiter, async (request, response) => {
  const input = parseInput(resetPasswordSchema, request.body);
  const payload = verifyPasswordResetToken(input.token);
  if (!payload) {
    throw new ApiError(400, "INVALID_RESET_TOKEN", "Tautan atur ulang kata sandi tidak valid atau sudah kedaluwarsa.");
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || passwordFingerprint(user.passwordHash) !== payload.pwdFp) {
    throw new ApiError(400, "INVALID_RESET_TOKEN", "Tautan atur ulang kata sandi sudah tidak berlaku.");
  }

  if (await isPasswordResetTokenUsed(user.id, payload.jti)) {
    throw new ApiError(400, "INVALID_RESET_TOKEN", "Tautan atur ulang kata sandi sudah pernah digunakan.");
  }

  const passwordHash = await hash(input.newPassword, 12);
  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: user.id }, data: { passwordHash } });
    await transaction.session.deleteMany({ where: { userId: user.id } });
    await transaction.activityLog.create({
      data: {
        userId: user.id,
        action: PasswordResetAction,
        metadata: { type: "password_reset_used", jti: payload.jti }
      }
    });
  });

  clearSessionCookies(response);
  response.json({ data: { reset: true } });
});

authRouter.post("/logout", requireAuth, async (request, response) => {
  const currentUser = authenticatedUser(request);
  await prisma.session.delete({ where: { id: currentUser.sessionId } });
  clearSessionCookies(response);
  response.status(204).end();
});

authRouter.put("/password", requireAuth, async (request, response) => {
  const input = parseInput(z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(8).max(128)
  }).strict(), request.body);
  const currentUser = authenticatedUser(request);
  const user = await prisma.user.findUnique({ where: { id: currentUser.id } });
  if (!user || !(await compare(input.currentPassword, user.passwordHash))) {
    throw new ApiError(400, "CURRENT_PASSWORD_INVALID", "Kata sandi saat ini tidak sesuai.");
  }

  const passwordHash = await hash(input.newPassword, 12);
  const updatedUser = await prisma.$transaction(async (transaction) => {
    const result = await transaction.user.update({ where: { id: user.id }, data: { passwordHash } });
    await transaction.session.deleteMany({ where: { userId: user.id } });
    return result;
  });
  clearSessionCookies(response);
  await createSession(updatedUser, response);
  response.json({ data: userDto(updatedUser) });
});

