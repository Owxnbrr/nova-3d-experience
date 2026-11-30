"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "./store";
import { LIME } from "./materials";
import { dotTexture, haloTexture } from "./textures";

const WAVES = 4;

/** Halo, propagating light waves and dust: all faint, all driven by the scroll rig + immersion toggle */
export default function Atmosphere() {
  const billboard = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const waves = useRef<THREE.Mesh[]>([]);
  const dust = useRef<THREE.Points>(null);
  const immersion = useRef(0);

  const res = useMemo(() => {
    const ringGeometry = new THREE.RingGeometry(0.992, 1, 160);
    const ringMaterials = Array.from({ length: WAVES }, () =>
      new THREE.MeshBasicMaterial({
        color: LIME,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    const haloMaterial = new THREE.MeshBasicMaterial({
      map: haloTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const count = stage.lowPower ? 90 : 200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const lime = new THREE.Color(LIME);
    const pale = new THREE.Color("#dfe6dc");
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const r = 2.4 + rand() * 2.8;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      positions.set([r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi) * 0.7, r * Math.sin(phi) * Math.sin(theta)], i * 3);
      const c = rand() < 0.3 ? lime : pale;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    dustGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const dustMaterial = new THREE.PointsMaterial({
      size: 0.034,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { ringGeometry, ringMaterials, haloMaterial, dustGeometry, dustMaterial };
  }, []);

  useEffect(
    () => () => {
      res.ringGeometry.dispose();
      res.ringMaterials.forEach((m) => m.dispose());
      res.haloMaterial.dispose();
      res.dustGeometry.dispose();
      res.dustMaterial.dispose();
    },
    [res]
  );

  useFrame((state, delta) => {
    const r = stage.rig;
    const t = state.clock.elapsedTime;
    const still = stage.reducedMotion;
    const reveal = stage.intro.reveal;
    immersion.current = THREE.MathUtils.damp(immersion.current, stage.immersion ? 1 : 0, 3, delta);
    const imm = immersion.current;

    billboard.current?.quaternion.copy(state.camera.quaternion);

    const strength = r.waves * (0.35 + 0.65 * imm);
    const pulse = still ? 1 : 1 + 0.14 * Math.sin(t * 2.2) * strength;
    res.haloMaterial.opacity = Math.min(1, (r.halo + 0.25 * strength) * pulse) * reveal;
    halo.current?.scale.setScalar(6.2 + 0.5 * strength + 0.3 * r.halo);

    const speed = 0.1 + 0.12 * imm;
    waves.current.forEach((mesh, i) => {
      if (!mesh) return;
      const phase = still ? (i + 0.5) / WAVES : (t * speed + i / WAVES) % 1;
      mesh.scale.setScalar(1.75 + phase * 2.9);
      const fade = THREE.MathUtils.smoothstep(phase, 0, 0.1) * (1 - phase) ** 2;
      res.ringMaterials[i].opacity = strength * 0.5 * fade * reveal;
      mesh.visible = res.ringMaterials[i].opacity > 0.002;
    });

    res.dustMaterial.opacity = Math.min(1, r.particles * (0.55 + 0.6 * imm)) * reveal;
    if (dust.current) {
      dust.current.visible = res.dustMaterial.opacity > 0.01;
      if (!still) dust.current.rotation.y += delta * (0.018 + 0.05 * imm);
    }
  });

  return (
    <>
      <group ref={billboard}>
        <mesh ref={halo} position={[0, 0, -1.9]} material={res.haloMaterial} renderOrder={-2}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {res.ringMaterials.map((material, i) => (
          <mesh
            key={i}
            ref={(m) => { if (m) waves.current[i] = m; }}
            geometry={res.ringGeometry}
            material={material}
            position={[0, 0, -1.3]}
            renderOrder={-1}
          />
        ))}
      </group>
      <points ref={dust} geometry={res.dustGeometry} material={res.dustMaterial} />
    </>
  );
}
