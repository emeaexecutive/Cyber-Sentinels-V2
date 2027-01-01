import { publicSocialMetadata } from "@/lib/search/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { EnterpriseAccessForm } from "@/components/turnstile-field";
import { EvidenceDisclaimer } from "@/components/evidence-disclaimer";
import { operationalPilotTemplates } from "@/lib/pilot-templates";
import { buildPilotContactHref, pilotProofScenarios } from "@/lib/pilot-engagement";
import { getPublicRequestLocale } from "@/lib/i18n/request-locale";
import { localizedPublicHref, publicPageAlternates } from "@/lib/i18n/public-locales";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicRequestLocale();
  const title = locale === "es" ? "Contacto empresarial | Cyber Sentinels" : "Enterprise Access | Cyber Sentinels";
  const description = locale === "es"
    ? "Solicita una demostración empresarial, una conversación sobre diseño o un piloto de confianza operativa de Cyber Sentinels."
    : "Request a Cyber Sentinels enterprise demo, design-partner conversation or operational trust pilot.";
  return {
    ...publicSocialMetadata(title, description, locale === "es" ? "/es/enterprise-access" : "/enterprise-access", locale),
    title,
    description,
    alternates: publicPageAlternates("/enterprise-access", locale),
  };
}

export const dynamic = "force-dynamic";

export default async function EnterpriseAccessPage({ searchParams }: {
  searchParams?: Promise<{ success?: string; error?: string; intent?: string }>;
}) {
  const locale = await getPublicRequestLocale();
  const isSpanish = locale === "es";
  const query = searchParams ? await searchParams : {};
  const designPartner = query.intent === "design_partner";
  const introCall = query.intent === "intro_call";
  const demoRequest = query.intent === "demo";
  const trustTeam = query.intent === "trust-team";
  const pilot = query.intent === "pilot";
  const enterpriseFormEnabled = false;
  const contactHref = buildPilotContactHref("mailto:emeaexecutive@icloud.com", locale, query.intent);
  const pageTitle = designPartner
    ? isSpanish ? "Conviértete en socio de diseño" : "Become a Design Partner"
    : introCall
      ? isSpanish ? "Reservar una llamada inicial" : "Book Intro Call"
      : demoRequest
        ? isSpanish ? "Solicitar una demostración empresarial" : "Request Enterprise Demo"
        : trustTeam
          ? isSpanish ? "Hablar con el equipo de confianza" : "Talk to Trust Team"
          : pilot
            ? isSpanish ? "Consultar un piloto controlado" : "Discuss a controlled pilot"
            : isSpanish ? "Solicitar acceso empresarial" : "Request Enterprise Access";
  const buttonLabel = designPartner
    ? isSpanish ? "Conviértete en socio de diseño" : "Become a Design Partner"
    : introCall
      ? isSpanish ? "Reservar una llamada inicial" : "Book Intro Call"
      : demoRequest
        ? isSpanish ? "Solicitar una demostración empresarial" : "Request Enterprise Demo"
        : trustTeam
          ? isSpanish ? "Hablar con el equipo de confianza" : "Talk to Trust Team"
          : pilot
            ? isSpanish ? "Consultar un piloto controlado" : "Discuss a controlled pilot"
            : isSpanish ? "Solicitar acceso empresarial" : "Request Enterprise Access";
  const accessCapabilities = isSpanish
    ? [["Estado de confianza persistente", "El estado operativo permanece visible cuando cambian la identidad, la autorización, la sesión y las pruebas."], ["Escalado de gobernanza", "La autoridad humana permanece vinculada a la transición del flujo y a su justificación."], ["Continuidad de Replay", "La cronología de Replay, los recibos y las referencias de auditoría conservan qué cambió y por qué."], ["Ejecución gobernada", "Los equipos pueden ver si la actividad humana o del agente está autorizada, restringida o pendiente de revisión."]]
    : [["Persistent Trust Posture", "Operational state remains visible as identity, authorization, session and evidence change."], ["Governance escalation", "Human authority remains attached to the workflow transition and its rationale."], ["Replay continuity", "Replay Timeline, receipts and audit references preserve what changed and why."], ["Governed execution", "Teams can see whether human or agent activity is authorized, restricted or awaiting review."]];

  return (
    <main lang={locale} className="min-h-screen bg-[#04070c] px-6 py-12 text-white md:px-8">
      <div className="mx-auto grid min-w-0 max-w-6xl gap-8 lg:grid-cols-[1fr_460px]">
        <section className="min-w-0 border-b border-zinc-800 pb-10 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-10">
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-200">{isSpanish ? "Contacto empresarial" : "Enterprise Access"}</p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">{isSpanish ? "Resumen ejecutivo" : "Executive Summary"}</p>
          <h1 className="mt-4 text-4xl font-semibold md:text-5xl">{pageTitle}</h1>
          <p className="mt-4 text-sm text-zinc-300">{isSpanish ? "¿Prefieres el correo electrónico? " : "Prefer email? "}<a className="text-cyan-200 underline" href={contactHref}>{isSpanish ? "Contacta con la dirección sobre acceso o un piloto" : "Contact the founder about access or a pilot"}</a>. {isSpanish ? "Se abrirá tu aplicación de correo." : "This opens your email application."}</p>
          <ul className="mt-5 grid max-w-2xl gap-3 text-sm leading-6 text-zinc-300 sm:grid-cols-2">
            <li className="border-l border-cyan-900 pl-4">{isSpanish ? "Describe el flujo y la decisión empresarial en riesgo." : "Name the workflow and business decision at risk."}</li>
            <li className="border-l border-cyan-900 pl-4">{isSpanish ? "Identifica a la persona responsable de la operación." : "Identify the accountable operational owner."}</li>
            <li className="border-l border-cyan-900 pl-4">{isSpanish ? "Acuerda los límites de las pruebas, la autoridad y los proveedores." : "Agree evidence, authority and provider boundaries."}</li>
            <li className="border-l border-cyan-900 pl-4">{isSpanish ? "Define cómo se demostrará el resultado del piloto." : "Define what a provable pilot outcome looks like."}</li>
          </ul>
          {designPartner ? (
            <div className="mt-6 rounded-lg border border-cyan-950 bg-black p-4">
              <p className="text-sm font-semibold text-cyan-100">{isSpanish ? "Propuesta para el piloto de socio de diseño" : "Design partner pilot ask"}</p>
              <ul className="mt-3 grid gap-2 text-sm leading-6 text-zinc-300">
                <li>{isSpanish ? "Selecciona un flujo de trabajo humano, de agentes de IA o empresarial." : "Select one human, AI-agent or enterprise workflow."}</li>
                <li>{isSpanish ? "Define sus límites de identidad, pruebas y autorización." : "Define its identity, evidence and authorization boundary."}</li>
                <li>{isSpanish ? "Revisa los cambios de Trust Posture y la continuidad de Replay." : "Review Trust Posture shifts and Replay Timeline continuity."}</li>
                <li>{isSpanish ? "Evalúa la responsabilidad de gobernanza y el recibo final." : "Evaluate governance ownership and the final receipt."}</li>
              </ul>
            </div>
          ) : null}
          <div className="mt-6 rounded-lg border border-zinc-800 bg-black p-4">
            <p className="text-sm font-semibold text-zinc-100">{isSpanish ? "Expectativas del piloto operativo" : "Operational pilot expectations"}</p>
            <p className="mt-2 text-sm leading-6 text-zinc-400">
              {isSpanish
                ? "Selecciona un flujo, identifica quién lo revisará, acuerda los límites de las pruebas, revisa conjuntamente la gobernanza y Replay y evalúa el recibo final con las partes interesadas."
                : "Select one workflow, identify its review owner, agree the evidence boundary, review governance and replay together, then evaluate the final receipt with stakeholders."}
            </p>
            <p className="mt-3 text-xs leading-5 text-zinc-500">
              {isSpanish ? "Plantillas disponibles (nombres originales): " : "Supported: "}{operationalPilotTemplates.map((template) => template.name).join(" · ")}
            </p>
          </div>
          <EvidenceDisclaimer locale={locale} className="mt-6 max-w-2xl" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {accessCapabilities.map(([title, copy]) => (
              <div key={title} className="rounded-lg border border-zinc-800 bg-black p-3">
                <p className="text-xs font-semibold text-zinc-100">{title}</p>
                <p className="mt-2 text-xs leading-5 text-zinc-300">{copy}</p>
              </div>
            ))}
          </div>
          <section aria-labelledby="pilot-proof-heading" className="mt-8 rounded-xl border border-zinc-800 bg-[#070b12] p-5 sm:p-6">
            <h2 id="pilot-proof-heading" className="text-xl font-semibold text-white">{isSpanish ? "Qué queremos demostrar" : "What we want to demonstrate"}</h2>
            <p className="mt-2 text-sm leading-6 text-zinc-300">{isSpanish ? "Una sesión de 30 minutos sobre un flujo de pagos sintéticos. Estos son los criterios de aceptación previstos, no resultados de una ejecución en vivo." : "A 30-minute session around one synthetic payment workflow. These are proposed acceptance criteria, not results from a live execution."}</p>
            <ol className="mt-4 divide-y divide-zinc-800">
              {pilotProofScenarios[locale].map((scenario) => (
                <li key={scenario.id} className="grid gap-2 py-4 sm:grid-cols-[6rem_1fr] sm:items-start">
                  <span className={`w-fit rounded-md border px-2.5 py-1 text-xs font-semibold ${scenario.status === "ALLOW" ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200" : scenario.status === "DENY" ? "border-red-500/40 bg-red-950/30 text-red-200" : scenario.status === "REVIEW" ? "border-amber-500/40 bg-amber-950/30 text-amber-200" : "border-cyan-500/40 bg-cyan-950/30 text-cyan-200"}`}>{scenario.status}</span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-zinc-100">{scenario.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-zinc-300">{scenario.evidence}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 border-t border-zinc-800 pt-4 text-xs leading-5 text-zinc-400">{isSpanish ? "Sin dinero real ni datos de clientes. El piloto requiere alcance, límites de seguridad y aceptación acordados." : "No real money or customer data. A pilot requires agreed scope, security boundaries and acceptance criteria."}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <Link className="font-semibold text-cyan-200 underline" href={localizedPublicHref("/enterprise/pilot-checklist", locale)}>{isSpanish ? "Lista de comprobación del piloto" : "Pilot acceptance checklist"}</Link>
              <Link className="font-semibold text-cyan-200 underline" href={localizedPublicHref("/enterprise/buyer-documentation", locale)}>{isSpanish ? "Documentación para compradores" : "Buyer assurance documentation"}</Link>
              <Link className="font-semibold text-cyan-200 underline" href={localizedPublicHref("/developers/docs", locale)}>{isSpanish ? "Contrato y documentación de la API" : "API contract and documentation"}</Link>
            </div>
          </section>
          <div className="mt-8 flex flex-wrap gap-3 text-sm">
            <Link href={localizedPublicHref("/pricing", locale)} className="brand-secondary-action">{isSpanish ? "Consultar precios orientativos" : "View indicative pricing"}</Link>
            <Link href={localizedPublicHref("/verification-replay", locale)} className="brand-secondary-action">{isSpanish ? "Ver pruebas de decisiones" : "Explore decision evidence"}</Link>
          </div>
        </section>

        <section className="min-w-0 rounded-lg border border-zinc-800 bg-black p-6">
          {enterpriseFormEnabled && query.success ? <p className="mb-5 rounded-md border border-emerald-900 bg-emerald-950/20 p-4 text-sm text-emerald-100">{isSpanish ? "Hemos recibido tu solicitud. Nos pondremos en contacto contigo para hablar del encaje y los siguientes pasos del piloto." : "Your request has been received. We will follow up about pilot fit and next steps."}</p> : null}
          {enterpriseFormEnabled && query.error ? <p className="mb-5 rounded-md border border-amber-900 bg-amber-950/20 p-4 text-sm text-amber-100">{isSpanish ? "Comprueba los campos obligatorios e inténtalo de nuevo." : "Please check the required fields and try again."}</p> : null}
          {enterpriseFormEnabled ? (
            <EnterpriseAccessForm buttonLabel={buttonLabel} designPartner={designPartner} locale={locale} />
          ) : (
            <div className="grid gap-4 text-sm leading-6 text-zinc-300">
              <h2 className="text-xl font-semibold text-white">{isSpanish ? "Hablemos de tu caso de uso" : "Discuss your use case"}</h2>
              <p>{isSpanish
                ? "El formulario seguro no está habilitado en esta edición pública. La admisión a un entorno protegido se acuerda durante la incorporación. Escribe directamente a la dirección."
                : "The secure form is not enabled in this public edition. Access to a protected environment is arranged during onboarding. Contact the founder directly."}</p>
              <a
                className="brand-primary-action w-full p-3 text-center"
                href={contactHref}
              >
                {isSpanish ? "Preparar correo de consulta" : "Prepare enquiry email"}
              </a>
              <p className="text-xs leading-5 text-zinc-400">{isSpanish ? "Se abrirá un borrador de correo con preguntas sobre el piloto. No se envía nada automáticamente. No compartas credenciales, datos personales ni información de transacciones." : "Opens an email draft with pilot discovery questions. Nothing is sent automatically. Do not share credentials, personal data or transaction information."}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
