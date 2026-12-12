import { prisma } from "./prisma.js";

export const EmailVerifiedAction = "Memverifikasi email institusi";
export const PasswordResetAction = "Mengatur ulang kata sandi melalui email";

export async function isEmailVerified(userId: string, email: string): Promise<boolean> {
  const normalizedEmail = email.toLowerCase();
  const logs = await prisma.activityLog.findMany({
    where: { userId, action: EmailVerifiedAction },
    select: { metadata: true }
  });

  return logs.some((entry) => {
    if (!entry.metadata || typeof entry.metadata !== "object" || Array.isArray(entry.metadata)) {
      return false;
    }
    const meta = entry.metadata as Record<string, unknown>;
    return meta.type === "email_verified" && meta.email === normalizedEmail;
  });
}

export async function isPasswordResetTokenUsed(userId: string, jti: string): Promise<boolean> {
  const logs = await prisma.activityLog.findMany({
    where: { userId, action: PasswordResetAction },
    select: { metadata: true }
  });

  return logs.some((entry) => {
    if (!entry.metadata || typeof entry.metadata !== "object" || Array.isArray(entry.metadata)) {
      return false;
    }
    const meta = entry.metadata as Record<string, unknown>;
    return meta.type === "password_reset_used" && meta.jti === jti;
  });
}
