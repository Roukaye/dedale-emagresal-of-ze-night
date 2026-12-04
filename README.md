<div align="center">

<img src="src/app/icon.svg" width="96" alt="Logo DÉDALE">

# DÉDALE — emagresal of ze night

Un labyrinthe 3D de laser game à la première personne : cours, saute, esquive les pièges et trouve la sortie avant la fin du chrono.

Défi « Dédale emagresal of ze night » — Laser Game Evolution — Nuit de l'Info 2026

**[Jouer en ligne : dedale-emagresal-of-ze-night.vercel.app](https://dedale-emagresal-of-ze-night.vercel.app)**

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![three.js](https://img.shields.io/badge/three.js-0.187-049ef4?logo=threedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-classements-3ecf8e?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-en%20ligne-000?logo=vercel)

<img src="docs/rapport/shot-facile.jpg" width="32%" alt="Niveau Facile">
<img src="docs/rapport/shot-pieges.jpg" width="32%" alt="Pièges">
<img src="docs/rapport/shot-difficile.jpg" width="32%" alt="Niveau Difficile">

</div>

## Sommaire

- [Le jeu](#le-jeu)
- [Jouer](#jouer)
- [Comment jouer](#comment-jouer)
- [Les trois niveaux](#niveaux)
- [Ce que nous avons réalisé](#realisations)
- [Réponse au cahier des charges](#cahier-des-charges)
- [Architecture du code](#architecture)
- [Lancer le projet en local](#local)

<a id="le-jeu"></a>
## Le jeu

Lampe torche et pistolet laser en main, tu es lâché dans un labyrinthe plongé dans la nuit. Derrière chaque porte se cache un effet qui change toutes les minutes. Ouvrir une porte ne punit jamais : le danger vient de dix types de pièges, des robots qui patrouillent et tirent au laser, et des fantômes en mode Difficile. Chaque piège prévient avant de frapper ; on le passe au timing, en sautant, ou avec les outils ramassés en route (IEM, flash UV, leurre, kit de désamorçage).

- **Portes** : lampe, pistolet, soin, bouclier, temps bonus, portail, gravité inversée, carte révélée.
- **Pièges** : pics rétractables, grilles laser, sol électrifié, jets de feu, écraseurs, mines, laser rotatif, fausses dalles, caméras-sentinelles, fils d'alarme.
- **Laser** : abat les robots, détruit mines et caméras, et ouvre des raccourcis dans les murs fissurés.

<a id="jouer"></a>
## Jouer

Le jeu se lance directement depuis le lien, sans installation, sur ordinateur (souris et clavier) comme sur téléphone ou tablette (commandes tactiles, en mode paysage) :

https://dedale-emagresal-of-ze-night.vercel.app

Pour la meilleure expérience sur téléphone, ajoute le jeu à l'écran d'accueil : il s'ouvre alors en plein écran, comme une vraie application.

- iPhone : bouton Partager, puis « Sur l'écran d'accueil ».
- Android : menu du navigateur, puis « Installer l'application ».

<a id="comment-jouer"></a>
## Comment jouer

Ce guide est aussi intégré au jeu : onglet « Comment jouer » du menu, ou touche H pendant la partie.

### But

Atteindre la sortie (en bas à droite du labyrinthe) avant la fin du chrono. La vie ne baisse qu'à cause des robots, des fantômes et des pièges. Quand le temps presse, une alarme sonne et l'écran pulse en rouge.

### Ordinateur

| Action | Touches |
|---|---|
| Avancer / reculer | <kbd>↑</kbd> <kbd>↓</kbd> ou <kbd>Z</kbd> <kbd>S</kbd> (<kbd>W</kbd> <kbd>S</kbd>) |
| Tourner / pas de côté | <kbd>←</kbd> <kbd>→</kbd> / <kbd>Q</kbd> <kbd>D</kbd> (<kbd>A</kbd> <kbd>D</kbd>) |
| Regarder, courir, sauter | souris, <kbd>Shift</kbd>, <kbd>Espace</kbd> |
| Ouvrir une porte | <kbd>Clic</kbd> ou <kbd>E</kbd> près de la porte |
| Tirer au laser | <kbd>Clic</kbd> |
| Ramasser un objet / lampe torche | <kbd>F</kbd> / <kbd>L</kbd> |
| Utiliser un objet | <kbd>1</kbd> IEM, <kbd>2</kbd> flash UV, <kbd>3</kbd> leurre, <kbd>4</kbd> kit |
| Grande carte, aide, pause | <kbd>M</kbd>, <kbd>H</kbd>, <kbd>Échap</kbd> ou <kbd>P</kbd> |
| Plein écran, paramètres, son | <kbd>G</kbd>, <kbd>O</kbd>, <kbd>N</kbd> |

### Téléphone et tablette

- Pouce gauche : se déplacer (pousser à fond pour courir).
- Glisser sur la moitié droite : regarder autour de soi.
- Bouton d'action : ouvrir la porte en face, sinon tirer (maintenir pour une rafale).
- Boutons dédiés pour sauter, ramasser, la lampe, la carte, la pause et l'aide.

### Portes

Leur apparence ne révèle pas ce qu'elles cachent : un objet (lampe, pistolet, bouclier), de la vie, du temps, un ravitaillement, la carte révélée, un portail, la gravité inversée. Certaines sont verrouillées (timing, rythme, carte d'accès) ; un essai raté ne coûte rien.

Trois séquences secrètes déclenchent un bonus : deux portes du même type d'affilée, quatre poignées différentes, ou quatre portes en vingt secondes.

### Pièges et objets

Les pièges préviennent toujours (clignotement, sifflement, bip) et ne blessent jamais à travers un mur. Une grille laser basse se saute, un sol électrifié se traverse par les dalles éteintes, une mine se fuit en courant. Chaque piège apparaît sur la carte une fois repéré.

| Objet | Effet |
|---|---|
| IEM | Paralyse les robots et coupe les pièges électroniques |
| Flash UV | Bannit les fantômes, aveugle robots et caméras |
| Leurre | Attire robots et fantômes, déclenche mines et fausses dalles |
| Kit de désamorçage | Désamorce la plupart des pièges |
| Carte d'accès | Ouvre les portes verrouillées |
| Laser | Abat les robots, détruit mines et caméras, fait sauter les murs fissurés (un mur solide coûte 5 s) |

<a id="niveaux"></a>
## Les trois niveaux

| | Facile | Moyen | Difficile |
|---|---|---|---|
| Labyrinthe | 25×25 | 31×31 | 35×35 |
| Chrono | 7:00 | 6:30 | 6:00 |
| Robots | 2 | 5 | 7, blindés |
| Pièges | simples, longs avertissements | combinés | séquences complexes |
| Particularités | flèches d'aide au sol | dalles « ? » piège ou bonus | fantômes, presque noir |
| Score | ×1 | ×1,5 | ×2,2 |

Chaque niveau a son propre labyrinthe, fixe et toujours faisable dans le temps imparti. Ce qui change d'une partie à l'autre est tiré d'un code de partie : thème des pièges, objets, verrous, patrouilles et événements.

<a id="realisations"></a>
## Ce que nous avons réalisé

- Un vrai jeu 3D dans le navigateur, avec un rendu cinématographique : brouillard, bloom, grain, lampe torche aux ombres réelles, lumières qui vacillent.
- Trois niveaux, chacun avec son propre labyrinthe et son ambiance.
- Des parties toutes différentes grâce à un code de partie.
- Des comptes par pseudo et des classements en ligne : top 7 par niveau et classement global.
- Une aide intégrée, des paramètres, une carte et des raccourcis clavier.
- Des sons et graphismes générés par le code, donc libres de droits.
- Une application installable qui s'ouvre en plein écran sur téléphone.

<a id="cahier-des-charges"></a>
## Réponse au cahier des charges

| Demandé par le défi | Dans DÉDALE |
|---|---|
| Labyrinthe 2D ou 3D | 3D à la première personne, trois labyrinthes fixes |
| Portes à effets (points, objets, effets, perte de contrôle) | Effets cachés : objets, vie, temps, portail, gravité inversée |
| Effets qui changent avec le temps, apparence trompeuse | Les effets changent chaque minute ; l'apparence ne révèle rien |
| Séquence de portes à effet spécial | Trois séquences secrètes |
| Tirer sur les murs destructibles | Murs fissurés : raccourcis ; mur solide : −5 s |
| Contre la montre | Chrono, alarme et écran rouge en fin de partie |
| Pseudo et classements côté serveur | Comptes par pseudo, API Next.js + Supabase, top 7 et classement global |
| Bots qui tirent (optionnel) | Robots qui patrouillent et tirent des lasers visibles |
| Beauté et musique libre de droits | Rendu cinématographique, sons et musiques générés par le code |

<a id="architecture"></a>
## Architecture du code

Next.js (App Router) pour l'interface et l'API, three.js en mode impératif pour le moteur 3D (chargé côté client uniquement), Supabase pour les comptes et les scores.

```
dedale-3d/
├── src/
│   ├── app/                     Next.js : pages, API, icônes, manifeste PWA
│   │   ├── page.tsx             point d'entrée (charge le jeu côté client)
│   │   ├── layout.tsx           métadonnées, mode application plein écran
│   │   ├── manifest.ts          manifeste PWA (installable)
│   │   ├── icon.svg, apple-icon.tsx, pwa-icon/[size]/   icônes
│   │   └── api/
│   │       ├── login/           comptes par pseudo (création ou reconnexion)
│   │       ├── scores/          enregistrement des scores et classements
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
│   │   ├── config.ts            constantes (temps, vitesses, dégâts, points)
│   │   ├── difficulty.ts        les trois niveaux
│   │   ├── level.ts             labyrinthes fixes (graine par niveau), portes, dalles
│   │   ├── run.ts               code de partie : objets, pièges, verrous, événements
│   │   ├── encounters.ts        thèmes et séquences de pièges
│   │   ├── trapbase.ts          machine à états commune des pièges
│   │   ├── floortraps.ts        les dix pièges
│   │   ├── traps.ts, hazards.ts pièges de portes, dalles « ? », fantômes
│   │   ├── doors.ts, doorlocks.ts, effects.ts   portes, verrous, effets, séquences
│   │   ├── robots.ts            robots (pathfinding BFS) et tirs laser
│   │   ├── items.ts             objets ramassables
│   │   ├── hands.ts             mains, lampe et pistolet (vue à la première personne)
│   │   ├── world.ts, merge.ts   murs, sols, éclairage, fusion de géométries
│   │   ├── textures.ts          textures procédurales
│   │   ├── fx.ts                post-traitement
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

- **Rendu** : `RenderPass`, puis les mains dans une scène séparée (elles ne traversent jamais les murs), `UnrealBloomPass`, un shader de grain et de vignette, et `OutputPass`.
- **Éclairage** : quelques lumières réattribuées aux lampes les plus proches du joueur, et une lampe torche (`SpotLight`) avec ombres.
- **Performance** : géométries fusionnées pour réduire le nombre d'appels de dessin.
- **Pièges** : machine à états `IDLE → WARNING → ACTIVE → COOLDOWN → RESETTING` (ou `DISABLED`), un seul coup par activation, aucun dégât à travers un mur.
- **Génération déterministe** : labyrinthe fixe par niveau ; le reste découle du code de partie, avec des règles d'équité (aucun piège près du départ, de la sortie ou des portes).
- **Serveur** : la clé Supabase reste côté serveur, dans les routes API ; sans base configurée, un fichier JSON local prend le relais.

<a id="local"></a>
## Lancer le projet en local

Prérequis : Node.js 20 ou plus récent.

```bash
git clone https://github.com/Roukaye/dedale-emagresal-of-ze-night.git
cd dedale-emagresal-of-ze-night
npm install
npm run dev          # http://localhost:3000
```

Autres commandes : `npm run build` (version de production) et `npm run typecheck` (vérification TypeScript).

Pour les classements en ligne (optionnel), créer les tables avec `supabase/schema.sql`, puis définir côté serveur :

```
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Sans ces variables, les scores sont enregistrés dans un fichier JSON local. L'état de la base se vérifie sur `/api/health`.

## À vous de jouer

Nous serions ravis que vous releviez le défi : choisissez votre niveau, entrez un pseudo et tentez de sortir du Dédale avant la fin du chrono. Saurez-vous battre nos records ?

**[dedale-emagresal-of-ze-night.vercel.app](https://dedale-emagresal-of-ze-night.vercel.app)**
