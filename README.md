<div align="center">

<img src="src/app/icon.svg" width="96" alt="Logo DÉDALE">

# DÉDALE — emagresal of ze night

**Un labyrinthe 3D de laser game à la première personne : cours, saute, esquive les pièges et trouve la sortie avant la fin du chrono.**

Défi « Dédale emagresal of ze night » · **Laser Game Evolution** · **Nuit de l'Info 2026**

### [▶ Jouer maintenant : dedale-emagresal-of-ze-night.vercel.app](https://dedale-emagresal-of-ze-night.vercel.app)

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![three.js](https://img.shields.io/badge/three.js-0.187-049ef4?logo=threedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-classements-3ecf8e?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-en%20ligne-000?logo=vercel)

<img src="docs/rapport/shot-facile.jpg" width="32%" alt="Niveau Facile">
<img src="docs/rapport/shot-pieges.jpg" width="32%" alt="Pièges">
<img src="docs/rapport/shot-difficile.jpg" width="32%" alt="Niveau Difficile">

</div>

---

## Sommaire

- [Le jeu](#le-jeu)
- [Jouer en un clic](#jouer)
- [Comment jouer](#comment-jouer)
- [Les trois niveaux](#niveaux)
- [Ce que nous avons réalisé](#realisations)
- [Réponse au cahier des charges](#cahier-des-charges)
- [Architecture du code](#architecture)
- [Lancer le projet en local](#local)

---

<a id="le-jeu"></a>
## 🌙 Le jeu

Lampe torche et pistolet laser en main, tu es lâché dans un labyrinthe plongé dans la nuit. Derrière chaque porte se cache un effet **qui change toutes les minutes**. **Ouvrir une porte ne punit jamais** : le danger vient de **dix types de pièges**, des **robots** qui patrouillent et tirent au laser, et des **fantômes** en mode Difficile. Chaque piège prévient avant de frapper ; on le passe au timing, en sautant, ou avec les outils ramassés en route (**IEM, flash UV, leurre, kit de désamorçage**).

<details>
<summary><b>En détail</b></summary>

- **Portes** : lampe, pistolet, soin, bouclier, temps bonus, portail, gravité inversée, carte révélée…
- **Pièges** : pics rétractables, grilles laser, sol électrifié, jets de feu, écraseurs, mines, laser rotatif, fausses dalles, caméras-sentinelles, fils d'alarme.
- **Laser** : abat les robots, détruit mines et caméras, et ouvre des raccourcis dans les murs fissurés.

</details>

---

<a id="jouer"></a>
## 🔗 Jouer en un clic

👉 **https://dedale-emagresal-of-ze-night.vercel.app**

Directement depuis ce lien, sur ordinateur ou téléphone. Pour la meilleure expérience, ajoute le jeu à l'écran d'accueil du téléphone : il s'ouvre en plein écran, comme une vraie appli.

- Rien à installer : le jeu se lance directement dans le navigateur.
- **Ordinateur** : souris et clavier.
- **Téléphone ou tablette** : commandes tactiles, en mode paysage, avec le son.
- **Meilleure expérience sur téléphone** : ajoute le jeu à ton écran d'accueil. Il s'ouvre alors en plein écran, comme une vraie appli.
  - iPhone : bouton Partager, puis « Sur l'écran d'accueil ».
  - Android : menu, puis « Installer l'application ».

---

<a id="comment-jouer"></a>
## 🎮 Comment jouer

> Le même guide est intégré au jeu : onglet **« Comment jouer »** du menu, ou bouton **❓** (touche **H**) pendant la partie.

### 🎯 But
Atteins la **★ SORTIE** (en bas à droite du labyrinthe) avant la fin du chrono. Ta vie ❤ ne baisse qu'à cause des robots, des fantômes et des pièges. Quand le temps presse, une alarme sonne et l'écran pulse en rouge.

### ⌨️ Ordinateur

| Action | Touches |
|---|---|
| Avancer / reculer | <kbd>↑</kbd> <kbd>↓</kbd> ou <kbd>Z</kbd> <kbd>S</kbd> (<kbd>W</kbd> <kbd>S</kbd>) |
| Tourner · pas de côté | <kbd>←</kbd> <kbd>→</kbd> · <kbd>Q</kbd> <kbd>D</kbd> (<kbd>A</kbd> <kbd>D</kbd>) |
| Regarder · courir · sauter | Souris · <kbd>Shift</kbd> · <kbd>Espace</kbd> |
| Ouvrir une porte | <kbd>Clic</kbd> ou <kbd>E</kbd> près de la porte |
| Tirer au laser | <kbd>Clic</kbd> |
| Ramasser un objet · lampe torche | <kbd>F</kbd> · <kbd>L</kbd> |
| Utiliser un objet | <kbd>1</kbd> IEM · <kbd>2</kbd> flash UV · <kbd>3</kbd> leurre · <kbd>4</kbd> kit |
| Grande carte · aide · pause | <kbd>M</kbd> · <kbd>H</kbd> · <kbd>Échap</kbd> / <kbd>P</kbd> |
| Plein écran · paramètres · son | <kbd>G</kbd> · <kbd>O</kbd> · <kbd>N</kbd> |

### 📱 Téléphone et tablette

- 🕹️ **Pouce gauche** : se déplacer (pousse à fond pour courir).
- 👆 **Glisser à droite** : regarder autour de toi.
- ✋ **Action** : ouvrir la porte devant toi, sinon tirer (maintiens pour une rafale).
- ⤒ **SAUT** · ◆ **RAMASSER** · 🔦 lampe · 🗺️ carte · ⏸ pause · ❓ aide.

### 🚪 Portes
Leur look ne dit rien de ce qu'elles cachent : objet (🔦 lampe, 🔫 pistolet, 🛡️ bouclier), 💚 vie, ⏱️ temps, 🎒 ravitaillement, 👁 carte révélée, 🌀 portail, 🙃 tête en bas… Certaines ont un **verrou** (timing, rythme ×3, carte d'accès) : un raté ne coûte rien.

**Séquences secrètes** : 2 portes du même type d'affilée, 4 poignées différentes, ou 4 portes en 20 secondes déclenchent un bonus spécial.

### ⚠️ Pièges et objets
Les pièges préviennent toujours (clignotement, sifflement, bip) et ne blessent jamais à travers un mur. Grille laser basse : **saute**. Sol électrifié : reste sur une dalle éteinte. Mine : **cours**. Ils apparaissent sur la carte une fois repérés.

| Objet | Effet |
|---|---|
| 📡 IEM | Paralyse les robots et coupe les pièges électroniques |
| ✨ Flash UV | Bannit les fantômes, aveugle robots et caméras |
| 🔔 Leurre | Attire robots et fantômes, déclenche mines et fausses dalles |
| 🧰 Kit | Désamorce la plupart des pièges |
| 🗝️ Carte d'accès | Ouvre les portes verrouillées |
| 🔫 Laser | Abat les robots, détruit mines et caméras, fait sauter les murs fissurés (un mur solide coûte 5 s) |

---

<a id="niveaux"></a>
## 🧭 Les trois niveaux

| | 🟢 Facile | 🟠 Moyen | 🔴 Difficile |
|---|---|---|---|
| Labyrinthe | 25×25 | 31×31 | 35×35 |
| Chrono | 7:00 | 6:30 | 6:00 |
| Robots | 2 | 5 | 7 blindés |
| Pièges | simples, longs avertissements | combinés | séquences complexes |
| Extras | flèches d'aide au sol | dalles « ? » piège/bonus | 👻 fantômes, presque noir |
| Score | ×1 | ×1,5 | ×2,2 |

Chaque niveau a **son labyrinthe fixe**, toujours le même, et toujours faisable dans le temps imparti. Ce qui change à chaque partie, c'est un **code de partie** qui tire le thème des pièges, les objets, les verrous, les patrouilles et les événements.

---

<a id="realisations"></a>
## ✨ Ce que nous avons réalisé

- **Un vrai jeu 3D dans le navigateur**, avec un rendu cinématographique (brouillard, bloom, grain, lampe torche aux ombres réelles, lumières qui vacillent).
- **Trois niveaux**, chacun avec son propre labyrinthe et son ambiance.
- **Des parties toutes différentes** grâce à un code de partie.
- **Des comptes par pseudo et des classements en ligne** (Top 7 par niveau et classement global).
- **Une aide intégrée, des paramètres, une carte et des raccourcis clavier.**
- **Des sons et graphismes générés par le code**, libres de droits.
- En bonus : une **application installable** qui s'ouvre en plein écran sur téléphone.

---

<a id="cahier-des-charges"></a>
## ✅ Réponse au cahier des charges

| Demandé par le défi | Dans DÉDALE |
|---|---|
| Labyrinthe 2D ou 3D | 3D à la première personne, trois labyrinthes fixes |
| Portes à effets (points, objets, effets, perte de contrôle) | Portes à effets cachés : objets, vie, temps, portail, gravité inversée… |
| Effets qui changent avec le temps, apparence trompeuse | Les effets changent chaque minute ; l'apparence ne révèle rien |
| Séquence de portes à effet spécial | 3 séquences secrètes |
| Tirer sur les murs destructibles | Murs fissurés = raccourcis ; mur solide = −5 s |
| Contre la montre | Chrono, alarme et écran rouge en fin de partie |
| Pseudo et classements côté serveur | Comptes par pseudo, API Next.js + Supabase, Top 7 et classement global |
| Bots qui tirent (optionnel) | Robots qui patrouillent et tirent des lasers visibles |
| Beauté et musique libre de droits | Rendu cinématographique, sons et musiques générés par le code |

---

<a id="architecture"></a>
## 🏗️ Architecture du code

Next.js (App Router) pour l'interface et l'API, **three.js en mode impératif** pour le moteur 3D (chargé côté client uniquement), Supabase pour les comptes et les scores.

```
dedale-3d/
├── src/
│   ├── app/                     Next.js : pages, API, icônes, manifeste PWA
│   │   ├── page.tsx             point d'entrée (charge le jeu côté client)
│   │   ├── layout.tsx           métadonnées, mode appli plein écran
│   │   ├── manifest.ts          manifeste PWA (installable)
│   │   ├── icon.svg · apple-icon.tsx · pwa-icon/[size]/   icônes générées
│   │   └── api/
│   │       ├── login/           comptes par pseudo (création ou reconnexion)
│   │       ├── scores/          enregistrement des scores + classements
│   │       ├── players/[id]/    résultats et records d'un joueur
│   │       └── health/          état de la base de données
│   │
│   ├── components/              interface React
│   │   ├── GameShell.tsx        menu, connexion, pause, paramètres, fin de partie
│   │   ├── Hud.tsx              chrono, vie, objets, boutons
│   │   ├── Help.tsx             guide « Comment jouer » intégré
│   │   ├── Leaderboard.tsx      classements
│   │   └── TouchControls.tsx    commandes tactiles
│   │
│   ├── game/                    moteur du jeu (three.js)
│   │   ├── engine.ts            boucle, déplacements, collisions, saut, tirs
│   │   ├── config.ts            toutes les constantes (temps, vitesses, dégâts, points)
│   │   ├── difficulty.ts        les trois niveaux
│   │   ├── level.ts             labyrinthes fixes (graine par niveau), portes, dalles
│   │   ├── run.ts               code de partie : objets, pièges, verrous, événements
│   │   ├── encounters.ts        thèmes et séquences de pièges
│   │   ├── trapbase.ts          machine à états commune des pièges
│   │   ├── floortraps.ts        les 10 pièges
│   │   ├── traps.ts · hazards.ts  pièges de portes, dalles « ? », fantômes
│   │   ├── doors.ts · doorlocks.ts · effects.ts   portes, verrous, effets, séquences
│   │   ├── robots.ts            robots (pathfinding BFS) et tirs laser
│   │   ├── items.ts             objets ramassables
│   │   ├── hands.ts             mains, lampe et pistolet (vue à la première personne)
│   │   ├── world.ts · merge.ts  murs, sols, éclairage, fusion de géométries
│   │   ├── textures.ts          textures procédurales
│   │   ├── fx.ts                post-traitement cinématographique
│   │   ├── audio.ts             sons et musiques (Web Audio)
│   │   └── minimap.ts           carte et brouillard de guerre
│   │
│   └── lib/
│       ├── db.ts                accès Supabase (REST) ou fichier JSON local
│       └── iconSvg.ts           logo partagé par les icônes
│
├── supabase/schema.sql          tables players et scores, vue des classements
└── docs/rapport/                rapport d'une page (PDF), captures, description
```

### Points techniques

- **Rendu** : `RenderPass` → mains (scène séparée, pour ne jamais traverser les murs) → `UnrealBloom` → shader cinéma (grain, vignette, rouge) → `OutputPass`.
- **Éclairage** : un petit groupe de lumières attribuées aux lampes les plus proches, et une lampe torche (`SpotLight`) avec ombres.
- **Performance** : géométries fusionnées pour réduire les appels de dessin.
- **Pièges** : machine à états `IDLE → WARNING → ACTIVE → COOLDOWN → RESETTING` (ou `DISABLED`), un seul coup par activation, jamais à travers un mur.
- **Génération déterministe** : labyrinthe fixe par niveau ; tout le reste vient du code de partie, avec des règles d'équité (pas de piège près du départ, de la sortie ou des portes).
- **Serveur** : la clé Supabase reste côté serveur (routes API) ; sans base configurée, un fichier JSON local prend le relais.

---

<a id="local"></a>
## 💻 Lancer le projet en local

Prérequis : **Node.js 20+**.

```bash
git clone https://github.com/Roukaye/dedale-emagresal-of-ze-night.git
cd dedale-emagresal-of-ze-night
npm install
npm run dev          # http://localhost:3000
```

Autres commandes : `npm run build` (version de production), `npm run typecheck` (vérification TypeScript).

**Classements en ligne (optionnel)** : crée les tables avec `supabase/schema.sql`, puis définis côté serveur :

```
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Sans ces variables, les scores sont enregistrés dans un fichier JSON local. Vérification : `/api/health`.

---

<div align="center">

## 🏁 À vous de jouer

Nous serions ravis que vous releviez le défi : choisissez votre niveau, entrez un pseudo et tentez de sortir du Dédale avant la fin du chrono.<br>
**Saurez-vous battre nos records ?**

### [▶ dedale-emagresal-of-ze-night.vercel.app](https://dedale-emagresal-of-ze-night.vercel.app)

Nuit de l'Info 2026 · Défi Laser Game Evolution

</div>
