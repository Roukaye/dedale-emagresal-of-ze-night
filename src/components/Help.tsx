"use client";
// ❓ Aide : commandes (clavier/souris OU écran tactile) + objets + portes + dalles + séquences secrètes.
// Dans le menu : version complète. En jeu : bouton ❓ (ou touche H) → version courte.

export function HelpList({ compact = false, touch = false }: { compact?: boolean; touch?: boolean }) {
  return (
    <div className={`help ${compact ? "compact" : ""}`}>
      <h3>{touch ? "📱 Commandes tactiles" : "🎮 Commandes"}</h3>
      {touch ? (
        <ul>
          <li>🕹️ <b>Pouce gauche</b> (moitié gauche de l&apos;écran) : se déplacer — pousse à fond pour courir</li>
          <li>👆 <b>Glisser à droite</b> : regarder autour de toi</li>
          <li>✋ <b>Bouton action</b> : ouvrir la porte devant toi · sinon 🔫 tirer (maintiens pour rafale)</li>
          <li>🔦 lampe torche · 🗺️ grande carte · ⏸ pause · ❓ aide</li>
          <li>📱 Joue en <b>mode paysage</b> avec le son activé 🔊</li>
        </ul>
      ) : (
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd> ou <kbd>Z</kbd><kbd>S</kbd> avancer / reculer</li>
          <li><kbd>←</kbd><kbd>→</kbd> tourner · <kbd>Q</kbd><kbd>D</kbd> pas de côté</li>
          <li>🖱 souris : regarder · <kbd>Shift</kbd> courir</li>
          <li><kbd>Clic</kbd> ou <kbd>E</kbd> près d&apos;une porte : l&apos;ouvrir</li>
          <li><kbd>F</kbd> lampe torche · <kbd>Clic</kbd> tirer au laser</li>
          <li><kbd>M</kbd> grande carte · <kbd>H</kbd> aide · <kbd>Échap</kbd> pause</li>
        </ul>
      )}
      <h3>🎯 But</h3>
      <p>Atteins la <b className="green">★ SORTIE</b> (en bas à droite de la carte) avant la fin du chrono. Ta vie ❤ ne doit pas tomber à zéro.</p>
      <h3>🚪 Portes</h3>
      <p>
        Leur look ne dit rien : objet (🔦 lampe, 🔫 pistolet, 🛡️ bouclier), 💚 vie, ⏱️ temps… ou piège (🔥 feu, ⚠️ pics, 🤖 robot), 🌀 portail (en avant ou en arrière !), 🙃 tête en
        bas, 🔀 commandes inversées. <b>Les effets changent chaque minute.</b>
      </p>
      {!compact && (
        <>
          <h3>🟪 Dalles « ? » (Moyen & Difficile)</h3>
          <p>Marcher dessus déclenche une surprise : ⚡ −vie, 💸 −points, ⌛ −temps… ou 🛡️ bouclier, 🔫 laser, 💚 soin.</p>
          <h3>🤖 Robots & 👻 fantômes</h3>
          <p>
            Les robots te tirent des lasers visibles : esquive, ou abats-les (3–4 tirs). Les murs <b>fissurés</b> explosent au laser (raccourcis) ; un mur solide coûte 5 s. En Difficile, les{" "}
            <b>fantômes</b> traversent les murs : braque ta lampe 🔦 sur eux pour les chasser.
          </p>
          <h3>⭐ Séquences secrètes</h3>
          <p>
            Ouvre les portes dans un certain ordre pour un bonus : <b>2 portes du même type</b> d&apos;affilée (la carte révèle les bonnes portes) · <b>4 poignées différentes</b> (vie pleine + 45 s) · <b>4 portes en 20 s</b> (tir rapide + points ×2).
          </p>
        </>
      )}
    </div>
  );
}
