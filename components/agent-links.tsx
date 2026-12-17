import Link from "next/link";
import type { PublicLocale } from "@/lib/i18n/public-locales";

const links = [
  { name: "KYA", path: "/platform/kya", en: "Verify which agent is acting.", es: "Comprueba qué agente actúa." },
  { name: "LOOKOUT", path: "/tenente-swarm#lookout", en: "Flag early warning signs.", es: "Detecta señales de alerta temprana." },
  { name: "TENENTE Swarm", path: "/tenente-swarm", en: "Apply authority before execution.", es: "Aplica la autoridad antes de ejecutar." },
  { name: "REPLICANT", path: "/platform#replicant", en: "Reconstruct decisions from evidence.", es: "Reconstruye decisiones a partir de las pruebas." },
  { name: "CIPHER", path: "/platform#cipher", en: "Review cryptographic risk.", es: "Evalúa el riesgo criptográfico." },
] as const;

export function AgentLinks({ locale }: { locale: PublicLocale }) {
  const prefix = locale === "es" ? "/es" : "";
  return (
    <section id="agents" aria-labelledby="agents-heading" className="scroll-mt-28 border-y border-zinc-800 bg-[#070b12]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h2 id="agents-heading" className="text-2xl font-semibold text-white">
          {locale === "es" ? "Agentes y capacidades" : "Agents and capabilities"}
        </h2>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {links.map(({ name, path, ...description }) => (
            <li key={name}>
              <Link href={prefix + path} className="block h-full rounded-lg border border-zinc-800 p-3 hover:border-cyan-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">
                <span translate="no" className="font-semibold text-cyan-200">{name}</span>
                <span className="mt-1 block text-sm text-zinc-300">{description[locale]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <details className="mt-4 text-sm text-zinc-300">
          <summary className="cursor-pointer">{locale === "es" ? "Agentes del enjambre" : "Swarm agents"}</summary>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {["ALSAMORA", "VIACAMP", "CHIRIVETA"].map(name => (
              <li key={name}><Link className="text-cyan-200 underline" href={prefix + "/tenente-swarm#" + name.toLowerCase()}>{name}</Link></li>
            ))}
            <li><Link className="text-cyan-200 underline" href={prefix + "/tenente-swarm/torch-code"}>{locale === "es" ? "Demo de avisos" : "Warning demo"}</Link></li>
          </ul>
        </details>
      </div>
    </section>
  );
}
