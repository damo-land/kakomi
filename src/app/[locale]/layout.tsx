import type { Metadata } from "next";
import { Noto_Sans, Noto_Sans_Mono, Noto_Serif_JP, Noto_Sans_JP, Noto_Sans_KR } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { ClarityScript } from "@/components/ClarityScript";
import { AuthProvider } from "@/contexts/AuthContext";
import { routing } from "@/i18n/routing";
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

export const metadata: Metadata = {
  title: "Kakomi · Wall Go online",
  description: "Kakomi — play Wall Go online. Move stones, build walls, claim territory.",
};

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
