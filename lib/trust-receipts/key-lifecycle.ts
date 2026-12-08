import { createPublicKey, type KeyObject } from "node:crypto";
import { sha256Hex } from "../../src/lib/trust-core/hash.ts";

/** Operator-controlled PUBLIC metadata. Never trust a record supplied by a receipt. */
export type ReceiptKeyPolicy = {
  version: "receipt-key-policy-v1"; tenantId: string; keyId: string; owner: string;
  algorithm: "Ed25519"; purpose: "AUTHORITY_RECEIPT" | "DESTINATION_OUTCOME";
  publicKeyFingerprint: string; validFrom: string;
  state: "ACTIVE" | "RETIRED" | "COMPROMISED";
  retiredAt: string | null; compromisedAt: string | null;
};
export type HistoricalKeyAnchor = { observedAt: string; source: string };
const timestamp = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const identifier = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_.:/-]{1,240}$/.test(v);
export function receiptKeyFingerprint(key: KeyObject): string {
  const publicKey = key.type === "private" ? createPublicKey(key) : key;
  if (publicKey.type !== "public" || publicKey.asymmetricKeyType !== "ed25519") throw new Error("RECEIPT_KEY_ALGORITHM_UNSUPPORTED");
  return sha256Hex(publicKey.export({ type: "spki", format: "der" }));
}
export function validateReceiptKeyPolicy(value: unknown): ReceiptKeyPolicy {
  const p = value as ReceiptKeyPolicy;
  const fields = ["version", "tenantId", "keyId", "owner", "algorithm", "purpose", "publicKeyFingerprint", "validFrom", "state", "retiredAt", "compromisedAt"];
  if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).some(k => !fields.includes(k)) || fields.some(k => !(k in p))
    || p.version !== "receipt-key-policy-v1" || ![p.tenantId, p.keyId, p.owner].every(identifier) || p.algorithm !== "Ed25519"
    || !["AUTHORITY_RECEIPT", "DESTINATION_OUTCOME"].includes(p.purpose) || !/^[a-f0-9]{64}$/.test(p.publicKeyFingerprint)
    || !timestamp(p.validFrom) || !["ACTIVE", "RETIRED", "COMPROMISED"].includes(p.state)
    || (p.retiredAt !== null && (!timestamp(p.retiredAt) || p.retiredAt < p.validFrom))
    || (p.compromisedAt !== null && (!timestamp(p.compromisedAt) || p.compromisedAt < p.validFrom))
    || (p.state === "ACTIVE" && (p.retiredAt !== null || p.compromisedAt !== null))
    || (p.state === "RETIRED" && (p.retiredAt === null || p.compromisedAt !== null))) throw new Error("RECEIPT_KEY_POLICY_INVALID");
  return structuredClone(p);
}
export function keyLifecycleVerdict(input: {
  policy: ReceiptKeyPolicy; key: KeyObject; tenantId: string; keyId: string;
  purpose: ReceiptKeyPolicy["purpose"]; eventAt: string; mode: "FRESH" | "HISTORICAL";
  anchor?: HistoricalKeyAnchor;
}): { trusted: boolean; reason: string } {
  try {
    const p = validateReceiptKeyPolicy(input.policy);
    if (p.tenantId !== input.tenantId || p.keyId !== input.keyId || p.purpose !== input.purpose
      || receiptKeyFingerprint(input.key) !== p.publicKeyFingerprint) return { trusted: false, reason: "KEY_METADATA_BINDING_INVALID" };
    if (!timestamp(input.eventAt) || input.eventAt < p.validFrom) return { trusted: false, reason: "KEY_NOT_VALID_AT_EVENT" };
    if (input.mode === "FRESH") return p.state === "ACTIVE"
      ? { trusted: true, reason: "ACTIVE_KEY" } : { trusted: false, reason: "KEY_NOT_ACTIVE_FOR_FRESH_ACTION" };
    if (p.state === "ACTIVE") return { trusted: true, reason: "ACTIVE_KEY" };
    // A receipt's own claimed timestamp cannot establish that it predates compromise or retirement.
    const boundary = p.state === "COMPROMISED" ? p.compromisedAt : p.retiredAt;
    const anchor = input.anchor;
    if (!boundary || !anchor || !timestamp(anchor.observedAt) || !identifier(anchor.source)
      || input.eventAt > anchor.observedAt || anchor.observedAt >= boundary || input.eventAt >= boundary
      || (p.retiredAt !== null && (input.eventAt >= p.retiredAt || anchor.observedAt >= p.retiredAt))) return { trusted: false, reason: "HISTORICAL_KEY_PROVENANCE_UNESTABLISHED" };
    return { trusted: true, reason: p.state === "COMPROMISED" ? "ANCHORED_BEFORE_KNOWN_COMPROMISE" : "ANCHORED_BEFORE_RETIREMENT" };
  } catch { return { trusted: false, reason: "KEY_METADATA_BINDING_INVALID" }; }
}
export function assertFreshReceiptKey(policy: ReceiptKeyPolicy, key: KeyObject, tenantId: string, keyId: string, at: string): void {
  const result = keyLifecycleVerdict({ policy, key, tenantId, keyId, eventAt: at, purpose: "AUTHORITY_RECEIPT", mode: "FRESH" });
  if (!result.trusted) throw new Error(result.reason);
}

/** Strict public-only operator configuration; imported evidence cannot nominate policy or anchors. */
export function receiptVerificationPolicy(keys: ReadonlyMap<string, KeyObject>, rawPolicies?: string, rawAnchors?: string) {
  if (rawPolicies === undefined) {
    if (rawAnchors !== undefined) throw new Error("RECEIPT_KEY_POLICY_REQUIRED");
    return {};
  }
  if (rawPolicies.length > 65536 || (rawAnchors?.length ?? 0) > 262144) throw new Error("RECEIPT_KEY_POLICY_LIMIT");
  const object = (raw: string) => {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("RECEIPT_KEY_POLICY_INVALID");
    return parsed as Record<string, unknown>;
  };
  const keyPolicies = new Map<string, ReceiptKeyPolicy>();
  for (const [id, value] of Object.entries(object(rawPolicies))) {
    const policy = validateReceiptKeyPolicy(value), key = keys.get(id);
    if (!key || policy.keyId !== id || receiptKeyFingerprint(key) !== policy.publicKeyFingerprint) throw new Error("RECEIPT_KEY_POLICY_BINDING_INVALID");
    keyPolicies.set(id, policy);
  }
  if (keyPolicies.size !== keys.size) throw new Error("RECEIPT_KEY_POLICY_INCOMPLETE");
  const historicalKeyAnchors = new Map<string, HistoricalKeyAnchor>();
  for (const [digest, value] of Object.entries(object(rawAnchors ?? "{}"))) {
    const anchor = value as HistoricalKeyAnchor;
    if (!/^[a-f0-9]{64}$/.test(digest) || !anchor || typeof anchor !== "object" || Array.isArray(anchor)
      || Object.keys(anchor).some(k => !["observedAt", "source"].includes(k)) || !timestamp(anchor.observedAt) || !identifier(anchor.source)) throw new Error("RECEIPT_KEY_ANCHOR_INVALID");
    historicalKeyAnchors.set(digest, { ...anchor });
  }
  return { keyPolicies, historicalKeyAnchors };
}
