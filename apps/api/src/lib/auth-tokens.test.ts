import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmailVerificationToken,
  createPasswordResetToken,
  passwordFingerprint,
  verifyEmailVerificationToken,
  verifyPasswordResetToken
} from "./auth-tokens.js";

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  process.env.SESSION_SECRET = "test-session-secret-with-more-than-32-characters";
}

test("[TOK-01] email verification token validates payload and email case-normalization", () => {
  const token = createEmailVerificationToken({
    id: "user-123",
    email: "Student.One@Student.Pradita.ac.id"
  });
  const payload = verifyEmailVerificationToken(token);
  assert.ok(payload);
  assert.equal(payload.purpose, "email_verify");
  assert.equal(payload.userId, "user-123");
  assert.equal(payload.email, "student.one@student.pradita.ac.id");
  assert.ok(payload.jti.length >= 16);
  assert.ok(payload.exp > Date.now());
});

test("[TOK-02] email verification token rejects tampered, malformed, and cross-purpose tokens", () => {
  const token = createEmailVerificationToken({
    id: "user-123",
    email: "student@student.pradita.ac.id"
  });
  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(verifyEmailVerificationToken(tampered), null);
  assert.equal(verifyEmailVerificationToken("invalid.token.with.extra"), null);
  assert.equal(verifyEmailVerificationToken("not-a-token"), null);

  const resetToken = createPasswordResetToken({
    id: "user-123",
    passwordHash: "$2a$12$examplehashvalue"
  });
  assert.equal(verifyEmailVerificationToken(resetToken), null);
});

test("[TOK-03] password reset token validates and tracks password fingerprint", () => {
  const hashBefore = "$2a$12$originalpasswordhash";
  const hashAfter = "$2a$12$changedpasswordhash";
  const token = createPasswordResetToken({
    id: "user-456",
    passwordHash: hashBefore
  });

  const payload = verifyPasswordResetToken(token);
  assert.ok(payload);
  assert.equal(payload.purpose, "password_reset");
  assert.equal(payload.userId, "user-456");
  assert.equal(payload.pwdFp, passwordFingerprint(hashBefore));
  assert.notEqual(payload.pwdFp, passwordFingerprint(hashAfter));
});

test("[TOK-04] password reset token rejects tampered and email-verify tokens", () => {
  const token = createPasswordResetToken({
    id: "user-456",
    passwordHash: "$2a$12$originalpasswordhash"
  });
  const tampered = `${token.slice(0, -4)}zzzz`;
  assert.equal(verifyPasswordResetToken(tampered), null);

  const emailToken = createEmailVerificationToken({
    id: "user-456",
    email: "user@pradita.ac.id"
  });
  assert.equal(verifyPasswordResetToken(emailToken), null);
});

test("[TOK-05] expired tokens are rejected", () => {
  const realNow = Date.now;
  try {
    Date.now = () => 1_700_000_000_000;
    const emailToken = createEmailVerificationToken({
      id: "user-789",
      email: "user@pradita.ac.id"
    });
    const resetToken = createPasswordResetToken({
      id: "user-789",
      passwordHash: "$2a$12$hash"
    });

    // Advance 31 minutes: reset token (30m) expires while email token (24h) stays valid
    Date.now = () => 1_700_000_000_000 + 31 * 60 * 1000;
    assert.equal(verifyPasswordResetToken(resetToken), null);
    assert.ok(verifyEmailVerificationToken(emailToken));

    // Advance past 24 hours: email token expires too
    Date.now = () => 1_700_000_000_000 + 25 * 60 * 60 * 1000;
    assert.equal(verifyEmailVerificationToken(emailToken), null);
  } finally {
    Date.now = realNow;
  }
});
