import { ConsentManager } from "@/src/components/consent/ConsentManager";

export default function SpanishTrustPreferencesPage() {
  return (
    <main lang="es" className="min-h-screen bg-[#04070c] px-4 py-12 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-6 text-3xl font-semibold">Preferencias de privacidad y confianza</h1>
        <p className="mb-8 max-w-3xl text-sm leading-6 text-zinc-300">
          Revise y actualice sus preferencias opcionales. Las tecnologías esenciales permanecen activas para prestar el servicio de forma segura.
        </p>
        <ConsentManager preferencePage />
      </div>
    </main>
  );
}
