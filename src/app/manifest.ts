// 📲 Manifeste d'application web : une fois ajouté à l'écran d'accueil, le jeu s'ouvre SANS barre du navigateur.
// C'est la seule façon d'avoir un vrai plein écran sur iPhone (Safari n'y autorise pas le plein écran d'une page).
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DÉDALE — emagresal of ze night",
    short_name: "DÉDALE",
    description: "Labyrinthe 3D de laser game — Nuit de l'Info 2026 × Laser Game Evolution",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    background_color: "#050505",
    theme_color: "#050505",
    lang: "fr",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
