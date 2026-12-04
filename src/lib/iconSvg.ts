// Dessin de l'icône (même que src/app/icon.svg) — partagé par l'icône iPhone et les icônes de l'app installée.
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><radialGradient id="bg" cx="0.5" cy="0.5" r="0.75"><stop offset="0" stop-color="#1c0a24"/><stop offset="1" stop-color="#040406"/></radialGradient></defs>
<rect width="64" height="64" fill="url(#bg)"/>
<g fill="none" stroke="#2ef2ff" stroke-width="4.2" stroke-linecap="square"><path d="M23 10H54V54H10V23"/><path d="M45 34V19H19V45H34"/></g>
<line x1="9" y1="9" x2="30" y2="30" stroke="#ff2b5a" stroke-width="2.6" stroke-linecap="round"/>
<circle cx="32" cy="32" r="5" fill="#3dff7a"/><circle cx="32" cy="32" r="2" fill="#eafff0"/>
</svg>`;

export const iconDataUrl = () => `data:image/svg+xml;base64,${Buffer.from(ICON_SVG).toString("base64")}`;
