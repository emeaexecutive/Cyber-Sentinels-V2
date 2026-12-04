"use client";

import { useEffect, useState } from "react";
import { ConsentReceipt } from "./ConsentReceipt";
import { consentText, useConsentLocale, type ConsentLocale } from "@/src/lib/consent/localization";
import { ConsentHistoryLoadError, parseConsentHistoryResponse } from "@/src/lib/consent/history-client";

type ConsentHistoryState =
  | { kind: "loading" }
  | { kind: "authentication-required" }
  | { kind: "unavailable" }
  | { kind: "loaded"; receipts: Record<string, unknown>[] };

export function ConsentTimeline({ initialLocale = "en" }: { initialLocale?: ConsentLocale }) {
  const locale = useConsentLocale(undefined, initialLocale);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ConsentHistoryState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });

    void fetch("/api/consent/history", { cache: "no-store", signal: controller.signal })
      .then(parseConsentHistoryResponse)
      .then((receipts) => {
        if (!controller.signal.aborted) setState({ kind: "loaded", receipts });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          kind: error instanceof ConsentHistoryLoadError && error.kind === "authentication"
            ? "authentication-required"
            : "unavailable",
        });
      });

    return () => controller.abort();
  }, [attempt]);

  const loginHref = locale === "es"
    ? "/login?lang=es&next=%2Fes%2Fprivacy%2Fconsent-history"
    : "/login?next=%2Fprivacy%2Fconsent-history";

  return (
    <section aria-labelledby="consent-timeline-heading">
      <h2 id="consent-timeline-heading" className="text-2xl font-semibold text-white">
        {consentText(locale, "consentTimeline", "Consent Timeline™")}
      </h2>
      <p className="mt-2 text-sm text-zinc-400">
        {consentText(locale, "consentHistoryDescription", "Append-only history of your Trust Preference changes.")}
      </p>
      {state.kind === "loading" ? (
        <p role="status" aria-live="polite" className="mt-4 text-sm text-zinc-400">
          {consentText(locale, "historyLoading", "Loading consent history…")}
        </p>
      ) : null}
      {state.kind === "authentication-required" ? (
        <div role="alert" className="mt-4 text-sm text-amber-200">
          <p>{consentText(locale, "historySignInRequired", "Sign in to view consent history.")}</p>
          <a className="mt-2 inline-block underline" href={loginHref}>
            {consentText(locale, "signIn", "Sign in")}
          </a>
        </div>
      ) : null}
      {state.kind === "unavailable" ? (
        <div role="alert" className="mt-4 text-sm text-amber-200">
          <p>
            {consentText(locale, "historyUnavailable", "Consent history is temporarily unavailable.")}
          </p>
          <button
            className="mt-2 min-h-11 rounded-lg border border-amber-700 px-4 underline"
            onClick={() => setAttempt((value) => value + 1)}
            type="button"
          >
            {consentText(locale, "retryHistory", "Retry")}
          </button>
        </div>
      ) : null}
      {state.kind === "loaded" && state.receipts.length === 0 ? (
        <p className="mt-5 text-sm text-zinc-500">
          {consentText(locale, "noHistory", "No persisted consent history is available yet.")}
        </p>
      ) : null}
      {state.kind === "loaded" && state.receipts.length > 0 ? (
        <div className="mt-5 grid gap-3">
          {state.receipts.map((receipt) => (
            <ConsentReceipt key={String(receipt.receipt_id)} receipt={receipt} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
