"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "./store";
import { useHeadphoneMaterials, type HeadphoneMaterials } from "./materials";
import { ENGRAVING_ASPECT, LOGO_ASPECT } from "./textures";
import { bandPath, forkPath, ovalDisc, ovalLathe, ovalPath, superellipse, sweepPlanar, taper } from "./geometry";

// Model space: Y up, X across the head, Z towards the front. Each earcup is built in its own
// frame (local +Z = away from the head) and rotated ±90° about Y, which mirrors it exactly.

export const MODEL_OFFSET_Y = -0.25;
export const CUP = { x: 1.02, y: -0.55, rx: 0.48, ry: 0.62 };

/** Exploded-view travel for each part (cup-local units) and when it starts moving (0…1) */
export const EXPLODE = {
  pad: { z: -0.62, delay: 0 },
  baffle: { z: -0.42, delay: 0.08 },
  driver: { z: -0.2, delay: 0.16 },
  plate: { z: 0.34, delay: 0.04 },
  screws: { x: 0.12, delay: 0.22 },
  slider: { y: -0.2, delay: 0.1 },
  cushion: { y: -0.16, delay: 0.06 },
};

export const partProgress = (e: number, delay: number) => {
  const p = THREE.MathUtils.clamp((e - delay) / (1 - delay), 0, 1);
  return p * p * (3 - 2 * p);
};

const SHELL_PROFILE: Array<[number, number]> = [
  [1.0, -0.02], [1.012, 0.02], [1.009, 0.07], [0.988, 0.124], [0.948, 0.17],
  [0.894, 0.204], [0.834, 0.223], [0.794, 0.231], [0.786, 0.226],
];
const PLATE_Z = 0.226;
const PLATE = { rx: CUP.rx * 0.786, ry: CUP.ry * 0.786 };
const FORK = { rx: 0.565, ry: 0.7, z: 0.1 };

function buildGeometries() {
  const band = sweepPlanar({
    path: bandPath,
    segments: 200,
    profileSegments: 40,
    section: (_, phi) => {
      const [sx, sy] = superellipse(phi, 4.2);
      return [sx * 0.034, sy * 0.17];
    },
  });

  const cushion = sweepPlanar({
    path: (u) => bandPath(0.17 + u * 0.66),
    segments: 140,
    profileSegments: 40,
    section: (u, phi) => {
      const [sx, sy] = superellipse(phi, 2.5);
      const hh = 0.05 * taper(u, 0.1) + 0.004;
      const hw = 0.118 * (0.55 + 0.45 * taper(u, 0.2));
      const b = sy * hw;
      // centre seam: a shallow channel along the underside, like a stitched leather pad
      const seam = 0.009 * Math.exp(-((b / 0.013) ** 2)) * Math.max(sx, 0);
      return [0.03 + hh + sx * hh - seam, b];
    },
  });

  const pad = sweepPlanar({
    path: ovalPath(0.395, 0.535, 2.15),
    segments: 128,
    closed: true,
    profileSegments: 40,
    section: (_, phi) => {
      const [sx, sy] = superellipse(phi, 2.7);
      // slightly narrower contact face, fuller base: memory-foam silhouette
      const lean = 1 - 0.07 * Math.max(-sy, 0);
      return [sx * 0.086 * lean, -0.16 + sy * 0.14];
    },
  });

  const ring = (rx: number, ry: number, z: number, r: number) =>
    sweepPlanar({
      path: ovalPath(rx, ry, 2),
      segments: 128,
      closed: true,
      profileSegments: 14,
      section: (_, phi) => [Math.cos(phi) * r, z + Math.sin(phi) * r],
    });

  const fork = sweepPlanar({
    path: forkPath(FORK.rx, FORK.ry),
    segments: 72,
    profileSegments: 24,
    section: (_, phi) => {
      const [sx, sy] = superellipse(phi, 4);
      return [sx * 0.016, FORK.z + sy * 0.033];
    },
  });

  const shell = ovalLathe(SHELL_PROFILE, CUP.rx, CUP.ry, 112);
  const plate = ovalDisc(PLATE.rx, PLATE.ry, 96);
  const plateBack = ovalDisc(PLATE.rx, PLATE.ry, 48).rotateY(Math.PI);
  const baffle = ovalDisc(0.36, 0.5, 72);

  const cone = new THREE.LatheGeometry(
    [[0.045, 0.05], [0.1, 0.036], [0.17, 0.018], [0.232, 0.002]].map(([r, z]) => new THREE.Vector2(r, z)),
    64
  ).rotateX(Math.PI / 2);
  const surround = new THREE.TorusGeometry(0.245, 0.015, 12, 72);
  const dustCap = new THREE.SphereGeometry(0.06, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2);
  const magnet = new THREE.CylinderGeometry(0.1, 0.1, 0.06, 48).rotateX(Math.PI / 2);
  const basket = new THREE.TorusGeometry(0.262, 0.009, 8, 72);

  const hub = new THREE.CylinderGeometry(0.042, 0.042, 0.05, 32).rotateZ(Math.PI / 2);
  const pin = new THREE.CylinderGeometry(0.016, 0.016, 0.08, 16).rotateZ(Math.PI / 2);
  const screw = new THREE.CylinderGeometry(0.02, 0.02, 0.012, 24).rotateZ(Math.PI / 2);
  const slot = new THREE.BoxGeometry(0.003, 0.026, 0.005);
  const blade = new THREE.BoxGeometry(0.06, 0.62, 0.016);
  const tick = new THREE.BoxGeometry(0.03, 0.004, 0.002);
  const button = new THREE.CapsuleGeometry(0.013, 0.05, 6, 12).rotateX(Math.PI / 2);
  const micHole = new THREE.CylinderGeometry(0.007, 0.007, 0.02, 12).rotateZ(Math.PI / 2);
  const logo = new THREE.PlaneGeometry(0.26, 0.26 / LOGO_ASPECT);
  const engrave = new THREE.PlaneGeometry(0.3, 0.3 / ENGRAVING_ASPECT);
  const led = new THREE.CircleGeometry(0.0095, 24);

  // Technical guide lines for the exploded view (dashed, along the cup axis)
  const linePoints: number[] = [];
  for (const [x, y] of [[0, 0], [0.31, 0], [-0.31, 0], [0, 0.43], [0, -0.43]]) {
    linePoints.push(x, y, -0.98, x, y, 0.62);
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(linePoints, 3));

  return {
    band, cushion, pad, fork, shell, plate, plateBack, baffle, cone, surround, dustCap, magnet, basket,
    hub, pin, screw, slot, blade, tick, button, micHole, logo, engrave, led, lines,
    trim: ring(CUP.rx - 0.004, CUP.ry - 0.004, -0.02, 0.013),
    chamfer: ring(PLATE.rx, PLATE.ry, PLATE_Z, 0.006),
  };
}

type Geo = ReturnType<typeof buildGeometries>;
let geometryCache: Geo | null = null;
const getGeometries = () => (geometryCache ??= buildGeometries());

function Earcup({ side, geo, mats }: { side: 1 | -1; geo: Geo; mats: HeadphoneMaterials }) {
  const assembly = useRef<THREE.Group>(null);
  const pad = useRef<THREE.Group>(null);
  const baffle = useRef<THREE.Group>(null);
  const driver = useRef<THREE.Group>(null);
  const plate = useRef<THREE.Group>(null);
  const screws = useRef<THREE.Group[]>([]);
  const lines = useRef<THREE.LineSegments>(null);
  const engraving = useRef<THREE.Mesh>(null);

  useFrame(() => {
    const e = stage.rig.explode;
    if (engraving.current) engraving.current.visible = stage.engraving.length > 0;
    if (assembly.current) assembly.current.position.y = CUP.y + EXPLODE.slider.y * partProgress(e, EXPLODE.slider.delay);
    if (pad.current) pad.current.position.z = EXPLODE.pad.z * partProgress(e, EXPLODE.pad.delay);
    if (baffle.current) baffle.current.position.z = EXPLODE.baffle.z * partProgress(e, EXPLODE.baffle.delay);
    if (driver.current) driver.current.position.z = EXPLODE.driver.z * partProgress(e, EXPLODE.driver.delay);
    if (plate.current) plate.current.position.z = EXPLODE.plate.z * partProgress(e, EXPLODE.plate.delay);
    const s = EXPLODE.screws.x * partProgress(e, EXPLODE.screws.delay);
    screws.current.forEach((g, i) => g && (g.position.x = (i === 0 ? 1 : -1) * s));
    if (lines.current) lines.current.visible = e > 0.01;
    mats.lines.opacity = 0.6 * partProgress(e, 0);
  });

  // Controls on the right cup only: three buttons on the rear edge, USB-C port, microphone.
  const onShell = (deg: number, out = 0.012) => {
    const a = THREE.MathUtils.degToRad(deg);
    const nx = Math.cos(a) / CUP.rx;
    const ny = Math.sin(a) / CUP.ry;
    const l = Math.hypot(nx, ny);
    return [Math.cos(a) * CUP.rx * 1.008 + (nx / l) * out, Math.sin(a) * CUP.ry * 1.008 + (ny / l) * out] as const;
  };

  return (
    <group ref={assembly} position={[side * CUP.x, CUP.y, 0]} rotation={[0, side * (Math.PI / 2), 0]}>
      {/* Yoke: fork, swivel, pivots and the adjustable slider blade */}
      <mesh geometry={geo.fork} material={mats.steel} castShadow />
      <RoundedBox args={[0.1, 0.06, 0.1]} radius={0.02} smoothness={3} position={[0, FORK.ry + 0.02, FORK.z]} material={mats.edge} castShadow />
      <mesh geometry={geo.blade} material={mats.steel} position={[0, FORK.ry + 0.36, FORK.z]} castShadow />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <mesh key={k} geometry={geo.tick} material={mats.rubber} position={[0, FORK.ry + 0.08 + k * 0.032, FORK.z + 0.009]} />
      ))}
      {[1, -1].map((dir, i) => (
        <group key={dir}>
          <mesh geometry={geo.hub} material={mats.edge} position={[dir * FORK.rx, 0, FORK.z]} castShadow />
          <mesh geometry={geo.pin} material={mats.steel} position={[dir * (CUP.rx + 0.045), 0, FORK.z]} />
          <group ref={(g) => { if (g) screws.current[i] = g; }}>
            <mesh geometry={geo.screw} material={mats.steel} position={[dir * (FORK.rx + 0.031), 0, FORK.z]} />
            <mesh geometry={geo.slot} material={mats.rubber} position={[dir * (FORK.rx + 0.0375), 0, FORK.z]} />
          </group>
        </group>
      ))}

      {/* Shell + polished trim (fixed reference for the explosion) */}
      <mesh geometry={geo.shell} material={mats.shell} castShadow receiveShadow />
      <mesh geometry={geo.trim} material={mats.edge} />
      {side === 1 && (
        <>
          {[-18, -31, -44].map((deg) => {
            const [x, y] = onShell(deg, 0.004);
            return <mesh key={deg} geometry={geo.button} material={mats.rubber} position={[x, y, 0.1]} />;
          })}
          <RoundedBox args={[0.075, 0.03, 0.03]} radius={0.012} smoothness={3} position={[0, -CUP.ry * 1.004, 0.095]} material={mats.rubber} />
          <mesh geometry={geo.micHole} material={mats.rubber} position={[...onShell(200, -0.004), 0.12]} />
        </>
      )}

      {/* Outer plate: concentric brushed metal, engraved wordmark, lime status LED */}
      <group ref={plate}>
        <mesh geometry={geo.plate} material={mats.plate} position={[0, 0, PLATE_Z]} receiveShadow />
        <mesh geometry={geo.plateBack} material={mats.rubber} position={[0, 0, PLATE_Z - 0.003]} />
        <mesh geometry={geo.chamfer} material={mats.edge} />
        <mesh geometry={geo.logo} material={mats.logo} position={[0, 0, PLATE_Z + 0.0015]} />
        <mesh ref={engraving} geometry={geo.engrave} material={mats.engrave} position={[0, -0.25, PLATE_Z + 0.0015]} visible={false} />
        <mesh geometry={geo.led} material={mats.led} position={[0, 0, PLATE_Z + 0.002]} />
        <sprite material={mats.glow} position={[0, 0, PLATE_Z + 0.012]} scale={0.085} />
      </group>

      {/* Transducer: basket, cone, surround, dust cap, magnet */}
      <group ref={driver}>
        <mesh geometry={geo.basket} material={mats.steel} position={[0, 0, 0.004]} />
        <mesh geometry={geo.cone} material={mats.cone} />
        <mesh geometry={geo.surround} material={mats.rubber} />
        <mesh geometry={geo.dustCap} material={mats.cone} position={[0, 0, 0.046]} />
        <mesh geometry={geo.magnet} material={mats.magnet} position={[0, 0, 0.09]} />
      </group>

      {/* Acoustic fabric behind the pad */}
      <group ref={baffle}>
        <mesh geometry={geo.baffle} material={mats.fabric} position={[0, 0, -0.04]} rotation={[0, Math.PI, 0]} />
      </group>

      {/* Ear cushion */}
      <group ref={pad}>
        <mesh geometry={geo.pad} material={mats.leather} castShadow receiveShadow />
      </group>

      <lineSegments
        ref={lines}
        geometry={geo.lines}
        material={mats.lines}
        onUpdate={(self) => self.computeLineDistances()}
      />
    </group>
  );
}

function Headband({ geo, mats }: { geo: Geo; mats: HeadphoneMaterials }) {
  const cushion = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (cushion.current) cushion.current.position.y = EXPLODE.cushion.y * partProgress(stage.rig.explode, EXPLODE.cushion.delay);
  });
  return (
    <group>
      <mesh geometry={geo.band} material={mats.shell} castShadow receiveShadow />
      <mesh ref={cushion} geometry={geo.cushion} material={mats.leather} castShadow receiveShadow />
      {[1, -1].map((side) => (
        <RoundedBox
          key={side}
          args={[0.12, 0.27, 0.3]}
          radius={0.045}
          smoothness={4}
          position={[side * 1.12, 0.53, 0]}
          material={mats.shell}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

export default function Headphones() {
  const geo = useMemo(getGeometries, []);
  const mats = useHeadphoneMaterials();
  return (
    <group position={[0, MODEL_OFFSET_Y, 0]}>
      <Headband geo={geo} mats={mats} />
      <Earcup side={1} geo={geo} mats={mats} />
      <Earcup side={-1} geo={geo} mats={mats} />
    </group>
  );
}
