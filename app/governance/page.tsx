import { publicPageAlternates } from "@/lib/i18n/public-locales";
import { publicSocialMetadata } from "@/lib/search/metadata";
import Link from "@/components/public-website-link";
import type { Metadata } from "next";
import { ExecutiveSummary } from "@/components/executive-summary";

export const metadata: Metadata = {
  ...publicSocialMetadata("Accountable Review and Governance | Cyber Sentinels", "Connect human review, decision rationale, authority and evidence without confusing governance responsibility with permission to execute.", "/governance"),
  title: "Accountable Review and Governance | Cyber Sentinels",
  description: "Connect human review, decision rationale, authority and evidence without confusing governance responsibility with permission to execute.",
  alternates: publicPageAlternates("/governance"),
};

const reviewSteps = [
  ["Evidence chain opened", "Identity, provider, session and workflow evidence remain linked to the review."],
  ["Reviewer assigned", "A named human reviewer receives the escalation reason, current trust state and authorization context."],
  ["Transition recorded", "Reviewer action, rationale and resulting trust-state change enter the replay chronology."],
  ["Continuity preserved", "The final outcome remains connected across replay, evidence and the verification receipt."],
];

export default function GovernancePage() {
  return (
    <main className="min-h-screen bg-[#04070c] px-6 py-12 text-white md:px-8">
      <div className="mx-auto max-w-6xl">
        <ExecutiveSummary
          eyebrow="Governance"
          title="Give every sensitive decision a responsible owner and reviewable rationale."
          bullets={["Open the evidence chain before a workflow advances.", "Assign escalation and review to a named owner.", "Record the action, rationale and resulting trust change.", "Preserve proof through Replay and the final receipt."]}
          primary={{ href: "/enterprise-access?intent=trust-team", label: "Talk to Trust Team" }}
          secondary={{ href: "/trust-principles", label: "Read Trust Framework" }}
        />

        <section className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {reviewSteps.map(([title, copy]) => (
            <article key={title} className="rounded-lg border border-zinc-800 bg-black p-5">
              <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
              <p className="mt-3 text-sm leading-6 text-zinc-300">{copy}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-lg border border-zinc-800 bg-zinc-950 p-6">
          <h2 className="text-2xl font-semibold">One governance model, protected operations</h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-300">
            This page explains the governance model without exposing customer data. Operational queues, reviewer assignments and evidence records remain inside authenticated dashboard workflows.
          </p>
          <Link href="/dashboard/governance" className="mt-5 inline-flex rounded-lg border border-cyan-800 px-4 py-2 text-sm font-semibold text-cyan-100 hover:border-cyan-400">
            Open protected governance queue
          </Link>
        </section>
      </div>
    </main>
  );
}
