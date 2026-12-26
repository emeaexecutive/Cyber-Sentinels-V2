"use client";
import { useRef, useState } from "react";

type Props = { entityId: string; enterpriseId: string; credentials: Array<{ credentialId: string; state: string }> };
export function OwnerCredentialRevocationPanel({ entityId, enterpriseId, credentials }: Props) {
  const [selected, setSelected] = useState(credentials[0]?.credentialId ?? "");
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const lock = useRef(false);
  const endpoint = `/api/operational-entities/${encodeURIComponent(entityId)}/owner-revocation`;
  const headers = { "content-type": "application/json", "x-enterprise-id": enterpriseId };
  async function readState() {
    const response = await fetch(`${endpoint}?credentialId=${encodeURIComponent(selected)}`, { credentials: "same-origin", redirect: "error", cache: "no-store", headers });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error("State could not be verified. No further action was attempted.");
    return result;
  }
  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { const r = await readState(); setMessage(`Persisted state: ${r.snapshot.credential.state}. Audit signature: ${r.snapshot.audit.signatureStatus}. Canonical reevaluation requires independent evidence.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to read state."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function revoke() {
    if (lock.current || attempted || confirmation !== selected || !reason.trim() || reason.trim().length > 500) return;
    lock.current = true; setBusy(true);
    try {
      const before = await readState();
      if (before.snapshot.credential.state === "REVOKED") { setAttempted(true); setMessage("Already revoked. Revocation was not repeated; audit verification remains separate."); return; }
      setAttempted(true);
      const response = await fetch(endpoint, { method: "POST", credentials: "same-origin", redirect: "error", headers, body: JSON.stringify({ credentialId: selected, confirmation, reason: reason.trim() }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error("Outcome requires reconciliation. Use Refresh persisted state; do not retry revocation.");
      setMessage(`Persisted state: ${result.snapshot.credential.state}. Reevaluation: ${result.canonicalReevaluation}. Audit signature: ${result.snapshot.audit.signatureStatus}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unknown outcome. Refresh persisted state; do not retry."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="mt-5 rounded-xl border border-red-200 p-4" aria-labelledby="owner-revocation-title">
    <h3 id="owner-revocation-title" className="font-semibold">Revoke a native credential</h3>
    <p className="mt-2 text-sm">Select the existing credential and confirm its full ID. Revocation is permanent. This does not rotate keys or revoke the agent’s authority.</p>
    <label className="mt-3 block text-sm">Credential<select className="mt-1 block w-full rounded border p-2" value={selected} disabled={busy || attempted} onChange={(e) => { setSelected(e.target.value); setConfirmation(""); }}>
      {credentials.map((c) => <option key={c.credentialId} value={c.credentialId}>{c.credentialId} · {c.state}</option>)}
    </select></label>
    <label className="mt-3 block text-sm">Type the full credential ID<input className="mt-1 block w-full rounded border p-2" value={confirmation} disabled={busy || attempted} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" /></label>
    <label className="mt-3 block text-sm">Reason<textarea className="mt-1 block w-full rounded border p-2" value={reason} maxLength={500} disabled={busy || attempted} onChange={(e) => setReason(e.target.value)} /></label>
    <div className="mt-3 flex flex-wrap gap-3"><button type="button" className="rounded bg-red-700 px-3 py-2 text-white disabled:opacity-40" disabled={busy || attempted || !selected || confirmation !== selected || !reason.trim()} onClick={revoke}>Revoke this credential</button>
      <button type="button" className="rounded border px-3 py-2" disabled={busy || !selected} onClick={refresh}>Refresh persisted state</button></div>
    <p role="status" className="mt-3 break-words text-sm">{message}</p>
  </section>;
}
