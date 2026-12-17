import { readFile } from "node:fs/promises";
import { scopedApplicationBinding } from "../qualification/scoped-application-client.ts";
import { platformReceiptKey } from "./authority-signature.ts";
import { assertFreshReceiptKey, validateReceiptKeyPolicy } from "./key-lifecycle.ts";

function environmentKey(pem: string, keyId: string | undefined) {
  if (!keyId || !pem.trim() || Buffer.byteLength(pem, "utf8") > 8192) throw new Error("Platform receipt signing configuration is invalid.");
  try { return { keyId, privateKey: platformReceiptKey(pem).privateKey }; }
  catch { throw new Error("Platform receipt signing key is invalid."); }
}

/** Operator-controlled server env and mounted secret are alternative custody
 * inputs for the same signer. Qualification-specific custody remains scoped. */
export async function authorityReceiptSigningKey(
  tenantId: string,
  env: Record<string, string | undefined> = process.env,
  readSecretFile: (path: string, encoding: "utf8") => Promise<string> = readFile,
  now: () => string = () => new Date().toISOString(),
) {
  const lifecycle = env.AUTHORITY_RECEIPT_KEY_POLICY_JSON;
  const checked = (key: { keyId: string; privateKey: ReturnType<typeof platformReceiptKey>["privateKey"] }) => {
    if (lifecycle === undefined) return key;
    try {
      if (lifecycle.length > 4096) throw new Error();
      const keyPolicy = validateReceiptKeyPolicy(JSON.parse(lifecycle));
      assertFreshReceiptKey(keyPolicy, key.privateKey, tenantId, key.keyId, now());
      return { ...key, keyPolicy };
    } catch { throw new Error("Platform receipt signing lifecycle is invalid or inactive."); }
  };
  const keyPath = env.AUTHORITY_RECEIPT_PRIVATE_KEY_FILE?.trim();
  const keyId = env.AUTHORITY_RECEIPT_KEY_ID?.trim();
  const operatorPem = env.AUTHORITY_RECEIPT_PRIVATE_KEY_PEM;
  const qualificationPem = env.QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM;
  if ([Boolean(keyPath), operatorPem !== undefined, qualificationPem !== undefined].filter(Boolean).length > 1) throw new Error("Platform receipt signing configuration is ambiguous.");
  if (operatorPem !== undefined) return checked(environmentKey(operatorPem, keyId));
  if (qualificationPem !== undefined) {
    const binding = scopedApplicationBinding(env);
    if (!binding || binding.tenant !== tenantId || keyPath || !keyId
      || !qualificationPem.trim() || Buffer.byteLength(qualificationPem, "utf8") > 8192) {
      throw new Error("Qualification receipt signing configuration is invalid.");
    }
    return checked(environmentKey(qualificationPem, keyId));
  }
  if (!keyPath && !keyId) {
    if (lifecycle !== undefined) throw new Error("Platform receipt signing lifecycle requires a signing key.");
    return null;
  }
  if (!keyPath || !keyId) throw new Error("Platform receipt signing configuration is incomplete.");
  return checked({ keyId, privateKey: platformReceiptKey(await readSecretFile(keyPath, "utf8")).privateKey });
}
