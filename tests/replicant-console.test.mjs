import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ConsoleModule from "../components/replicant-console.tsx";
import { syntheticReports } from "../lib/replicant/fixtures.ts";
// tsx uses CJS interop for TSX in this package; Next's compiler unwraps it.
const ReplicantConsole = typeof ConsoleModule === "function" ? ConsoleModule : ConsoleModule.default;

test("operator console and synthetic investigation render EN/ES labels, references and non-executable simulation", () => {
  const reports = syntheticReports();
  for (const locale of ["en", "es"]) {
    const markup = renderToStaticMarkup(React.createElement(ReplicantConsole, { locale, scenarios: reports }));
    assert.ok(markup.includes(`lang="${locale}"`)); assert.ok(markup.includes("REPLICANT™"));
    assert.ok(markup.includes("identity:agent-alpha")); assert.ok(markup.includes("authority-root"));
    assert.ok(markup.includes(locale === "es" ? "Cronología de la decisión" : "Decision timeline"));
    assert.ok(markup.includes(locale === "es" ? "Resultado hipotético" : "Hypothetical only"));
    assert.ok(markup.includes(locale === "es" ? "Descargar informe" : "Download report"));
    assert.ok(!markup.includes("PRIVATE KEY"));
    const operator = renderToStaticMarkup(React.createElement(ReplicantConsole, { locale, operator: true }));
    assert.ok(operator.includes('for="replicant-transaction"')); assert.ok(operator.includes('for="replicant-bundle"'));
    assert.ok(!operator.includes("synthetic-transaction"));
  }
});


// The expanded evidence vocabulary must remain usable in both supported locales.
test("authority-change evidence has English and Spanish console labels", async () => {
  const { evidenceLabels } = await import('../lib/replicant/locales.ts');
  assert.equal(evidenceLabels.en.AUTHORITY_CHANGE, 'Authority change');
  assert.equal(evidenceLabels.es.AUTHORITY_CHANGE, 'Cambio de autoridad');
});
