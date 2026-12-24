"use client";

import Image from "next/image";
import { useState } from "react";
import type { PublicLocale } from "@/lib/i18n/public-locales";

export function KyaTrustFlowGraphic({ locale }: { locale: PublicLocale }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <p role="status" data-graphic-fallback className="rounded-xl border border-zinc-800 px-5 py-4 text-sm leading-7 text-zinc-300">
      {locale === "es"
        ? "El gráfico no está disponible temporalmente. El flujo de texto anterior describe las mismas etapas."
        : "The graphic is temporarily unavailable. The text flow above describes the same stages."}
    </p>;
  }
  return <Image
    src="/kya-ai-agent-trust-flow.png"
    width={1254}
    height={1254}
    sizes="(max-width: 1024px) 100vw, 1024px"
    alt={locale === "es"
      ? "Diagrama conceptual KYA en inglés: un agente solicita una acción; la identidad y la autoridad delegada informan la decisión de TENENTE: ALLOW, REVIEW o DENY, con pruebas y Replay."
      : "Conceptual KYA trust flow: an agent requests an action; identity and delegated authority inform the TENENTE decision: ALLOW, REVIEW or DENY, followed by Evidence and Replay."}
    className="h-auto w-full object-contain"
    onError={() => setFailed(true)}
  />;
}
