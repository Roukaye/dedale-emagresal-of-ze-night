import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DÉDALE — emagresal of ze night",
  description: "Labyrinthe 3D d'horreur — Nuit de l'Info 2026 × Laser Game Evolution",
};

export const viewport: Viewport = { themeColor: "#050505" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
