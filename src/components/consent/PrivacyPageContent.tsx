"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConsentLocale, type ConsentLocale } from "@/src/lib/consent/localization";

export function PrivacyPageContent({ locale: initialLocale = "en" }: { locale?: ConsentLocale } = {}) {
  const pathname = usePathname();
  const spanish = useConsentLocale(pathname ?? undefined, initialLocale) === "es";
  const links = spanish
    ? [
        ["/es/privacy/preferences", "Gestionar preferencias de confianza", "Revise o cambie cada categoría opcional."],
        ["/es/privacy/cookies", "Catálogo de cookies y rastreadores", "Consulte proveedores, finalidades, almacenamiento y conservación."],
        ["/es/privacy/consent-history", "Cronología de consentimiento™", "Revise recibos de consentimiento™ no modificables."],
      ]
    : [
        ["/privacy/preferences", "Manage Trust Preferences", "Review or change every optional category."],
        ["/privacy/cookies", "Cookie & Tracker Catalogue", "See providers, purposes, storage and retention."],
        ["/privacy/consent-history", "Consent Timeline™", "Review append-only Consent Receipts™."],
      ];

  return (
    <main className="min-h-screen bg-[#04070c] px-6 py-16 text-white">
      <div className="mx-auto max-w-5xl">
        <p className="text-sm uppercase tracking-[0.18em] text-cyan-300">Enterprise Trust Consent Manager™</p>
        <h1 className="mt-4 text-4xl font-semibold">{spanish ? "Privacidad y preferencias de confianza" : "Privacy and Trust Preferences"}</h1>
        <p className="mt-5 max-w-3xl text-base leading-7 text-zinc-300">{spanish
          ? "El aviso de privacidad está en revisión. No se ha publicado una versión aprobada."
          : "The privacy notice is under review. An approved version has not been published."}</p>
        <p className="mt-5 max-w-3xl text-base leading-7 text-zinc-300">
          {spanish
            ? "Cyber Sentinels utiliza tecnologías esenciales para prestar el servicio de forma segura. Las tecnologías opcionales Funcionales, de Analítica, Mejoras de IA y Marketing permanecen bajo su control. El sistema conserva evidencia auditable de las preferencias; no constituye una certificación legal ni una garantía universal de cumplimiento."
            : "Cyber Sentinels uses essential technologies for secure service delivery. Optional Functional, Analytics, AI Improvements and Marketing technologies remain under your control. This system provides auditable preference evidence; it is not a legal certification or universal compliance guarantee."}
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {links.map(([href, title, body]) => (
            <Link key={href} href={href} className="rounded-xl border border-zinc-800 bg-zinc-950 p-5 hover:border-cyan-800">
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-zinc-400">{body}</p>
            </Link>
          ))}
        </div>
        <p className="mt-8 text-sm text-amber-100">{spanish
          ? "Este resumen informativo no es asesoramiento legal ni sustituye los términos contractuales o los avisos legales aplicables."
          : "This informational summary is not legal advice or a substitute for applicable contractual terms or legal notices."}</p>
        <Link href={spanish ? "/es/enterprise-access?intent=intro_call" : "/contact"} className="mt-8 inline-block text-cyan-200 underline">
          {spanish ? "Contactar con Cyber Sentinels" : "Contact Cyber Sentinels"}
        </Link>
      </div>
    </main>
  );
}
