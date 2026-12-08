import type { Metadata } from "next";
import { CipherOverview } from "@/components/cipher-overview";
import { getPublicRequestLocale } from "@/lib/i18n/request-locale";
import { publicPageAlternates } from "@/lib/i18n/public-locales";
import { publicSocialMetadata } from "@/lib/search/metadata";
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicRequestLocale();
  const title = locale === "es" ? "CIPHER: inteligencia de seguridad criptográfica | Cyber Sentinels" : "CIPHER: Cryptographic Security Intelligence | Cyber Sentinels";
  const description = locale === "es" ? "Conoce el rol interno de solo lectura de CIPHER para revisar inventarios criptográficos, avisos y evidencias bajo la autoridad del responsable." : "Explore CIPHER’s internal read-only role reviewing cryptographic inventories, advisories and evidence under owner authority.";
  return { ...publicSocialMetadata(title, description, locale === "es" ? "/es/cipher" : "/cipher", locale), title, description, alternates: publicPageAlternates("/cipher", locale) };
}
export default async function CipherPage() { const locale = await getPublicRequestLocale(); return <main lang={locale} className="min-h-screen bg-[#04070c] text-zinc-100"><CipherOverview locale={locale} expanded /></main>; }
