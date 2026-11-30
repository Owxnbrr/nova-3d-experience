"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { stage } from "./store";
import { LIME, finishTarget } from "./materials";

const TAU = Math.PI * 2;
/** Centre of the right outer plate in model space (cup offset + plate depth; cup height + model offset) */
const PLATE_X = 1.25;
const PLATE_Y = -0.92;

/**
 * Single owner of the camera, the product transform and the lights.
 * Final pose = scroll keyframes (GSAP, scrubbed) + intro offsets + user drag + finish turn + float.
 */
export default function Rig({ children }: { children: ReactNode }) {
  const { camera, gl, size, scene } = useThree();
  const model = useRef<THREE.Group>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const back = useRef<THREE.DirectionalLight>(null);
  const sweep = useRef<THREE.DirectionalLight>(null);
  const drag = useRef({ active: false, x: 0, y: 0, yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 });
  const turn = useRef(0);
  const parallax = useRef({ x: 0, y: 0 });
  const focus = useRef(0);
  const tmp = useRef({ look: new THREE.Vector3(), plate: new THREE.Vector3(), eye: new THREE.Vector3() });
  const view = useRef({ x: NaN, y: NaN, w: 0, h: 0 });
  const written = useRef({ bg: -1, hint: -1, cursor: "" });

  // Intro: the product rises out of the dark, turns slowly, a light sweeps across it.
  useEffect(() => {
    const intro = stage.intro;
    if (stage.reducedMotion) {
      Object.assign(intro, { reveal: 1, spin: 0, dolly: 0, sweep: 1 });
      return;
    }
    const tl = gsap.timeline({ delay: 0.15 });
    tl.to(intro, { reveal: 1, duration: 2.4, ease: "power2.out" }, 0)
      .to(intro, { spin: 0, duration: 3.6, ease: "expo.out" }, 0)
      .to(intro, { dolly: 0, duration: 3.2, ease: "power3.out" }, 0)
      .to(intro, { sweep: 1, duration: 2.6, ease: "power1.inOut" }, 0.5);
    return () => {
      tl.kill();
      Object.assign(intro, { reveal: 1, spin: 0, dolly: 0, sweep: 1 });
    };
  }, []);

  // Drag to turn the product, only while no cinematic move is running.
  useEffect(() => {
    const el = gl.domElement;
    const d = drag.current;
    const down = (e: PointerEvent) => {
      if (stage.rig.interactive < 0.5) return;
      d.active = true;
      d.x = e.clientX;
      d.y = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        stage.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        stage.pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
        stage.pointer.moved = performance.now() / 1000;
      }
      if (!d.active) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      d.vYaw = dx * 0.009;
      d.vPitch = dy * 0.005;
      d.yaw += d.vYaw;
      d.pitch = THREE.MathUtils.clamp(d.pitch + d.vPitch, -0.45, 0.45);
    };
    const up = () => (d.active = false);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [gl]);

  useEffect(() => () => (camera as THREE.PerspectiveCamera).clearViewOffset(), [camera]);

  useFrame((state, delta) => {
    const r = stage.rig;
    const intro = stage.intro;
    const still = stage.reducedMotion;
    const cam = camera as THREE.PerspectiveCamera;

    // --- Responsive framing. When the screen is not wide enough to put the copy beside the product
    // (phones, tablets, near-square windows), the copy stacks under it: the product is centred,
    // higher and further away. Same rule as the stacked layout in globals.css.
    const aspect = size.width / size.height;
    const stacked = size.width <= 760 || aspect < 1.5;
    // landscape screens give the copy less height: the product sits a little higher and smaller
    const wide = aspect > 1;
    const distMul = stacked ? Math.max(0.98 / aspect, wide ? 2 : 1.8) : 1;
    const dist = (r.dist + intro.dolly) * distMul;

    // --- Parallax: the camera leans gently towards the mouse (never while dragging)
    const p = parallax.current;
    const follow = !still && !drag.current.active;
    p.x = THREE.MathUtils.damp(p.x, follow ? stage.pointer.x : 0, 1.8, delta);
    p.y = THREE.MathUtils.damp(p.y, follow ? stage.pointer.y : 0, 1.8, delta);
    const az = r.az + p.x * 0.07;
    const el = r.el + p.y * 0.035;

    const cosEl = Math.cos(el);
    cam.position.set(
      r.tx + dist * cosEl * Math.sin(az),
      r.ty + dist * Math.sin(el),
      r.tz + dist * cosEl * Math.cos(az)
    );
    const look = tmp.current.look.set(r.tx, r.ty, r.tz);

    // --- Engraving close-up: while the field has focus, move in front of the right plate
    const focusTarget = stage.focusPlate && r.stand > 0.5 ? 1 : 0;
    focus.current = still ? focusTarget : THREE.MathUtils.damp(focus.current, focusTarget, 3, delta);
    const f = focus.current;
    if (f > 0.001 && model.current) {
      const yaw = model.current.rotation.y;
      const nx = Math.cos(yaw);
      const nz = -Math.sin(yaw);
      const plate = tmp.current.plate.set(PLATE_X * nx, PLATE_Y + model.current.position.y, PLATE_X * nz);
      cam.position.lerp(tmp.current.eye.set(plate.x + nx * 2.5, plate.y + 0.18, plate.z + nz * 2.5), f * f * (3 - 2 * f));
      look.lerp(plate, f * f * (3 - 2 * f));
    }
    cam.lookAt(look);

    const offX = stacked ? 0 : -r.side * 0.2 * size.width;
    const offY = (stacked ? (wide ? 0.2 : 0.17) + r.lift * 0.5 : r.lift) * size.height;
    const v = view.current;
    if (Math.abs(v.x - offX) > 0.5 || Math.abs(v.y - offY) > 0.5 || v.w !== size.width || v.h !== size.height) {
      cam.setViewOffset(size.width, size.height, offX, offY, size.width, size.height);
      Object.assign(v, { x: offX, y: offY, w: size.width, h: size.height });
    }

    // --- Product: user drag eases back to the scripted pose when the story takes over
    const d = drag.current;
    if (!d.active) {
      d.yaw += d.vYaw;
      d.vYaw *= Math.exp(-delta * 4);
      d.vPitch = 0;
      if (r.interactive < 0.5) {
        d.yaw = THREE.MathUtils.damp(d.yaw, Math.round(d.yaw / TAU) * TAU, 2.5, delta);
        d.pitch = THREE.MathUtils.damp(d.pitch, 0, 2.5, delta);
      } else {
        d.pitch = THREE.MathUtils.damp(d.pitch, 0, 0.8, delta);
      }
    }
    const turnTarget = stage.finishTurns * TAU;
    turn.current = still ? turnTarget : THREE.MathUtils.damp(turn.current, turnTarget, 2.6, delta);

    const t = state.clock.elapsedTime;
    const float = still ? 0 : 1 - r.explode;
    if (model.current) {
      model.current.rotation.set(
        r.rx + d.pitch + Math.sin(t * 0.7) * 0.012 * float,
        r.ry + intro.spin + d.yaw + turn.current,
        r.rz + Math.sin(t * 0.55) * 0.01 * float
      );
      model.current.position.y = Math.sin(t * 0.9) * 0.028 * float - (1 - intro.reveal) * 0.25;
    }

    // --- Lights
    const reveal = intro.reveal;
    scene.environmentIntensity = r.env * (0.08 + 0.92 * reveal);
    if (key.current) {
      key.current.intensity = 2.1 * r.key * reveal;
      key.current.color.lerp(finishTarget(stage.finish).key, 1 - Math.exp(-delta * 3));
    }
    if (rim.current) rim.current.intensity = (r.rim * 3.2 + (stage.immersion ? 1.2 : 0) * r.waves) * reveal;
    if (back.current) back.current.intensity = 0.9 * r.rim * reveal;
    if (sweep.current) {
      const s = intro.sweep < 1 ? intro.sweep : r.sweep;
      const strength = intro.sweep < 1 ? 2.6 : 1.4 * r.annot + 0.6 * r.techAnnot;
      sweep.current.position.set(THREE.MathUtils.lerp(-7, 7, s), 2.5, 3.5);
      sweep.current.intensity = Math.sin(Math.PI * THREE.MathUtils.clamp(s, 0, 1)) * strength;
    }

    // --- DOM written directly (no React state): backdrop glow, drag hint, cursor
    const w = written.current;
    const bg = Math.round(r.bg * 100) / 100;
    if (stage.dom.backdrop && bg !== w.bg) {
      stage.dom.backdrop.style.opacity = String(bg);
      w.bg = bg;
    }
    const hint = Math.round(r.interactive * reveal * 100) / 100;
    if (stage.dom.dragHint && hint !== w.hint) {
      stage.dom.dragHint.style.opacity = String(hint);
      w.hint = hint;
    }
    const cursor = d.active ? "grabbing" : r.interactive > 0.5 ? "grab" : "default";
    if (cursor !== w.cursor) {
      gl.domElement.style.cursor = cursor;
      w.cursor = cursor;
    }
  });

  const shadows = !stage.lowPower;
  return (
    <>
      <hemisphereLight args={["#dfe6e8", "#0a0c0c", 0.32]} />
      <directionalLight
        ref={key}
        position={[3.2, 5, 4.2]}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-left={-2.6}
        shadow-camera-right={2.6}
        shadow-camera-top={2.6}
        shadow-camera-bottom={-2.6}
        shadow-camera-near={1}
        shadow-camera-far={16}
      />
      <directionalLight ref={rim} position={[-1.2, 2.4, -5]} color={LIME} />
      <directionalLight ref={back} position={[3.5, 1.2, -4]} color="#e8eef2" />
      <directionalLight ref={sweep} color="#ffffff" />
      <group ref={model}>{children}</group>
    </>
  );
}
