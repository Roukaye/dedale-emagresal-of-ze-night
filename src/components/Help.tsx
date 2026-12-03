"use client";
// ❓ Aide : commandes + objets + portes. Affichée dans le menu et en permanence en jeu (touche H).

export function HelpList({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`help ${compact ? "compact" : ""}`}>
      {!compact && <h3>🎮 Commandes</h3>}
      <ul>
        <li><kbd>↑</kbd><kbd>↓</kbd> ou <kbd>Z</kbd><kbd>S</kbd> avancer / reculer</li>
        <li><kbd>←</kbd><kbd>→</kbd> tourner · <kbd>Q</kbd><kbd>D</kbd> pas de côté</li>
        <li>🖱 souris : regarder · <kbd>Shift</kbd> courir</li>
        <li><kbd>Clic</kbd> ou <kbd>E</kbd> près d&apos;une porte : l&apos;ouvrir</li>
        <li><kbd>F</kbd> lampe torche (si tu l&apos;as)</li>
        <li><kbd>Clic</kbd> tirer au laser (si tu as le pistolet)</li>
        <li><kbd>M</kbd> grande carte · <kbd>H</kbd> aide · <kbd>Échap</kbd> pause</li>
      </ul>
      {!compact && (
        <>
          <h3>🚪 Les portes</h3>
          <p>Leur couleur ne dit rien : une porte peut donner un <b>objet</b> (lampe, pistolet, bouclier), de la <b>vie</b> ou du <b>temps</b>… ou cacher un <b>piège</b> (feu, pics, robot), un <b>portail</b>, un <b>monde à l&apos;envers</b> ou des <b>commandes inversées</b>. Leurs effets changent chaque minute !</p>
          <h3>🔫 Laser</h3>
          <p>Les murs <b>fissurés</b> se détruisent : raccourcis ! Un mur solide te coûte 5 s. Les <b>robots</b> te tirent dessus : 3 tirs pour les abattre.</p>
          <h3>⭐ Combos secrets</h3>
          <p>Certaines séquences de portes déclenchent un bonus. À toi de les trouver…</p>
        </>
      )}
    </div>
  );
}
