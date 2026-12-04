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
          <li>⤒ <b>SAUT</b> : sauter (par-dessus les lasers bas, les pics, les fausses dalles…)</li>
          <li>◆ <b>RAMASSER</b> : bouton qui apparaît près d&apos;un objet · touche l&apos;icône d&apos;un objet pour l&apos;utiliser</li>
          <li>🔦 lampe torche · 🗺️ grande carte · ⏸ pause · ❓ aide</li>
          <li>📱 Joue en <b>mode paysage</b> avec le son activé 🔊 · ⛶ plein écran (sur iPhone : ajoute le jeu à l&apos;écran d&apos;accueil)</li>
        </ul>
      ) : (
        <ul>
          <li><kbd>↑</kbd><kbd>↓</kbd> ou <kbd>Z</kbd><kbd>S</kbd> avancer / reculer</li>
          <li><kbd>←</kbd><kbd>→</kbd> tourner · <kbd>Q</kbd><kbd>D</kbd> pas de côté</li>
          <li>🖱 souris : regarder · <kbd>Shift</kbd> courir · <kbd>Espace</kbd> sauter</li>
          <li><kbd>Clic</kbd> ou <kbd>E</kbd> près d&apos;une porte : l&apos;ouvrir</li>
          <li><kbd>F</kbd> ramasser un objet (sinon lampe) · <kbd>L</kbd> lampe torche · <kbd>Clic</kbd> tirer</li>
          <li><kbd>1</kbd> IEM · <kbd>2</kbd> flash UV · <kbd>3</kbd> leurre · <kbd>4</kbd> kit de désamorçage</li>
          <li><kbd>M</kbd> grande carte · <kbd>H</kbd> aide · <kbd>Échap</kbd> pause</li>
          <li><kbd>G</kbd> plein écran · <kbd>O</kbd> paramètres · <kbd>N</kbd> couper / remettre le son</li>
        </ul>
      )}
      <h3>🎯 But</h3>
      <p>Atteins la <b className="green">★ SORTIE</b> (tout en bas à droite du labyrinthe) avant la fin du chrono. Ta vie ❤ ne baisse qu&apos;à cause des robots, des fantômes et des pièges.</p>
      <h3>🚪 Portes</h3>
      <p>
        <b>Ouvrir une porte ne te punit jamais.</b> Leur look ne dit rien de ce qu&apos;elles cachent : objet (🔦 lampe, 🔫 pistolet, 🛡️ bouclier), 💚 vie, ⏱️ temps, 🎒 ravitaillement, 👁 carte
        révélée, 🌀 portail (toujours en avant), 🙃 tête en bas… <b>Les effets changent chaque minute.</b>
      </p>
      <h3>🎒 Objets</h3>
      <p>
        📡 <b>IEM</b> paralyse les robots et coupe les pièges électroniques · ✨ <b>flash UV</b> bannit les fantômes et aveugle robots et caméras · 🔔 <b>leurre</b> attire robots et fantômes, et
        déclenche mines et fausses dalles · 🧰 <b>kit</b> désamorce la plupart des pièges · 🗝️ <b>carte</b> ouvre les portes 🔒 · 🔫 le laser détruit mines et caméras.
      </p>
      <h3>⚠️ Pièges</h3>
      <p>
        Ils préviennent toujours (clignotement, sifflement, grincement, bip) et ne blessent jamais à travers un mur. Pics rétractables, grilles laser (bas = <b>saute</b>, à la taille = attends la
        coupure), sol électrifié (reste sur une dalle éteinte), bouches et colonnes de feu, écraseurs, mines de proximité (cours !), lasers rotatifs, fausses dalles fissurées, caméras-sentinelles,
        fils d&apos;alarme. Ils apparaissent sur la carte une fois repérés.
      </p>
      {!compact && (
        <>
          <h3>🔒 Portes spéciales</h3>
          <p>Quelques portes ont un verrou : ouvre quand le voyant passe au <b>vert</b> (code rythmique : 3 fois de suite), ou trouve une carte d&apos;accès. Un raté ne coûte rien : réessaie.</p>
          <h3>🎲 Chaque partie est différente</h3>
          <p>Le labyrinthe reste le même, mais objets, pièges, verrous, patrouilles et événements changent à chaque partie (code affiché au départ). La carte ne montre que ce que tu as exploré.</p>
          <h3>🟪 Dalles « ? » (Moyen & Difficile)</h3>
          <p>Marcher dessus déclenche une surprise : ⚡ −vie, 💸 −points, ⌛ −temps… ou 🛡️ bouclier, 🔫 laser, 💚 soin.</p>
          <h3>🤖 Robots & 👻 fantômes</h3>
          <p>
            Les robots te tirent des lasers visibles : esquive, ou abats-les (3–4 tirs). Les murs <b>fissurés</b> explosent au laser (raccourcis) ; un mur solide coûte 5 s. En Difficile, les{" "}
            <b>fantômes</b> traversent les murs : braque ta lampe 🔦 sur eux pour les chasser.
          </p>
          <h3>⭐ Séquences secrètes</h3>
          <p>
            Ouvre les portes dans un certain ordre pour un bonus : <b>2 portes du même type</b> d&apos;affilée (la carte révèle les pièges) · <b>4 poignées différentes</b> (vie pleine + 45 s) · <b>4 portes en 20 s</b> (tir rapide + points ×2).
          </p>
        </>
      )}
    </div>
  );
}
