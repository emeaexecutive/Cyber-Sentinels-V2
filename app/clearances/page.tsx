import Link from "next/link";

export default function ClearancesPage() {
  return (
    <main className="min-h-screen bg-black px-6 py-8 text-white md:px-8">
      <div className="mx-auto max-w-7xl">
        <nav className="flex flex-wrap gap-3 text-sm">
          {[
            ["/", "Home"],
            ["/billing", "Billing"],
            ["/client-portal", "Client Portal"],
            ["/passport", "Trust Passport"],
            ["/developer-console", "Developer Console"],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              {label}
            </Link>
          ))}
        </nav>

        <section className="mt-10">
          <p className="text-sm uppercase tracking-[0.24em] text-cyan-200">
            Clearances
          </p>
          <h1 className="mt-4 text-4xl font-semibold md:text-6xl">
            Trust access tiers
          </h1>
          <p className="mt-5 max-w-3xl leading-8 text-zinc-400">
            Existing account clearances remain separate from the proposed commercial packages. View the current public pricing proposal before requesting a new commercial engagement.
          </p>
        </section>

        <section className="mt-8 rounded-lg border border-zinc-800 bg-zinc-950 p-6">
          <Link href="/pricing" className="brand-primary-action">View proposed pricing</Link>
        </section>
      </div>
    </main>
  );
}
