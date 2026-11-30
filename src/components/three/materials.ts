import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { stage, type Finish, type Pads } from "./store";
import {
  brushedLinear,
  brushedRadialAniso,
  brushedRadialRough,
  dotTexture,
  drawEngraving,
  engravingTexture,
  fabricWeave,
  leatherGrain,
  logoTexture,
  microRoughness,
} from "./textures";

export const LIME = "#c7f264";

type FinishSpec = {
  shell: string;
  shellMetal: number;
  shellRough: number;
  edge: string;
  plate: string;
  /** Key light tint: each finish gets a slightly different studio temperature */
  key: string;
};

export const FINISHES: Record<Finish, FinishSpec> = {
  graphite: { shell: "#3d4446", shellMetal: 0.72, shellRough: 0.4, edge: "#a9b0b0", plate: "#5d6466", key: "#fff3e6" },
  silver: { shell: "#c4c8c6", shellMetal: 0.86, shellRough: 0.3, edge: "#eef0ec", plate: "#d8dbd8", key: "#f1f4ff" },
  copper: { shell: "#8c5741", shellMetal: 0.86, shellRough: 0.33, edge: "#e2a682", plate: "#b87b5c", key: "#ffe6d0" },
  obsidian: { shell: "#141618", shellMetal: 0.55, shellRough: 0.2, edge: "#5e6567", plate: "#25292b", key: "#eef2ff" },
  sable: { shell: "#b49d80", shellMetal: 0.8, shellRough: 0.36, edge: "#efe2cc", plate: "#cdb796", key: "#fff0da" },
};

/** Leather colour of the ear pads and headband cushion */
export const PADS: Record<Pads, { color: string; sheen: string }> = {
  noir: { color: "#131515", sheen: "#5b625f" },
  gris: { color: "#3f4444", sheen: "#8a918d" },
  creme: { color: "#cdbfa3", sheen: "#fff4dd" },
};

const targets = Object.fromEntries(
  Object.entries(FINISHES).map(([id, f]) => [
    id,
    { shell: new THREE.Color(f.shell), edge: new THREE.Color(f.edge), plate: new THREE.Color(f.plate), key: new THREE.Color(f.key) },
  ])
) as Record<Finish, { shell: THREE.Color; edge: THREE.Color; plate: THREE.Color; key: THREE.Color }>;

const padTargets = Object.fromEntries(
  Object.entries(PADS).map(([id, p]) => [id, { color: new THREE.Color(p.color), sheen: new THREE.Color(p.sheen) }])
) as Record<Pads, { color: THREE.Color; sheen: THREE.Color }>;

export const finishTarget = (finish: Finish) => targets[finish];

function createMaterials() {
  const start = FINISHES[stage.finish];
  const shell = new THREE.MeshPhysicalMaterial({
    color: start.shell,
    metalness: start.shellMetal,
    roughness: start.shellRough,
    roughnessMap: microRoughness(),
    clearcoat: 0.55,
    clearcoatRoughness: 0.26,
    side: THREE.DoubleSide,
  });
  const edge = new THREE.MeshPhysicalMaterial({
    color: start.edge,
    metalness: 1,
    roughness: 0.2,
    roughnessMap: brushedLinear(),
    anisotropy: 0.55,
  });
  const steel = new THREE.MeshPhysicalMaterial({
    color: "#a6acab",
    metalness: 1,
    roughness: 0.3,
    roughnessMap: brushedLinear(),
    anisotropy: 0.7,
  });
  const plate = new THREE.MeshPhysicalMaterial({
    color: start.plate,
    metalness: 1,
    roughness: 0.32,
    roughnessMap: brushedRadialRough(),
    anisotropy: 0.9,
    anisotropyMap: brushedRadialAniso(),
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
  });
  const pads = PADS[stage.pads];
  const leather = new THREE.MeshPhysicalMaterial({
    color: pads.color,
    metalness: 0,
    roughness: 0.6,
    bumpMap: leatherGrain(),
    bumpScale: 0.7,
    sheen: 0.6,
    sheenColor: new THREE.Color(pads.sheen),
    sheenRoughness: 0.5,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    specularIntensity: 0.45,
  });
  const fabric = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: fabricWeave(),
    bumpMap: fabricWeave(),
    bumpScale: 0.5,
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: "#0c0e0e", roughness: 0.78 });
  const cone = new THREE.MeshPhysicalMaterial({ color: "#1c1f1f", roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const magnet = new THREE.MeshStandardMaterial({ color: "#3a4042", metalness: 0.9, roughness: 0.34 });
  const logo = new THREE.MeshPhysicalMaterial({
    color: start.edge,
    metalness: 1,
    roughness: 0.16,
    alphaMap: logoTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Personal engraving under the wordmark: same metal as the logo, its own alpha mask
  drawEngraving(stage.engraving);
  const engrave = logo.clone();
  engrave.alphaMap = engravingTexture();
  const led = new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false });
  // Soft glow around the status LED (a cheap stand-in for bloom on a transparent canvas)
  const glow = new THREE.SpriteMaterial({
    map: dotTexture(),
    color: LIME,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const lines = new THREE.LineDashedMaterial({
    color: LIME,
    dashSize: 0.045,
    gapSize: 0.03,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  return { shell, edge, steel, plate, leather, fabric, rubber, cone, magnet, logo, engrave, led, glow, lines };
}

export type HeadphoneMaterials = ReturnType<typeof createMaterials>;

/** Materials live for the whole session; finish changes are interpolated, never re-created. */
export function useHeadphoneMaterials() {
  const mats = useMemo(createMaterials, []);
  const engraved = useRef(stage.engravingVersion);

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  useFrame((state, delta) => {
    const spec = FINISHES[stage.finish];
    const target = targets[stage.finish];
    const pads = padTargets[stage.pads];
    const k = stage.reducedMotion ? 1 : 1 - Math.exp(-delta * 5);
    mats.shell.color.lerp(target.shell, k);
    mats.shell.metalness += (spec.shellMetal - mats.shell.metalness) * k;
    mats.shell.roughness += (spec.shellRough - mats.shell.roughness) * k;
    mats.edge.color.lerp(target.edge, k);
    mats.logo.color.lerp(target.edge, k);
    mats.engrave.color.lerp(target.edge, k);
    mats.plate.color.lerp(target.plate, k);
    mats.leather.color.lerp(pads.color, k);
    mats.leather.sheenColor.lerp(pads.sheen, k);

    if (engraved.current !== stage.engravingVersion) {
      engraved.current = stage.engravingVersion;
      drawEngraving(stage.engraving);
    }

    // The LED breathes slowly; it beats with the sound when the audio is on
    const breathe = stage.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 1.4);
    mats.glow.opacity = 0.35 + 0.25 * breathe + 0.6 * stage.audio.level;
  });

  return mats;
}
