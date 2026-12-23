import { publicSocialMetadata } from "@/lib/search/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { getPublicRequestLocale } from "@/lib/i18n/request-locale";
import { publicPageAlternates } from "@/lib/i18n/public-locales";
import { AgentLinks } from "@/components/agent-links";
import { KyaHomepageSection } from "@/components/kya-homepage-section";
import { CipherOverview } from "@/components/cipher-overview";
import { HomepageGovernanceDetails } from "@/components/homepage-governance-details";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicRequestLocale();
  const title = locale === "es" ? "Inteligencia de confianza operativa y KYA | Cyber Sentinels" : "Operational Trust Intelligence™ & KYA | Cyber Sentinels";
  const description = locale === "es"
    ? "Explora los controles de identidad y autoridad, las pruebas y Replay de Cyber Sentinels, y el marco KYA para la autoridad de agentes de IA."
    : "Explore Cyber Sentinels’ identity and authority controls, evidence and Replay, and its KYA framework for AI-agent authority.";
  const path = locale === "es" ? "/es" : "/";
  return {
    ...publicSocialMetadata(title, description, path, locale),
    title,
    description,
    alternates: publicPageAlternates("/", locale),
  };
}

export default async function Home() {
  const locale = await getPublicRequestLocale();
  const isSpanish = locale === "es";
  return (
    <main lang={locale} className="min-h-screen bg-[#04070c] text-zinc-100">
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8 lg:pb-24 lg:pt-16">
        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div className="max-w-3xl">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-cyan-300">Cyber Sentinels</p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl lg:text-6xl">
              {isSpanish ? "Antes de que actúe un agente de IA, comprueba que tiene autoridad para hacerlo." : "Before an AI agent acts, prove it has the authority to do so."}
            </h1>
            <p className="mt-6 text-lg leading-8 text-zinc-300 sm:text-xl">
              {isSpanish ? "Cyber Sentinels comprueba si los agentes de IA tienen autorización para actuar y conserva las pruebas de la decisión." : "Cyber Sentinels checks whether AI agents are authorised to act and keeps a record of each decision."}
            </p>
            <p className="mt-4 text-base leading-8 text-zinc-400">
              ALLOW · REVIEW · DENY
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={isSpanish ? "/es/enterprise-access?intent=demo" : "/enterprise-access?intent=demo"} className="brand-primary-action brand-action-large">
                {isSpanish ? "Solicitar una demostración" : "Request a demo"}
              </Link>
              <Link href={isSpanish ? "/es/unavailable?path=%2Fdevelopers%2Fdocs" : "/developers/docs"} className="brand-secondary-action brand-action-large">
                {isSpanish ? "Explorar la API (contenido en inglés)" : "Explore the API"}
              </Link>
            </div>
          </div>

          <aside aria-label={isSpanish ? "Ejemplo ilustrativo de decisión de autoridad" : "Illustrative authority decision"} className="min-w-0 rounded-2xl border border-zinc-800 bg-[#070b12] p-5 sm:p-6">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-zinc-400">{isSpanish ? "Ejemplo ilustrativo · agente de IA" : "Illustrative example · AI agent"}</p>
            <h2 className="mt-3 text-2xl font-semibold text-white">Finance Copilot</h2>
            <div className="mt-6 divide-y divide-zinc-800 text-sm">
              <dl className="pb-4">
                <dt className="text-zinc-400">{isSpanish ? "Acción solicitada" : "Requested action"}</dt>
                <dd className="mt-1 text-xl font-semibold text-white">{isSpanish ? "Aprobar un pago de 20.000 €" : "Approve €20,000 payment"}</dd>
              </dl>
              <div className="grid grid-cols-2 gap-4 py-4">
                <dl><dt className="text-zinc-400">{isSpanish ? "Identidad" : "Identity"}</dt><dd className="mt-1 font-semibold text-cyan-300">{isSpanish ? "VERIFICADA" : "VERIFIED"}</dd></dl>
                <dl><dt className="text-zinc-400">{isSpanish ? "Autoridad" : "Authority"}</dt><dd className="mt-1 font-semibold text-white">{isSpanish ? "Máximo: 10.000 €" : "Maximum €10,000"}</dd></dl>
              </div>
              <div className="flex items-start justify-between gap-4 py-4">
                <dl><dt className="text-zinc-400">{isSpanish ? "Decisión de política" : "Policy decision"}</dt><dd className="mt-1 max-w-64 leading-6 text-zinc-200">{isSpanish ? "El importe supera el límite delegado al agente." : "The amount exceeds the agent’s delegated limit."}</dd></dl>
                <span className="shrink-0 whitespace-nowrap rounded-md border border-red-400/30 bg-red-400/10 px-3 py-1.5 font-semibold text-red-300">DENY</span>
              </div>
            </div>
            <p className="border-t border-zinc-800 pt-4 text-sm font-semibold text-white">{isSpanish ? "La identidad no equivale a autoridad." : "Identity is not authority."}</p>
            <p className="mt-2 text-xs leading-6 text-zinc-400">{isSpanish ? "Pruebas conservadas" : "Evidence stored"} <span aria-hidden="true">·</span> {isSpanish ? "Recibo creado" : "Receipt created"} <span aria-hidden="true">·</span> Replay {isSpanish ? "disponible" : "available"}</p>
          </aside>
        </div>
      </section>

      <div id="know-your-agent" className="scroll-mt-28">
        <div id="kya-capabilities" className="scroll-mt-28"><AgentLinks locale={locale} /></div>
      </div>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-semibold text-white">{isSpanish ? "Decisión, pruebas y Replay" : "Decision evidence and Replay"}</h2>
        <p className="mt-2 max-w-2xl text-zinc-300">
          {isSpanish ? "Revisa quién tenía autoridad, qué decisión se tomó y qué ocurrió después." : "Review who had authority, what was decided and what happened next."}
        </p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          <Link className="text-cyan-200 underline" href={isSpanish ? "/es/platform#agent-authority" : "/platform#agent-authority"}>{isSpanish ? "Autoridad de agentes" : "Agent authority"}</Link>
          <Link className="text-cyan-200 underline" href={isSpanish ? "/es/verification-replay" : "/verification-replay"}>Replay</Link>
          <Link className="text-cyan-200 underline" href={isSpanish ? "/es/trust#trust-memory" : "/trust#trust-memory"}>Trust Memory™</Link>
        </div>
      </section>
      <div className="mx-auto max-w-7xl space-y-3 px-4 pb-10 sm:px-6 lg:px-8">
        <details className="rounded-lg border border-zinc-800">
          <summary className="cursor-pointer p-4 text-cyan-200">{isSpanish ? "Más sobre KYA" : "More about KYA"}</summary>
          <p className="px-4 pb-4 text-sm leading-8 text-zinc-400">
            <span className="font-semibold text-white">Operational Trust Infrastructure</span> {isSpanish ? "es la categoría. " : "is the category. "}<span className="font-semibold text-white">Operational Trust Intelligence</span> {isSpanish ? "sigue siendo la capa de inteligencia a largo plazo." : "remains the long-term intelligence layer."}
          </p>
          <KyaHomepageSection locale={locale} anchorPrefix="homepage-details-" />
        </details>
        <details className="rounded-lg border border-zinc-800">
          <summary className="cursor-pointer p-4 text-cyan-200">{isSpanish ? "Más sobre CIPHER" : "More about CIPHER"}</summary>
          <CipherOverview locale={locale} />
        </details>
        <details className="rounded-lg border border-zinc-800">
          <summary className="cursor-pointer p-4 text-cyan-200">{isSpanish ? "Más sobre autoridad, pruebas y gobernanza" : "More about authority, evidence and governance"}</summary>
          <HomepageGovernanceDetails locale={locale} />
        </details>
      </div>
    </main>
  );
}
