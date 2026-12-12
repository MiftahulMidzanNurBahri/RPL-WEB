import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const EmailVerifyTtlMs = 24 * 60 * 60 * 1000;
const PasswordResetTtlMs = 30 * 60 * 1000;

interface EmailVerifyPayload {
  purpose: "email_verify";
  userId: string;
  email: string;
  jti: string;
  exp: number;
}

interface PasswordResetPayload {
  purpose: "password_reset";
  userId: string;
  pwdFp: string;
  jti: string;
  exp: number;
}

type TokenPayload = EmailVerifyPayload | PasswordResetPayload;

function signingKey(domain: string): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return createHash("sha256").update(`${domain}:${secret}`).digest();
}

function signPayload(payload: TokenPayload, domain: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", signingKey(domain)).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function verifySignedToken<T extends TokenPayload>(
  token: string,
  domain: string,
  expectedPurpose: T["purpose"]
): T | null {
  const separator = token.indexOf(".");
  if (separator < 1 || token.indexOf(".", separator + 1) !== -1) return null;

  const encoded = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expectedSig = createHmac("sha256", signingKey(domain)).update(encoded).digest("base64url");

  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<T>;
    if (
      !parsed ||
      parsed.purpose !== expectedPurpose ||
      typeof parsed.userId !== "string" ||
      typeof parsed.jti !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function passwordFingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

export function createEmailVerificationToken(user: { id: string; email: string }): string {
  return signPayload(
    {
      purpose: "email_verify",
      userId: user.id,
      email: user.email.toLowerCase(),
      jti: randomBytes(12).toString("hex"),
      exp: Date.now() + EmailVerifyTtlMs
    },
    "laf-email-verify"
  );
}

export function verifyEmailVerificationToken(token: string): EmailVerifyPayload | null {
  const payload = verifySignedToken<EmailVerifyPayload>(token, "laf-email-verify", "email_verify");
  if (!payload || typeof payload.email !== "string") return null;
  return payload;
}

export function createPasswordResetToken(user: { id: string; passwordHash: string }): string {
  return signPayload(
    {
      purpose: "password_reset",
      userId: user.id,
      pwdFp: passwordFingerprint(user.passwordHash),
      jti: randomBytes(12).toString("hex"),
      exp: Date.now() + PasswordResetTtlMs
    },
    "laf-password-reset"
  );
}

export function verifyPasswordResetToken(token: string): PasswordResetPayload | null {
  const payload = verifySignedToken<PasswordResetPayload>(token, "laf-password-reset", "password_reset");
  if (!payload || typeof payload.pwdFp !== "string") return null;
  return payload;
}
