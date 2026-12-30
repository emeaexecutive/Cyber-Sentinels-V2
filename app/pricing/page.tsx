import { publicSocialMetadata } from "@/lib/search/metadata";
import type { Metadata } from "next";
import { PricingCard } from "@/components/pricing-card";
import commercialProposal from "@/config/commercial-packages.json";
import Link from "next/link";
import { getPublicRequestLocale } from "@/lib/i18n/request-locale";
import { publicPageAlternates } from "@/lib/i18n/public-locales";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicRequestLocale();
  const title = locale === "es" ? "Precios | Cyber Sentinels" : "Pricing | Cyber Sentinels";
  const description = locale === "es"
    ? "Precios y acceso empresarial para flujos de trabajo de confianza operativa gobernados."
    : "Pricing and enterprise access for governed operational trust workflows.";
  return {
    ...publicSocialMetadata(title, description, locale === "es" ? "/es/pricing" : "/pricing", locale),
    title,
    description,
    alternates: publicPageAlternates("/pricing", locale),
  };
}

export const dynamic = "force-dynamic";

const planNames: Record<string, string> = { developer: "Developer", growth: "Growth", business: "Business", enterprise: "Enterprise" };
const moduleNames: Record<string, string> = { KYA: "KYA", TENENTE: "TENENTE", TENENTE_SWARM: "TENENTE Swarm", REPLICANT: "REPLICANT", CIPHER: "CIPHER", TREASURY_AML: "Treasury / AML" };

export default async function PricingPage() {
  const locale = await getPublicRequestLocale();
  const es = locale === "es";
  const prefix = es ? "/es" : "";
  const money = new Intl.NumberFormat(es ? "es-ES" : "en-IE", { style: "currency", currency: commercialProposal.currency, maximumFractionDigits: 0 });
  const number = new Intl.NumberFormat(es ? "es-ES" : "en-IE");
  const descriptions: Record<string, string> = es
    ? { developer: "Para equipos que prueban identidad y autoridad de agentes.", growth: "Para equipos con múltiples flujos y agentes.", business: "Para operaciones con mayores volúmenes y necesidades de garantía.", enterprise: "Para requisitos de integración, despliegue y garantía a medida." }
    : { developer: "For teams exploring agent identity and authority.", growth: "For teams governing multiple workflows and agents.", business: "For higher-volume operations and assurance requirements.", enterprise: "For tailored integration, deployment and assurance needs." };

  return (
    <main lang={locale} className="min-h-screen bg-[#04070c] px-6 py-12 text-white md:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="max-w-3xl">
          <p className="operational-eyebrow">{es ? "Planes y acceso" : "Plans & access"}</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight md:text-5xl">{es ? "Protege la ejecución de tus agentes." : "Protect your agents at execution."}</h1>
          <p className="mt-5 text-lg leading-8 text-zinc-300">{es ? "Precios orientativos de suscripción mensual, sujetos a validación comercial y acuerdo de alcance. No se realizan cobros automáticos." : "Indicative monthly subscription pricing, subject to commercial validation and agreed scope. No automatic charging."}</p>
        </header>
        <section aria-label={es ? "Planes propuestos" : "Proposed plans"} className="pricing-grid mt-10 grid items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {commercialProposal.plans.map((plan) => (
            <PricingCard
              key={plan.id}
              name={planNames[plan.id]}
              offer={plan.monthlyMicroEur === null ? (es ? "Presupuesto a medida" : "Custom quote") : money.format(plan.monthlyMicroEur / 1_000_000) + (es ? " al mes" : " per month")}
              description={descriptions[plan.id]}
              features={[
                plan.activeAgents === null ? (es ? "Número de agentes acordado" : "Agreed agent scope") : (es ? "Hasta " : "Up to ") + number.format(plan.activeAgents) + (es ? " agentes activos" : " active agents"),
                plan.governedActions === null ? (es ? "Volumen acordado" : "Agreed volume") : number.format(plan.governedActions) + (es ? " acciones gobernadas al mes" : " governed actions per month"),
                ...plan.modules.map((module) => moduleNames[module] ?? module),
              ]}
              href={prefix + "/enterprise-access?intent=pilot"}
              action={es ? "Solicitar presupuesto" : "Request a quote"}
              preferred={plan.id === "growth"}
            />
          ))}
        </section>
        <p className="mt-5 max-w-3xl text-sm leading-7 text-zinc-400">{es ? "Los módulos y volúmenes son propuestas de alcance, no derechos de acceso activos. La disponibilidad, la integración, el uso adicional y los impuestos se confirmarán en el presupuesto. No se cobran denegaciones, reintentos ni resultados ambiguos en el modelo propuesto." : "Modules and volumes are proposed scope, not active entitlements. Availability, integration, additional usage and taxes will be confirmed in the quote. Denials, retries and ambiguous outcomes are excluded from the proposed charging model."}</p>
        <section className="mt-10 rounded-xl border border-zinc-800 bg-zinc-950 p-6">
          <h2 className="text-xl font-semibold">{es ? "Piloto KYA y Treasury" : "KYA and Treasury qualification pilot"}</h2>
          <p className="mt-3 text-sm leading-7 text-zinc-300">{es ? "Proyecto de evaluación de 4–6 semanas, con alcance y criterios de aceptación acordados. Presupuesto orientativo: 5.000–15.000 €; sujeto a validación y contrato." : "A 4–6 week scoped evaluation with agreed acceptance criteria. Indicative budget: €5,000–€15,000, subject to validation and contract."}</p>
          <div className="mt-5 flex flex-wrap gap-4">
            <Link className="brand-primary-action" href={prefix + "/enterprise-access?intent=pilot"}>{es ? "Consultar un piloto" : "Discuss a pilot"}</Link>
            <Link className="brand-secondary-action" href={prefix + "/enterprise-access?intent=design_partner"}>{es ? "Solicitar ser socio de diseño" : "Apply as a design partner"}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
