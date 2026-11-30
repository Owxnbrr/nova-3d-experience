"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { EQ_BANDS, pushRipple, stage } from "./store";
import { LIME } from "./materials";
import { dotTexture } from "./textures";
import { consumeNotes, readBands, updateSpatial } from "@/lib/audio";

const BARS = EQ_BANDS * 2; // mirrored left / right
const RING = 1.3;
const MAX_LEN = 0.5;
const ORBIT = 2.05;
const BEAT = 60 / 96;

/** Emphasis of each profile over the spectrum, used by the synthetic signal when the sound is off */
const WEIGHT = {
  studio: (x: number) => 0.85 + 0.15 * Math.cos(x * Math.PI),
  basses: (x: number) => 1.25 - 0.75 * x,
  voix: (x: number) => 0.55 + 0.75 * Math.exp(-(((x - 0.45) / 0.22) ** 2)),
};

/**
 * "Son 3D" chapter: a circular spectrum behind the product and a sound source orbiting it.
 * With the sound on, the bars read the real analyser and the HRTF panner follows the orb;
 * with the sound off, a synthetic signal keeps the same motion.
 */
export default function SoundStage() {
  const billboard = useRef<THREE.Group>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const orb = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const smooth = useRef(new Float32Array(EQ_BANDS));
  const flash = useRef(0);
  const nextFake = useRef(0);
  const angle = useRef(0);

  const res = useMemo(() => {
    const barGeometry = new THREE.PlaneGeometry(0.042, 1).translate(0, 0.5, 0);
    const barMaterial = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const orbGeometry = new THREE.SphereGeometry(0.065, 32, 16);
    const orbMaterial = new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false, transparent: true, opacity: 0 });
    const orbGlow = new THREE.SpriteMaterial({
      map: dotTexture(),
      color: LIME,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const path = new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 128 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * ORBIT, 0, Math.sin(a) * ORBIT);
      })
    );
    const pathMaterial = new THREE.LineDashedMaterial({
      color: LIME,
      dashSize: 0.06,
      gapSize: 0.08,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const pathLine = new THREE.LineLoop(path, pathMaterial);
    pathLine.computeLineDistances();
    pathLine.position.y = 0.18;
    return { barGeometry, barMaterial, orbGeometry, orbMaterial, orbGlow, path, pathMaterial, pathLine };
  }, []);

  const tools = useMemo(
    () => ({ dummy: new THREE.Object3D(), color: new THREE.Color(), dim: new THREE.Color("#2c3a12"), lime: new THREE.Color(LIME), white: new THREE.Color("#f4ffe0") }),
    []
  );

  useEffect(() => {
    const mesh = bars.current;
    if (mesh) {
      for (let i = 0; i < BARS; i++) mesh.setColorAt(i, tools.dim);
    }
    return () => {
      Object.values(res).forEach((r) => {
        if ("dispose" in r && typeof r.dispose === "function") r.dispose();
      });
    };
  }, [res, tools]);

  useFrame((state, delta) => {
    const r = stage.rig;
    const t = state.clock.elapsedTime;
    const still = stage.reducedMotion;
    const reveal = stage.intro.reveal;
    const audio = stage.audio;

    // --- Spectrum: real analyser when the sound is on, synthetic otherwise
    const live = readBands(audio.bands);
    if (!live) {
      const w = WEIGHT[audio.profile];
      const beat = (t % BEAT) / BEAT;
      const kick = still ? 0.3 : Math.exp(-beat * 5);
      for (let i = 0; i < EQ_BANDS; i++) {
        const x = i / (EQ_BANDS - 1);
        const wave = 0.5 + 0.5 * Math.sin(t * 2.3 + i * 0.47) * Math.sin(t * 0.8 + i * 0.19);
        const v = (0.12 + 0.55 * wave * wave + kick * 0.45 * Math.max(0, 1 - x * 2.2)) * w(x);
        audio.bands[i] = r.eq > 0.01 ? THREE.MathUtils.clamp(v, 0, 1) : 0;
      }
    }
    let sum = 0;
    const s = smooth.current;
    for (let i = 0; i < EQ_BANDS; i++) {
      s[i] = still ? audio.bands[i] : THREE.MathUtils.damp(s[i], audio.bands[i], 14, delta);
      sum += s[i];
    }
    audio.level = THREE.MathUtils.damp(audio.level, sum / EQ_BANDS * (live ? 1 : r.eq), 6, delta);

    // --- Orbiting source (always moving so the spatial sound keeps turning around the listener)
    if (!still) angle.current += delta * 0.55;
    const a = angle.current;
    stage.orb.x = Math.cos(a) * ORBIT;
    stage.orb.z = Math.sin(a) * ORBIT;
    stage.orb.y = 0.18 + Math.sin(a * 1.7) * 0.22;
    updateSpatial(state.camera.matrixWorld, stage.orb);

    // Each note from the orb (or a steady pulse when the sound is off) flashes it and ripples the floor
    let notes = consumeNotes();
    if (!live && r.orb > 0.01 && t > nextFake.current) {
      nextFake.current = t + BEAT * 1.5;
      notes = 1;
    }
    if (notes > 0 && r.orb > 0.05) {
      flash.current = 1;
      pushRipple(stage.orb.x, stage.orb.z, 0.9);
    }
    flash.current = still ? 0 : Math.max(0, flash.current - delta * 3);

    const orbAmount = r.orb * reveal;
    if (orb.current) {
      orb.current.visible = orbAmount > 0.01;
      orb.current.position.set(stage.orb.x, stage.orb.y, stage.orb.z);
      orb.current.scale.setScalar(1 + flash.current * 0.6);
    }
    res.orbMaterial.opacity = orbAmount;
    res.orbGlow.opacity = orbAmount * (0.55 + 0.45 * flash.current);
    res.pathMaterial.opacity = orbAmount * 0.28;
    res.pathLine.visible = orbAmount > 0.01;
    if (light.current) light.current.intensity = orbAmount * (1.5 + 2.5 * flash.current);

    // --- Circular spectrum behind the product, facing the camera
    billboard.current?.quaternion.copy(state.camera.quaternion);
    const eqAmount = r.eq * reveal;
    res.barMaterial.opacity = eqAmount;
    const mesh = bars.current;
    if (!mesh) return;
    mesh.visible = eqAmount > 0.01;
    if (!mesh.visible) return;
    const { dummy, color } = tools;
    for (let i = 0; i < BARS; i++) {
      const band = i < EQ_BANDS ? i : BARS - 1 - i;
      const v = s[band];
      const theta = Math.PI / 2 + (i / BARS) * Math.PI * 2;
      dummy.position.set(Math.cos(theta) * RING, Math.sin(theta) * RING, 0);
      dummy.rotation.set(0, 0, theta - Math.PI / 2);
      dummy.scale.set(1, 0.03 + v * MAX_LEN, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.copy(tools.dim).lerp(tools.lime, Math.min(1, v * 1.6));
      if (v > 0.7) color.lerp(tools.white, (v - 0.7) / 0.3);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <group ref={billboard}>
        <instancedMesh ref={bars} args={[res.barGeometry, res.barMaterial, BARS]} position={[0, 0, -1.55]} frustumCulled={false} renderOrder={-1} />
      </group>
      <group ref={orb}>
        <mesh geometry={res.orbGeometry} material={res.orbMaterial} />
        <sprite material={res.orbGlow} scale={0.75} />
        {!stage.lowPower && <pointLight ref={light} color={LIME} distance={4.5} decay={1.6} intensity={0} />}
      </group>
      <primitive object={res.pathLine} />
    </>
  );
}
