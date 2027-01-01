import type { PublicLocale } from "@/lib/i18n/public-locales";

const intents = ["demo", "pilot", "design_partner", "intro_call", "trust-team"] as const;
type ContactIntent = (typeof intents)[number];
const subjects: Record<PublicLocale, Record<ContactIntent | "general", string>> = {
  en: {
    demo: "Cyber Sentinels – demonstration enquiry",
    pilot: "Cyber Sentinels – controlled pilot enquiry",
    design_partner: "Cyber Sentinels – design partner enquiry",
    intro_call: "Cyber Sentinels – introductory call",
    "trust-team": "Cyber Sentinels – assurance enquiry",
    general: "Cyber Sentinels – enterprise access enquiry",
  },
  es: {
    demo: "Cyber Sentinels – solicitud de demostración",
    pilot: "Cyber Sentinels – consulta sobre piloto controlado",
    design_partner: "Cyber Sentinels – consulta de socio de diseño",
    intro_call: "Cyber Sentinels – llamada inicial",
    "trust-team": "Cyber Sentinels – consulta de garantía",
    general: "Cyber Sentinels – consulta de acceso empresarial",
  },
};

export function buildPilotContactHref(mailbox: string, locale: PublicLocale, requestedIntent?: string): string {
  const intent = intents.find((value) => value === requestedIntent) ?? "general";
  const body = locale === "es"
    ? ["Hola Cyber Sentinels,", "", "Organización:", "Función:", "Flujo de trabajo que queremos evaluar:", "Resultado que necesitamos demostrar:", "Disponibilidad para una conversación:", "", "No incluyas credenciales, datos personales ni información de transacciones."].join("\r\n")
    : ["Hello Cyber Sentinels,", "", "Organisation:", "Role:", "Workflow we want to evaluate:", "Outcome we need to prove:", "Availability for a conversation:", "", "Please do not include credentials, personal data or transaction information."].join("\r\n");
  return `${mailbox}?subject=${encodeURIComponent(subjects[locale][intent])}&body=${encodeURIComponent(body)}`;
}

type ProofScenario = {
  id: "allow" | "review" | "over-limit" | "revoked" | "replay";
  status: "ALLOW" | "REVIEW" | "DENY" | "REPLAY";
  title: string;
  evidence: string;
};

// Buyer acceptance requirements, not simulated receipts or operational results.
// Mirrors the existing controlled Treasury demo and canonical decision semantics.
export const pilotProofScenarios = {
  en: [
    { id: "allow", status: "ALLOW", title: "Authorised payment", evidence: "One permitted synthetic effect, observed independently at the controlled destination." },
    { id: "review", status: "REVIEW", title: "Human review required", evidence: "No effect while held; independent approval followed by a fresh authority decision." },
    { id: "over-limit", status: "DENY", title: "Delegated limit exceeded", evidence: "A recorded denial and zero prohibited destination effects." },
    { id: "revoked", status: "DENY", title: "Authority revoked", evidence: "A fresh request fails after revocation, with zero prohibited destination effects." },
    { id: "replay", status: "REPLAY", title: "Reconstruct the outcomes", evidence: "Read-only reconstruction of original decisions and attributable outcome evidence; gaps remain explicit." },
  ],
  es: [
    { id: "allow", status: "ALLOW", title: "Pago autorizado", evidence: "Un único efecto sintético permitido, observado de forma independiente en el destino controlado." },
    { id: "review", status: "REVIEW", title: "Revisión humana necesaria", evidence: "Ningún efecto durante la espera; aprobación independiente seguida de una nueva decisión de autoridad." },
    { id: "over-limit", status: "DENY", title: "Límite delegado superado", evidence: "Denegación registrada y ningún efecto prohibido en el destino." },
    { id: "revoked", status: "DENY", title: "Autoridad revocada", evidence: "Una nueva solicitud falla tras la revocación, sin efectos prohibidos en el destino." },
    { id: "replay", status: "REPLAY", title: "Reconstruir los resultados", evidence: "Reconstrucción de solo lectura de decisiones originales y pruebas atribuibles del resultado; las lagunas quedan explícitas." },
  ],
} as const satisfies Record<PublicLocale, readonly ProofScenario[]>;
