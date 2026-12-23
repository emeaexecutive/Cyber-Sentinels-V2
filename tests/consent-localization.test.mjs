import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { consentLocale, consentText, localizedConsentCategory } from "../src/lib/consent/localization.ts";
import { currentConsentPolicy } from "../src/lib/consent/policy.ts";

test("Spanish consent locale is selected only by the /es route or exact lang query", () => {
  assert.equal(consentLocale("/privacy/preferences", "?lang=es"), "es");
  assert.equal(consentLocale("/es/privacy", ""), "es");
  assert.equal(consentLocale("/privacy", "?lang=en"), "en");
  assert.equal(consentLocale("/privacy", "?language=es"), "en");
  assert.equal(consentLocale("/privacy", "?lang=es-ES"), "en");
});

test("Spanish consent copy translates every catalogue field without changing category keys", () => {
  assert.equal(consentText("es", "acceptAll", "Accept All"), "Aceptar todo");
  assert.equal(consentText("en", "acceptAll", "Accept All"), "Accept All");
  const expectedNames = ["Esenciales", "Funcionales", "Analítica", "Mejoras de IA", "Marketing"];
  const localized = currentConsentPolicy.categories.map((category, index) => {
    const translated = localizedConsentCategory("es", category);
    assert.equal(translated.key, category.key);
    assert.equal(translated.name, expectedNames[index]);
    assert.notEqual(translated.description, category.description);
    assert.notDeepEqual(translated.purposes, category.purposes);
    assert.notEqual(translated.legalBasis, category.legalBasis);
    assert.notDeepEqual(translated.storageItems, category.storageItems);
    assert.notEqual(translated.retention, category.retention);
    assert.equal(translated.party, category.party === "FIRST_PARTY" ? "Primera parte" : "Primera y tercera parte");
    return translated;
  });
  assert.equal(localized.length, currentConsentPolicy.categories.length);
});

test("the Spanish privacy preference page localizes the consent withdrawal action", () => {
  const manager = readFileSync(new URL("../src/components/consent/ConsentManager.tsx", import.meta.url), "utf8");

  assert.equal(consentText("es", "withdraw", "Withdraw optional consent"), "Retirar el consentimiento opcional");
  assert.match(manager, /consentText\(locale, "withdraw", "Withdraw optional consent"\)/);
});

test("consent footer initializes from its server locale and tracks client navigation", () => {
  const component = readFileSync(new URL("../src/components/consent/ConsentPreferencesLink.tsx", import.meta.url), "utf8");
  const localization = readFileSync(new URL("../src/lib/consent/localization.ts", import.meta.url), "utf8");

  assert.match(component, /usePathname/);
  assert.match(component, /useConsentLocale\(pathname \?\? undefined, initialLocale\)/);
  assert.match(localization, /useState<ConsentLocale>\(initialLocale\)/);
  assert.match(localization, /\[pathname\]/);
});

test("consent history initializes in Spanish and localizes request states", () => {
  const component = readFileSync(new URL("../src/components/consent/ConsentTimeline.tsx", import.meta.url), "utf8");
  const spanishPage = readFileSync(new URL("../app/es/privacy/consent-history/page.tsx", import.meta.url), "utf8");

  assert.match(spanishPage, /<ConsentTimeline initialLocale="es" \/>/);
  assert.match(component, /useConsentLocale\(undefined, initialLocale\)/);
  assert.equal(consentText("es", "historySignInRequired", "Sign in to view consent history."), "Inicie sesión para ver el historial de consentimiento.");
  assert.equal(consentText("es", "retryHistory", "Retry"), "Reintentar");
});
