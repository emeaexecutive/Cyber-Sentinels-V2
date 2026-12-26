export type RevocationCredential = { credential_id: string; state: string; revoked_at: string | null };
export type RevocationSnapshot = {
  credential: RevocationCredential;
  audit: { eventIds: string[]; digestStatus: "RECORDED" | "PENDING"; signatureStatus: "VERIFIED" | "NOT_CONFIGURED" | "NOT_VERIFIED" };
};

export function assertOwnerRevocationInput(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("INVALID_REQUEST");
  const value = input as Record<string, unknown>;
  if (Object.keys(value).sort().join(",") !== "confirmation,credentialId,reason") throw new Error("INVALID_REQUEST");
  if (typeof value.credentialId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(value.credentialId)) throw new Error("INVALID_CREDENTIAL");
  if (value.confirmation !== value.credentialId) throw new Error("EXACT_CREDENTIAL_CONFIRMATION_REQUIRED");
  if (typeof value.reason !== "string" || !value.reason.trim() || value.reason.trim().length > 500) throw new Error("REVOCATION_REASON_REQUIRED");
  return { credentialId: value.credentialId, reason: value.reason.trim() };
}

export function assertSameOrigin(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new Error("SAME_ORIGIN_REQUIRED");
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("JSON_REQUIRED");
}

export async function readOwnerRevocationBody(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 4096) throw new Error("INPUT_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_REQUEST");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > 4096) { await reader.cancel(); throw new Error("INPUT_TOO_LARGE"); }
    chunks.push(part.value);
  }
  const all = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(all)) as unknown;
}

export async function executeOwnerRevocation(input: unknown, dependencies: {
  read: (id: string) => Promise<RevocationSnapshot>;
  revoke: (id: string, reason: string) => Promise<{ canonicalReevaluation: string }>;
}) {
  const { credentialId, reason } = assertOwnerRevocationInput(input);
  const before = await dependencies.read(credentialId);
  if (before.credential.credential_id !== credentialId) throw new Error("CREDENTIAL_BINDING_MISMATCH");
  if (before.credential.state === "REVOKED") return { snapshot: before, action: "NOT_REPEATED", canonicalReevaluation: "RECONCILE_PERSISTED_EVIDENCE" };
  if (!["ACTIVE", "PENDING"].includes(before.credential.state)) throw new Error("CREDENTIAL_STATE_NOT_REVOCABLE");
  // Exactly one attempt. A thrown result is ambiguous; callers may GET state, never replay POST.
  const result = await dependencies.revoke(credentialId, reason);
  const snapshot = await dependencies.read(credentialId);
  if (snapshot.credential.credential_id !== credentialId || snapshot.credential.state !== "REVOKED" || !snapshot.credential.revoked_at) {
    throw new Error("PERSISTED_REVOCATION_NOT_VERIFIED");
  }
  return { snapshot, action: "REVOKED_PERSISTED", canonicalReevaluation: result.canonicalReevaluation };
}
