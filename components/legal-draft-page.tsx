import Link from "next/link";

type LegalDraftPageProps = {
  title: string;
  subtitle: string;
  sections: Array<{ title: string; body: string }>;
  links?: Array<[string, string]>;
  showSecurityResources?: boolean;
};

// Existing draft text stays in source for review and is never rendered publicly.
export function LegalDraftPage({ title, showSecurityResources = false }: LegalDraftPageProps) {
  return <main className="min-h-screen bg-[#04070c] px-6 py-12 text-white md:px-8">
    <div className="mx-auto max-w-3xl">
      <h1 className="text-4xl font-semibold">{title}</h1>
      <p className="mt-5 leading-7 text-zinc-300">The content for this page is under review. An approved version has not been published.</p>
      <div id="responsible-disclosure" className="mt-6 flex flex-wrap gap-6">
        <Link href="/contact" className="text-cyan-200 underline">Contact Cyber Sentinels</Link>
        <Link href="/privacy/preferences" className="text-cyan-200 underline">Manage privacy preferences</Link>
      </div>
      {showSecurityResources && (
        <section aria-labelledby="security-review-resources" className="mt-8 rounded-xl border border-zinc-800 bg-[#070b12] p-5 sm:p-6">
          <h2 id="security-review-resources" className="text-xl font-semibold text-white">Technical due diligence</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-300">Review the public technical documentation and discuss the security boundary before any pilot. These resources are not an approved security policy or certification.</p>
          <ul className="mt-4 grid gap-3 text-sm">
            <li><Link href="/enterprise/buyer-documentation" className="text-cyan-200 underline">Buyer assurance documentation</Link></li>
            <li><Link href="/enterprise/pilot-checklist" className="text-cyan-200 underline">Pilot acceptance and rollback checklist</Link></li>
            <li><Link href="/developers/docs" className="text-cyan-200 underline">API contract and failure behaviour</Link></li>
            <li><Link href="/enterprise-access?intent=trust-team" className="brand-primary-action">Request a security review</Link></li>
          </ul>
        </section>
      )}
    </div>
  </main>;
}
