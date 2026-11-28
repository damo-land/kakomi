import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClarityScript } from "@/components/ClarityScript";
import { AuthProvider } from "@/contexts/AuthContext";
import { LocalGameProvider } from "@/store/LocalGameProvider";
import { NavHistory } from "@/components/NavHistory";
import { routing } from "@/i18n/routing";
import type { Locale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";
import "../globals.css";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale)
      ? (locale as Locale)
      : routing.defaultLocale,
    namespace: "seo",
  });

  // Canonical / hreflang are intentionally NOT set here: this layout knows the
  // locale but not the sub-path, so they are set per-page instead.
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: t("home.title"),
      template: `%s · ${t("siteName")}`,
    },
    description: t("home.description"),
    applicationName: t("siteName"),
    openGraph: {
      type: "website",
      siteName: t("siteName"),
      title: t("home.title"),
      description: t("home.description"),
      locale,
      images: ["/opengraph-image"],
    },
    twitter: {
      card: "summary_large_image",
      title: t("home.title"),
      description: t("home.description"),
      images: ["/opengraph-image"],
    },
    // Meta-tag fallback for Google Search Console (DNS TXT domain property is
    // the primary method; this only renders when the env var is set).
    verification: process.env.GOOGLE_SITE_VERIFICATION
      ? { google: process.env.GOOGLE_SITE_VERIFICATION }
      : undefined,
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  return (
    <html lang={locale}>
      <head>
        <link
          rel="preload"
          href="/fonts/FunnelDisplay-var.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/FunnelSans-var.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="antialiased" data-locale={locale}>
        <ClarityScript />
        <NextIntlClientProvider>
          <AuthProvider>
            <LocalGameProvider>
              <NavHistory />
              {children}
            </LocalGameProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
