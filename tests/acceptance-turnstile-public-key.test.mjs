import assert from "node:assert/strict";
import test from "node:test";
import { assertAcceptanceTurnstilePublicKey, acceptanceTurnstileSiteKey } from "../config/acceptance-turnstile.mjs";

const preview = { VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_nLXKcloPF9ZUBsiGAkyVWOJe1OOk" };

test("Acceptance build accepts the directly copied public key and rejects the demonstrated I/l typo", () => {
  assert.equal(acceptanceTurnstileSiteKey.charCodeAt(12), 108);
  assert.doesNotThrow(() => assertAcceptanceTurnstilePublicKey({ ...preview, NEXT_PUBLIC_TURNSTILE_SITE_KEY: acceptanceTurnstileSiteKey }));
  for (const value of ["0x4AAAAAAGYNIC3a030g6gSc", ` ${acceptanceTurnstileSiteKey}`, `${acceptanceTurnstileSiteKey}\r\n`, "", undefined]) {
    assert.throws(() => assertAcceptanceTurnstilePublicKey({ ...preview, NEXT_PUBLIC_TURNSTILE_SITE_KEY: value }), /ACCEPTANCE_TURNSTILE_PUBLIC_KEY_MISMATCH/);
  }
});

test("Acceptance public-key contract does not apply to Production, local development or other projects", () => {
  for (const env of [{}, { ...preview, VERCEL_ENV: "production" }, { ...preview, VERCEL_PROJECT_ID: "another-project" }]) {
    assert.doesNotThrow(() => assertAcceptanceTurnstilePublicKey(env));
  }
});
