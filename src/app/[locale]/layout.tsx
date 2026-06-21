import type { Metadata } from "next";
import { Noto_Sans, Noto_Sans_Mono, Noto_Serif_JP } from "next/font/google";
import { ClarityScript } from "@/components/ClarityScript";
import { AuthProvider } from "@/contexts/AuthContext";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const notoMono = Noto_Sans_Mono({
  variable: "--font-noto-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const notoSerifJp = Noto_Serif_JP({
  variable: "--font-noto-serif-jp",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kakomi · Wall Go online",
  description: "Kakomi — play Wall Go online. Move stones, build walls, claim territory.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${notoSans.variable} ${notoMono.variable} ${notoSerifJp.variable} antialiased`}
      >
        <ClarityScript />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
