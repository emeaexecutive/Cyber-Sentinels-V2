import { readFile } from "node:fs/promises";
import { scopedApplicationBinding } from "../qualification/scoped-application-client.ts";
import { platformReceiptKey } from "./authority-signature.ts";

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
) {
  const keyPath = env.AUTHORITY_RECEIPT_PRIVATE_KEY_FILE?.trim();
  const keyId = env.AUTHORITY_RECEIPT_KEY_ID?.trim();
  const operatorPem = env.AUTHORITY_RECEIPT_PRIVATE_KEY_PEM;
  const qualificationPem = env.QUALIFICATION_AUTHORITY_RECEIPT_PRIVATE_KEY_PEM;
  if ([Boolean(keyPath), operatorPem !== undefined, qualificationPem !== undefined].filter(Boolean).length > 1) throw new Error("Platform receipt signing configuration is ambiguous.");
  if (operatorPem !== undefined) return environmentKey(operatorPem, keyId);
  if (qualificationPem !== undefined) {
    const binding = scopedApplicationBinding(env);
    if (!binding || binding.tenant !== tenantId || keyPath || !keyId
      || !qualificationPem.trim() || Buffer.byteLength(qualificationPem, "utf8") > 8192) {
      throw new Error("Qualification receipt signing configuration is invalid.");
    }
    return environmentKey(qualificationPem, keyId);
  }
  if (!keyPath && !keyId) return null;
  if (!keyPath || !keyId) throw new Error("Platform receipt signing configuration is incomplete.");
  return { keyId, privateKey: platformReceiptKey(await readSecretFile(keyPath, "utf8")).privateKey };
}
