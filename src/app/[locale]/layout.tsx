import type { Metadata } from "next";
import { Noto_Sans, Noto_Sans_Mono, Noto_Serif_JP, Noto_Sans_JP, Noto_Sans_KR } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClarityScript } from "@/components/ClarityScript";
import { AuthProvider } from "@/contexts/AuthContext";
import { routing } from "@/i18n/routing";
import type { Locale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";
import "../globals.css";

// Latin sans/mono — add `latin-ext` so Polish diacritics (ł ż ś ć ń ą ę ó ź) render.
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
});

const notoMono = Noto_Sans_Mono({
  variable: "--font-noto-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

// CJK fonts: `next/font/google` cannot byte-subset CJK glyph ranges via `subsets`,
// so we omit `subsets` (the loader pulls the full family) and disable preload to
// avoid shipping multi-MB fonts to every visitor. The serif JP drives `font-serif`
// headings; the sans JP/KR provide body coverage for ja/ko.
const notoSerifJp = Noto_Serif_JP({
  variable: "--font-noto-serif-jp",
  weight: ["400", "500", "700"],
  preload: false,
});

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  weight: ["400", "500", "600", "700"],
  preload: false,
});

const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  weight: ["400", "500", "600", "700"],
  preload: false,
});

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

  const fontVars = `${notoSans.variable} ${notoMono.variable} ${notoSerifJp.variable} ${notoSansJp.variable} ${notoSansKr.variable}`;

  return (
    <html lang={locale}>
      <body className={`${fontVars} antialiased`} data-locale={locale}>
        <ClarityScript />
        <NextIntlClientProvider>
          <AuthProvider>{children}</AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
