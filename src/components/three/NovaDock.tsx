"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "./store";
import { LIME } from "./materials";
import { brushedLinear } from "./textures";
import { FLOOR_Y } from "./WaveField";

/** Built in Blender by tools/blender/nova_stand.py (≈150 kB, no Draco, so no decoder to download) */
export const DOCK_URL = "/models/nova-dock.glb";

/**
 * NOVA Dock: the headphones rest on it in the Atelier chapter. It grows from its base
 * (scaled from the floor) and fades, and the visitor can hide it from the configurator.
 */
export default function NovaDock() {
  const { scene } = useGLTF(DOCK_URL);
  const pivot = useRef<THREE.Group>(null);
  const amount = useRef(0);

  const mats = useMemo(
    () => ({
      // Dark anodised aluminium: rough enough that the flat base never mirrors the studio softbox
      metal: new THREE.MeshPhysicalMaterial({
        color: "#1b1f21",
        metalness: 0.7,
        roughness: 0.66,
        roughnessMap: brushedLinear(),
        anisotropy: 0.4,
        transparent: true,
      }),
      rubber: new THREE.MeshStandardMaterial({ color: "#0b0d0d", roughness: 0.85, transparent: true }),
      led: new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false, transparent: true }),
    }),
    []
  );

  const root = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = obj.name.toLowerCase();
      mesh.material = name.startsWith("led_") ? mats.led : name.startsWith("rubber_") ? mats.rubber : mats.metal;
      mesh.castShadow = !name.startsWith("led_");
      mesh.receiveShadow = true;
    });
    return clone;
  }, [scene, mats]);

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  useFrame((state, delta) => {
    const target = stage.rig.stand * (stage.showDock ? 1 : 0);
    amount.current = stage.reducedMotion ? target : THREE.MathUtils.damp(amount.current, target, 3.5, delta);
    const a = amount.current;
    const g = pivot.current;
    if (!g) return;
    g.visible = a > 0.004;
    if (!g.visible) return;
    const ease = a * a * (3 - 2 * a);
    g.scale.set(0.94 + 0.06 * ease, Math.max(0.001, ease), 0.94 + 0.06 * ease);
    mats.metal.opacity = Math.min(1, a * 1.4);
    mats.rubber.opacity = Math.min(1, a * 1.4);
    mats.led.opacity = ease * (0.75 + 0.25 * Math.sin(state.clock.elapsedTime * 2.2));
  });

  // The pivot sits on the floor so the stand grows upwards from its base
  return (
    <group ref={pivot} position={[0, FLOOR_Y, 0]} visible={false}>
      <primitive object={root} position={[0, -FLOOR_Y, 0]} />
    </group>
  );
}

useGLTF.preload(DOCK_URL);
