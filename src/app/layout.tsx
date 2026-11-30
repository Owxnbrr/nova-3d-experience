import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const title = "NOVA Studio One — expérience 3D";
const description =
  "Un casque conceptuel modélisé en code et raconté au scroll : vue éclatée, son binaural généré en direct, atelier de personnalisation et mini-jeu de rythme. Projet de design et développement (Three.js, React Three Fiber, GSAP).";

// Absolute URLs for the share preview (opengraph-image.png). Vercel fills this in on its own;
// on another host, set NEXT_PUBLIC_SITE_URL to the public address of the site.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title,
  description,
  openGraph: { type: "website", locale: "fr_FR", siteName: "NOVA Studio One", title, description },
  twitter: { card: "summary_large_image", title, description },
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
