import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedOrigin } from "./security.js";

test("[SEC-01] isAllowedOrigin permits primary PraditaFind and legacy Vercel origins", () => {
  assert.equal(isAllowedOrigin("https://praditafind.vercel.app"), true);
  assert.equal(isAllowedOrigin("https://praditafind.vercel.app/"), true);
  assert.equal(isAllowedOrigin("https://lnfpradita.vercel.app"), true);
});

test("[SEC-02] isAllowedOrigin rejects spoofed subdomains or untrusted hosts", () => {
  assert.equal(isAllowedOrigin("https://praditafind.vercel.app.evil.com"), false);
  assert.equal(isAllowedOrigin("https://evil-praditafind.com"), false);
  assert.equal(isAllowedOrigin(undefined), false);
});
