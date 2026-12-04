import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DÉDALE — emagresal of ze night",
  description: "Labyrinthe 3D de laser game — Nuit de l'Info 2026 × Laser Game Evolution",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "DÉDALE" },
  // iPhone : ouvert depuis l'écran d'accueil → sans barres de Safari (balise historique, en plus du manifeste)
  other: { "apple-mobile-web-app-capable": "yes" },
};

// mobile : pas de zoom accidentel (pincer / double-tap), plein écran sous l'encoche
export const viewport: Viewport = {
  themeColor: "#050505",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
