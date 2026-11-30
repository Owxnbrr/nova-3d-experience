# NOVA — Expérience web 3D interactive

Démonstrateur créatif fictif : présentation premium d'un casque audio, modélisé entièrement en code
(Three.js / React Three Fiber) et raconté par une timeline cinématique pilotée par le scroll (GSAP ScrollTrigger).
Aucun fichier 3D pour le casque, aucun fichier audio : géométrie, textures et musique sont générées dans le navigateur.

## Démarrage

Prérequis : Node.js 20.9+ et npm.

```bash
npm install
npm run dev        # http://localhost:3000
```

Vérifications et build :

```bash
npm run typecheck
npm run lint
npm run build && npm run start
```

## Parcours

1. **Studio One** — le casque sort de l'obscurité, tourne, une lumière balaie les surfaces, le logo NOVA se révèle lettre par lettre. Le casque se manipule à la souris ou au doigt (glisser).
2. **Design** — la caméra se rapproche, gros plan sur les coussinets, annotations techniques reliées aux pièces.
3. **Technologie** — vue éclatée : coussinet, grille acoustique, transducteur, coque, plaque et vis se séparent le long de leur axe, la caméra tourne autour en trois-quarts, puis tout se réassemble.
4. **Immersion** — casque centré, halo pulsé, ondes lumineuses, sol de points qui réagit au passage de la souris. Le bouton « Mode immersion » intensifie les effets.
5. **Son 3D** — une source sonore tourne autour du casque. Musique générative (Web Audio API) spatialisée en binaural (HRTF) : avec un casque, on l'entend passer devant puis derrière soi. Spectre circulaire alimenté par l'analyseur réel.
6. **Atelier** — configurateur : 5 finitions, 3 coussinets, gravure des plaques, support NOVA Dock. Export PNG de la vue et lien partageable qui rouvre la configuration.
7. **Calibrage** — mini-jeu de rythme de 30 secondes : appuyer quand un anneau traverse la cible.
8. **NOVA** — la caméra recule, le halo dévoile la silhouette, le logo apparaît, bouton « Revenir au début ».

Toutes les séquences sont scrubbées : elles fonctionnent à l'identique en montant et en descendant.

## Architecture

```
src/
  app/globals.css                  Direction artistique, responsive, annotations
  app/opengraph-image.png          Aperçu de partage (réseaux sociaux), 1200 × 630
  components/Experience.tsx        Sections, typographie animée, progression, interface
  components/HeadphonesScene.tsx   Canvas, studio (Lightformers), ombres, qualité adaptative
  components/three/
    store.ts                       État mutable partagé (rig caméra/produit/lumières) — aucun setState par frame
    geometry.ts                    Balayages de profils superelliptiques, tours ovales, arceau
    textures.ts                    Textures procédurales (aluminium brossé, cuir, tissu, logo gravé)
    materials.ts                   Matériaux physiques persistants + interpolation des finitions
    Headphones.tsx                 Casque procédural + groupes de la vue éclatée
    Rig.tsx                        Caméra, pose produit, intro, glisser utilisateur, lumières par chapitre
    Annotations.tsx                Étiquettes HTML ancrées sur les pièces, placées sans chevauchement
    Effects.tsx                    Halo, ondes, particules
    WaveField.tsx                  Sol de points déplacé sur le GPU (shader), ondulations
    SoundStage.tsx                 Spectre circulaire et source sonore en orbite
    GameRings.tsx                  Anneaux du mini-jeu (pool d'objets, aucune allocation en jeu)
    NovaDock.tsx                   Support chargé depuis public/models/nova-dock.glb
    GltfHeadphones.tsx             Import optionnel d'un modèle .glb du casque
  components/ui/                   Écran de chargement, panneaux son et jeu, atelier
  lib/scrollTimeline.ts            Keyframes par chapitre → timeline GSAP liée au scroll
  lib/audio.ts                     Moteur audio génératif (pad, kick, plucks, EQ, panner HRTF)
  lib/game.ts                      Machine à états du mini-jeu
tools/blender/nova_stand.py        Génère et exporte le support NOVA Dock (Blender, en ligne de commande)
```

Principe : GSAP anime l'objet `stage.rig` (azimut/élévation/distance caméra, cible, éclatement,
intensités lumineuses, atmosphère). `useFrame` lit ces valeurs à chaque image ; React ne re-rend pas pendant le scroll.
Pour ajuster une séquence, modifier les keyframes de `src/lib/scrollTimeline.ts`.

## Mise en ligne

Le site est entièrement statique : il se déploie tel quel sur Vercel (import du dépôt, aucun réglage).
L'aperçu de partage (`opengraph-image.png`) y prend automatiquement l'adresse publique du site.
Sur un autre hébergeur, définir `NEXT_PUBLIC_SITE_URL` (par exemple `https://nova.example.com`) pour que
LinkedIn et les autres réseaux trouvent l'image.

## Vidéo de présentation

`tools/video/render.mjs` filme le site image par image : l'horloge de la page est virtuelle et avance
d'exactement 1/60 s par image, le script scrolle, fait tourner le casque, change les finitions et grave les
plaques selon un scénario fixe, incruste des titres dans le style du site et assemble le tout avec ffmpeg.
La vidéo est parfaitement fluide quelle que soit la machine.

Prérequis : Google Chrome et ffmpeg (`winget install Gyan.FFmpeg`).

```bash
npm install --prefix tools/video
npm run build && npm run start -- -p 3001     # dans un autre terminal
node tools/video/render.mjs --format portrait  # video/nova-4x5.mp4 (1080 × 1350)
node tools/video/render.mjs --format wide      # video/nova-16x9.mp4 (1920 × 1080)
```

`--stills 5,19,37` produit des images de contrôle au lieu de la vidéo. Le scénario (défilement, titres,
actions) se règle en haut du fichier.

## Modèle .glb personnalisé (optionnel)

1. Exporter le modèle en `.glb` dans `public/models/` (environ 2,6 unités de large, centré, face avant vers +Z).
2. Nommer les objets selon la convention décrite dans `src/components/three/GltfHeadphones.tsx`
   (`shell_`, `metal_`, `leather_`… pour les matériaux ; `pad_l`, `driver_r`, `cushion`… pour la vue éclatée).
3. Créer `.env.local` : `NEXT_PUBLIC_NOVA_MODEL_URL=/models/nova.glb`

Le modèle procédural reste affiché pendant le chargement et en cas d'erreur. N'utiliser que des modèles dont la licence le permet.

## Performances et accessibilité

- Géométries et matériaux créés une fois et partagés ; aucune allocation dans les boucles de rendu.
- Résolution adaptée en continu à la fréquence d'images mesurée (`PerformanceMonitor`).
- Mobile / machines modestes : DPR limité à 1,5, ombres portées désactivées, moins de particules, environnement en 128 px.
- `prefers-reduced-motion` : pas d'intro animée, pas de flottement ni d'ondes animées, transitions instantanées.
- Le son ne démarre que sur une action explicite du visiteur.
- Repli si WebGL n'est pas disponible.

**Important :** NOVA est un concept, pas une marque réelle ni une boutique. Les chiffres techniques sont fictifs et signalés comme tels.
