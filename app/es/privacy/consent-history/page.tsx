import { ConsentTimeline } from "@/src/components/consent/ConsentTimeline";

export default function SpanishConsentHistoryPage() {
  return (
    <main lang="es" className="min-h-screen bg-[#04070c] px-4 py-12 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-6 text-3xl font-semibold">Historial de consentimiento</h1>
        <ConsentTimeline initialLocale="es" />
      </div>
    </main>
  );
}
