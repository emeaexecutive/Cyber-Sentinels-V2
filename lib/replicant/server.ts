import "server-only";
import { createPublicKey } from "node:crypto";
import { receiptVerificationPolicy } from "../trust-receipts/key-lifecycle";
import { InvestigationError, type InvestigationContext } from "./engine";
export { investigationBody, investigateRequest, canonicalHistoryProjection } from "./service";

/** Public verification keys are operator-controlled, independent of imported evidence. */
export function investigationContext(tenantId: string, operatorId: string, canInvestigate: boolean): InvestigationContext {
  const keys = new Map<string, ReturnType<typeof createPublicKey>>();
  const value = process.env.REPLICANT_TRUSTED_RECEIPT_PUBLIC_KEYS;
  if (value) {
    if (value.length > 65536) throw new InvestigationError("INVESTIGATION_TRUST_CONFIGURATION_INVALID", 503);
    try {
      const parsed = JSON.parse(value);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object" || Object.keys(parsed).length > 32) throw new Error();
      for (const [id, pem] of Object.entries(parsed)) {
        if (!/^[A-Za-z0-9_.:/-]{1,240}$/.test(id) || typeof pem !== "string" || pem.length > 8192 || !pem.startsWith("-----BEGIN PUBLIC KEY-----") || pem.includes("PRIVATE KEY")) throw new Error();
        const key = createPublicKey(pem);
        if (key.asymmetricKeyType !== "ed25519") throw new Error();
        keys.set(id, key);
      }
    } catch { throw new InvestigationError("INVESTIGATION_TRUST_CONFIGURATION_INVALID", 503); }
  }
  const destinations = process.env.REPLICANT_DESTINATION_KEY_IDS?.split(",").map(s => s.trim()).filter(Boolean) ?? [];
  if (destinations.some(id => !keys.has(id))) throw new InvestigationError("INVESTIGATION_TRUST_CONFIGURATION_INVALID", 503);
  try {
    return { tenantId, operatorId, canInvestigate, trustedKeys: keys, trustedDestinationKeyIds: new Set(destinations),
      ...receiptVerificationPolicy(keys, process.env.REPLICANT_RECEIPT_KEY_POLICIES, process.env.REPLICANT_HISTORICAL_KEY_ANCHORS) };
  } catch { throw new InvestigationError("INVESTIGATION_TRUST_CONFIGURATION_INVALID", 503); }
}
