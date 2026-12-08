import Image from "next/image";
import Link from "next/link";

export const cipherCopy = {
  en: {
    title: "Cryptographic Security Intelligence.",
    description: "CIPHER is Cyber Sentinels’ internal, read-only security intelligence role. It reviews cryptographic inventories, connects authoritative advisories to application components, and prepares evidence-backed recommendations for owner review.",
    monitor: "Monitor cryptographic dependencies and key lifecycle readiness.",
    verify: "Verify source references, evidence integrity and historical verification compatibility.",
    protect: "Support owner-approved migration and incident decisions with a clear evidence trail.",
    status: "Locally qualified. Hosted operator verification is pending.",
    authority: "Key rotation, credential revocation and security-policy changes require existing owner approval and operational authority controls.",
    roadmap: "Post-quantum work remains an isolated evaluation programme. Production post-quantum security has not been qualified.",
    details: "Explore CIPHER™s role", ecosystem: "Identity, delegated execution and independent reconstruction", graphic: "CIPHER brand graphic: a cyan shield and lock, with MONITOR · VERIFY · PROTECT.",
    systemGraphic: "Cyber Sentinels CIPHER graphic connecting KYA, TENENTE SWARM and REPLICANT under cryptographic security intelligence.",
  },
  es: {
    title: "Inteligencia de seguridad criptográfica.",
    description: "CIPHER es el rol interno de inteligencia de seguridad de Cyber Sentinels, con acceso de solo lectura. Revisa inventarios criptográficos, relaciona avisos de fuentes autorizadas con componentes de la aplicación y prepara recomendaciones respaldadas por evidencias para su revisión por el responsable.",
    monitor: "Supervisar las dependencias criptográficas y la preparación del ciclo de vida de las claves.",
    verify: "Verificar las fuentes, la integridad de las evidencias y la compatibilidad de la verificación histórica.",
    protect: "Respaldar las decisiones de migración e incidentes aprobadas por el responsable con evidencias claras.",
    status: "Cualificación local completada. Verificación alojada del operador pendiente.",
    authority: "La rotación de claves, la revocación de credenciales y los cambios de política requieren la aprobación del responsable y los controles de autoridad operativa existentes.",
    roadmap: "El trabajo poscuántico sigue siendo un programa de evaluación aislado. La seguridad poscuántica en producción no está cualificada.",
    details: "Conocer el rol de CIPHER", ecosystem: "Identidad, ejecución delegada y reconstrucción independiente", graphic: "Gráfico de marca CIPHER: escudo y candado cian con MONITOR · VERIFY · PROTECT.",
    systemGraphic: "Gráfico de Cyber Sentinels CIPHER que conecta KYA, TENENTE SWARM y REPLICANT con la inteligencia de seguridad criptográfica.",
  },
} as const;

export function CipherOverview({ locale, expanded = false }: { locale: "en" | "es"; expanded?: boolean }) {
  const Heading = expanded ? "h1" : "h2";
  const copy = cipherCopy[locale], prefix = locale === "es" ? "/es" : "";
  return <section aria-labelledby="cipher-heading" className="border-y border-zinc-800 bg-[#040b13]">
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="grid items-center gap-8 lg:grid-cols-2">
        <div>
          <p className="text-xs font-semibold tracking-widest text-cyan-300">CIPHER™</p>
          <Heading id="cipher-heading" className="mt-3 text-3xl font-semibold text-white sm:text-4xl">{copy.title}</Heading>
          <p className="mt-3 text-sm tracking-widest text-cyan-200">MONITOR · VERIFY · PROTECT.</p>
          <p className="mt-6 max-w-2xl text-base leading-8 text-zinc-300">{copy.description}</p>
          <p className="mt-5 text-sm leading-7 text-amber-200">{copy.status}</p>
          {!expanded && <Link href={`${prefix}/cipher`} className="brand-secondary-action mt-6 inline-flex min-h-11 items-center">{copy.details}</Link>}
        </div>
        <Image src="/brand/cipher-security-hud.png" width={1536} height={1024} sizes="(max-width: 1024px) 100vw, 600px" alt={copy.graphic} className="h-auto w-full rounded-xl object-contain" />
      </div>
      {expanded && <>
        <ul className="mt-10 grid gap-5 text-sm leading-7 text-zinc-300 md:grid-cols-3">{[copy.monitor, copy.verify, copy.protect].map(text => <li key={text} className="border-l border-cyan-900 pl-4">{text}</li>)}</ul>
        <p className="mt-8 max-w-4xl text-sm leading-7 text-zinc-400">{copy.authority}</p>
        <p className="mt-4 max-w-4xl text-sm leading-7 text-zinc-400">{copy.roadmap}</p>
        <figure className="mx-auto mt-12 max-w-3xl">
          <Image src="/brand/cipher-security-intelligence.png" width={1254} height={1254} sizes="(max-width: 768px) 100vw, 768px" alt={copy.systemGraphic} className="h-auto w-full object-contain" />
          <figcaption className="mt-5 text-center text-sm text-zinc-400">{copy.ecosystem}</figcaption>
        </figure>
        <nav aria-label={copy.ecosystem} className="mt-8 flex flex-wrap justify-center gap-5 text-sm text-cyan-200">
          <Link href={`${prefix}/platform/kya`}>KYA™</Link><Link href={`${prefix}/tenente-swarm`}>TENENTE SWARM™</Link><Link href={`${prefix}/demo/replicant`}>REPLICANT™</Link>
        </nav>
      </>}
    </div>
  </section>;
}
