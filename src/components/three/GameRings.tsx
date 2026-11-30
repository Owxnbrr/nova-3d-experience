"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "./store";
import { LIME } from "./materials";
import { GAME, game, hit, updateGame } from "@/lib/game";

/**
 * Calibration mini-game, drawn around the product and facing the camera:
 * a pool of expanding rings (object pooling: no allocation while playing) and the target ring.
 * This component owns the game loop; tapping the scene counts as a hit while a round is running.
 */
export default function GameRings() {
  const { gl } = useThree();
  const billboard = useRef<THREE.Group>(null);
  const target = useRef<THREE.Mesh>(null);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);

  const res = useMemo(() => {
    const ring = new THREE.RingGeometry(0.986, 1, 160);
    const targetRing = new THREE.RingGeometry(0.965, 1, 192);
    const zone = new THREE.RingGeometry(1 - GAME.good / GAME.target, 1 + GAME.good / GAME.target, 160);
    const base = {
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    } as const;
    const ringMaterials = game.rings.map(() => new THREE.MeshBasicMaterial({ ...base, color: "#e9f0e4" }));
    const targetMaterial = new THREE.MeshBasicMaterial({ ...base, color: LIME });
    const zoneMaterial = new THREE.MeshBasicMaterial({ ...base, color: LIME });
    return { ring, targetRing, zone, ringMaterials, targetMaterial, zoneMaterial };
  }, []);

  const colors = useMemo(() => ({ pale: new THREE.Color("#e9f0e4"), lime: new THREE.Color(LIME), miss: new THREE.Color("#ff8a6b") }), []);

  useEffect(() => {
    const el = gl.domElement;
    const tap = () => {
      if (game.phase === "playing") hit();
    };
    el.addEventListener("pointerdown", tap);
    return () => {
      el.removeEventListener("pointerdown", tap);
      res.ring.dispose();
      res.targetRing.dispose();
      res.zone.dispose();
      res.ringMaterials.forEach((m) => m.dispose());
      res.targetMaterial.dispose();
      res.zoneMaterial.dispose();
    };
  }, [gl, res]);

  useFrame((state, delta) => {
    updateGame(delta);
    const amount = stage.rig.game * stage.intro.reveal;
    if (billboard.current) {
      billboard.current.visible = amount > 0.01;
      billboard.current.quaternion.copy(state.camera.quaternion);
    }
    if (amount <= 0.01) return;

    const playing = game.phase === "playing" || game.phase === "countdown";
    const t = state.clock.elapsedTime;
    const idlePulse = stage.reducedMotion || playing ? 0 : 0.5 + 0.5 * Math.sin(t * 2);
    const f = game.flash;

    if (target.current) target.current.scale.setScalar(GAME.target * (1 + f * 0.05));
    res.targetMaterial.opacity = amount * (0.55 + 0.25 * idlePulse + 0.45 * f);
    res.targetMaterial.color.copy(colors.lime).lerp(colors.pale, game.flashKind === "parfait" ? f : f * 0.4);
    res.zoneMaterial.opacity = amount * (playing ? 0.07 : 0.03) * (1 + f);

    game.rings.forEach((ring, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      mesh.visible = ring.alive;
      if (!ring.alive) return;
      mesh.scale.setScalar(ring.r);
      const appear = THREE.MathUtils.smoothstep(ring.r, GAME.start, GAME.start + 0.2);
      const leave = 1 - THREE.MathUtils.smoothstep(ring.r, GAME.target + GAME.good, GAME.end);
      const m = res.ringMaterials[i];
      m.opacity = amount * appear * (ring.missed ? leave * 0.5 : 0.9);
      // rings warm up to lime as they enter the window, missed ones turn coral
      const near = 1 - Math.min(1, Math.abs(ring.r - GAME.target) / (GAME.good * 2));
      if (ring.missed) m.color.copy(colors.miss);
      else m.color.copy(colors.pale).lerp(colors.lime, near);
    });
  });

  return (
    <group ref={billboard} visible={false}>
      <group position={[0, 0, -1.25]}>
        <mesh geometry={res.zone} material={res.zoneMaterial} scale={GAME.target} renderOrder={-1} />
        <mesh ref={target} geometry={res.targetRing} material={res.targetMaterial} renderOrder={-1} />
        {game.rings.map((_, i) => (
          <mesh
            key={i}
            ref={(m) => {
              meshes.current[i] = m;
            }}
            geometry={res.ring}
            material={res.ringMaterials[i]}
            visible={false}
            renderOrder={-1}
          />
        ))}
      </group>
    </group>
  );
}
