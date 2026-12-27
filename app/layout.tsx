import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/shell/AppShell";
import { LanguageProvider } from "@/lib/language";
import AuthProvider from "@/components/auth/AuthProvider";
import LazyGlobalSearchBar from "@/components/ui/LazyGlobalSearchBar";
import { LegalDisclaimer } from "@/components/ui/LegalDisclaimer";
import { SITE_URL, SITE_NAME } from "@/lib/seo/site";
import { ServiceWorkerRegister } from "@/components/shared/ServiceWorkerRegister";
import enDictionary from "@/messages/en.json";
import { pickShell } from "@/lib/languageShell";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import { researchFeedGateEnabled } from "@/lib/licensing";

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" data-theme="emerald-light" suppressHydrationWarning>
      <body suppressHydrationWarning style={{ margin: 0, padding: 0, overflowX: "hidden" }}>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <AuthProvider>
          <LanguageProvider shell={pickShell(enDictionary as Record<string, object>)}>
            <AppShell
              researchFeedsEnabled={researchFeedGateEnabled(
                process.env.DATA_MODE,
                process.env.ALLOW_RESEARCH_ONLY_FEEDS,
              )}
            >
              <div style={{ padding: "0 0 12px", position: "relative", zIndex: 50 }}>
                <LazyGlobalSearchBar />
              </div>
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
