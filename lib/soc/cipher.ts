import { evaluateAuthorityGraph, type AuthorityGraphRequest } from "../core/authority-graph.ts";
import { verifyAgentMessage, type AgentMessage } from "../swarm/agent-message.ts";
import { hashCanonical } from "../../src/lib/trust-core/hash.ts";

export type CipherInventoryItem = {
  id: string; tenantId: string; component: string; algorithm: string; sourceRef: string;
  keyOwner: string; lifecycle: "QUALIFIED_LOCAL" | "UNQUALIFIED" | "PROVIDER_CONTROLLED";
};
export type CipherAdvisory = { id: string; sourceUrl: string; affectedAlgorithms: string[]; classification: "THEORETICAL" | "PRACTICAL" | "PROVIDER_PLAN" | "GUIDANCE" };
export const cipherPayload = (inventory: CipherInventoryItem[], advisories: CipherAdvisory[]) => ({ action: "CRYPTOGRAPHIC_INVENTORY_READ", inventoryDigest: hashCanonical({ inventory }), advisoryDigest: hashCanonical({ advisories }) });
/** Read-only SI/SOC role. No network, model, key-management, installation or mutation ports. */
export function reviewCryptographicInventory(input: {
  tenantId: string; authority: AuthorityGraphRequest; claims: AgentMessage; signature: string;
  enrolledPublicKey: string; inventory: CipherInventoryItem[]; advisories: CipherAdvisory[]; now: number;
}) {
  if (input.inventory.length > 512 || input.advisories.length > 128) throw new Error("CIPHER_INPUT_LIMIT");
  const payload = cipherPayload(input.inventory, input.advisories), graph = input.authority;
  if (graph.tenantId !== input.tenantId || input.claims.tenantId !== input.tenantId || graph.subjectId !== input.claims.senderId
    || input.claims.recipientId !== "CIPHER" || input.claims.audience !== "cyber-sentinels:cryptographic-review"
    || graph.action !== payload.action || graph.resource !== "cryptographic-inventory" || graph.purpose !== "CRYPTOGRAPHIC_REVIEW"
    || graph.evaluatedAt !== new Date(input.now).toISOString()
    || !verifyAgentMessage(input.claims, input.signature, payload, input.enrolledPublicKey, input.now)
    || !evaluateAuthorityGraph(graph).valid || input.inventory.some(item => item.tenantId !== input.tenantId)) throw new Error("CIPHER_AUTHORITY_DENIED");
  const allowedSources = new Set(["www.nist.gov", "csrc.nist.gov", "www.nsa.gov", "www.cisa.gov", "www.ncsc.gov.uk", "blog.cloudflare.com", "nodejs.org", "www.openssl.org", "www.anthropic.com"]);
  for (const advisory of input.advisories) {
    let url: URL; try { url = new URL(advisory.sourceUrl); } catch { throw new Error("CIPHER_ADVISORY_SOURCE_INVALID"); }
    if (url.protocol !== "https:" || url.username || url.password || !allowedSources.has(url.hostname)
      || !["THEORETICAL", "PRACTICAL", "PROVIDER_PLAN", "GUIDANCE"].includes(advisory.classification)) throw new Error("CIPHER_ADVISORY_SOURCE_INVALID");
  }
  const findings = input.inventory.map(item => ({ inventoryId: item.id, sourceRef: item.sourceRef,
    reviewRequired: item.lifecycle !== "QUALIFIED_LOCAL", lifecycle: item.lifecycle,
    advisoryRefs: input.advisories.filter(a => a.affectedAlgorithms.includes(item.algorithm)).map(a => a.id),
    proposedAction: "OWNER_REVIEW", executionAuthority: "NONE" }));
  const result = { version: "cipher-review-v1", tenantId: input.tenantId, principal: input.claims.senderId,
    authorityReference: evaluateAuthorityGraph(graph).authorityReference, requestDigest: hashCanonical(payload),
    readOnly: true, executable: false, autonomousChangesAllowed: false, findings,
    boundary: "Cited discovery and review only. No rotation, revocation, algorithm change, dependency install, provider or historical-evidence mutation." };
  return { ...result, reportDigest: hashCanonical(result) };
}
