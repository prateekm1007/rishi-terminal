import type { Metadata } from "next";
import "./globals.css";
import "./v81.css";
import { AppShell } from "@/components/shell/AppShell";
import { LanguageProvider } from "@/lib/language";
import AuthProvider from "@/components/auth/AuthProvider";
import { LegalDisclaimer } from "@/components/ui/LegalDisclaimer";
import { SITE_URL, SITE_NAME } from "@/lib/seo/site";
import { ServiceWorkerRegister } from "@/components/shared/ServiceWorkerRegister";
import enDictionary from "@/messages/en.json";
import { pickShell } from "@/lib/languageShell";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import { initialPriceSnapshot, type InitialPriceEntry } from "@/lib/dashboardSnapshot"; // P0 2026-12-28: the shell ticker's SSR snapshot
import { TICKER_SYMS } from "@/lib/dashboardSymbols";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Rishi Terminal - Sacred Investment Intelligence",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  description: "AI-powered investment wisdom from 21 legendary investors",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: "Rishi Terminal - Sacred Investment Intelligence",
    description: "AI-powered investment wisdom from 21 legendary investors",
  },
  twitter: {
    card: "summary",
    title: "Rishi Terminal - Sacred Investment Intelligence",
    description: "AI-powered investment wisdom from 21 legendary investors",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // P0 (live audit 2026-12-28, "ticker bar shows ——no source yet on every
  // slot while Session & Indices below shows live values"): the shell
  // ticker used to render zero rows until its client POST /api/prices/batch
  // landed — on any route other than / (and whenever that POST was slow or
  // cold), every slot sat at "no source yet" + UNAVAILABLE for the whole
  // first-paint window. The layout now hands the ticker the SAME
  // server-side shared-cache snapshot the dashboard uses (ONE cheap batch
  // read per generation, the Y1 contract; build phase fetches NOTHING —
  // initialPriceSnapshot returns {} while NEXT_PHASE marks a build; a
  // database-less environment is a caught honest miss). Every slot keeps
  // its own source + observation-time label, so the first byte carries
  // sourced values on every route, and the client hook revalidates on
  // mount exactly as before.
  let tickerInitialPrices: Record<string, InitialPriceEntry> = {};
  try {
    tickerInitialPrices = await initialPriceSnapshot([...TICKER_SYMS]);
  } catch {
    tickerInitialPrices = {}; // no database — the client fetch fills the ticker
  }

  return (
    <html lang="en" data-scroll-behavior="smooth" data-theme="emerald-light" suppressHydrationWarning>
      <body suppressHydrationWarning style={{ margin: 0, padding: 0, overflowX: "hidden" }}>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <AuthProvider>
          <LanguageProvider shell={pickShell(enDictionary as Record<string, object>)}>
            <AppShell tickerInitialPrices={tickerInitialPrices}>
              {children}
              <LegalDisclaimer />
            </AppShell>
          </LanguageProvider>
        </AuthProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
