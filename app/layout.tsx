import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fraunces, Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import { NETWORK_NAME, NETWORK_TAGLINE } from "@/lib/brand";
import { defaultLocale, isLocale, localeStorageKey } from "@/lib/i18n/config";
import { getMetadataBase } from "@/lib/site-url";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { cn } from "@/lib/utils";

const metadataBase = getMetadataBase();

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-noto-devanagari",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  ...(metadataBase ? { metadataBase } : {}),
  title: { default: NETWORK_NAME, template: `%s | ${NETWORK_NAME}` },
  description: NETWORK_TAGLINE,
  openGraph: { type: "website", siteName: NETWORK_NAME },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const storedLocale = cookieStore.get(localeStorageKey)?.value;
  const initialLocale = storedLocale && isLocale(storedLocale) ? storedLocale : defaultLocale;

  return (
    <html
      lang={initialLocale}
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={cn(notoDevanagari.variable, plusJakarta.variable, fraunces.variable)}
    >
      <body className="min-h-screen antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <I18nProvider initialLocale={initialLocale}>
            {children}
            <Toaster richColors position="top-right" />
          </I18nProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
