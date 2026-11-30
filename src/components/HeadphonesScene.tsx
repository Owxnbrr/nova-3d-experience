"use client";

import { Component, Suspense, memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, PerformanceMonitor, useProgress } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "./three/store";
import Headphones from "./three/Headphones";
import GltfHeadphones, { MODEL_URL } from "./three/GltfHeadphones";
import Rig from "./three/Rig";
import Atmosphere from "./three/Effects";
import Annotations from "./three/Annotations";
import WaveField from "./three/WaveField";
import SoundStage from "./three/SoundStage";
import GameRings from "./three/GameRings";
import NovaDock from "./three/NovaDock";
import { LIME } from "./three/materials";

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Model() {
  if (!MODEL_URL) return <Headphones />;
  return (
    <ModelBoundary fallback={<Headphones />}>
      <Suspense fallback={<Headphones />}>
        <GltfHeadphones url={MODEL_URL} />
      </Suspense>
    </ModelBoundary>
  );
}

/** Studio set: one wide soft key, a cool fill strip, a top-back strip and a thin lime rim card */
function Studio({ lowPower }: { lowPower: boolean }) {
  return (
    <Environment resolution={lowPower ? 128 : 256} frames={1}>
      <Lightformer form="rect" intensity={2.4} color="#fff3e4" position={[2.6, 4, 3.6]} scale={[5, 3, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={1.1} color="#eef2f4" position={[-5, 1, 2]} scale={[1.4, 6, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={1.5} color="#ffffff" position={[0, 3.2, -5]} scale={[9, 0.7, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={1.3} color={LIME} position={[-3, 0.4, -4.2]} scale={[0.5, 5, 1]} target={[0, 0, 0]} />
      <Lightformer form="ring" intensity={0.7} color="#ffffff" position={[4.2, -1.2, 3]} scale={1.4} target={[0, 0, 0]} />
    </Environment>
  );
}

/** Lets the configurator export a clean, centred PNG of the current view */
function CaptureBridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    stage.capture = () => {
      const cam = camera as THREE.PerspectiveCamera;
      const view = cam.view?.enabled ? { ...cam.view } : null;
      if (view) cam.clearViewOffset();
      gl.render(scene, cam);
      const url = gl.domElement.toDataURL("image/png");
      if (view) cam.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
      return url;
    };
    return () => {
      stage.capture = null;
    };
  }, [gl, scene, camera]);
  return null;
}

/**
 * Light effects live on layer 1: the main camera sees them, the contact-shadow camera (layer 0 only)
 * does not, so glowing rings, bars and floor points never print dark spots on the floor.
 */
function EffectsLayer({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const { camera } = useThree();
  useEffect(() => {
    camera.layers.enable(1);
    group.current?.traverse((o) => o.layers.set(1));
  }, [camera]);
  return <group ref={group}>{children}</group>;
}

/** Reports the loading progress of the 3D assets (GLB models) to the page's loading screen */
function ProgressBridge({ onProgress }: { onProgress?: (p: number) => void }) {
  const { progress } = useProgress();
  useEffect(() => onProgress?.(progress), [progress, onProgress]);
  return null;
}

/** Tells the page the first frame is on screen (hides the loading screen) */
function ReadySignal({ onReady }: { onReady?: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    onReady?.();
  });
  return null;
}

function detectLowPower() {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = window.innerWidth < 820;
  const cores = navigator.hardwareConcurrency ?? 8;
  return coarse || small || cores <= 4;
}

function HeadphonesScene({ onReady, onProgress }: { onReady?: () => void; onProgress?: (p: number) => void }) {
  // Quality is decided once, before any child reads it.
  const [lowPower] = useState(() => {
    stage.lowPower = detectLowPower();
    stage.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return stage.lowPower;
  });
  // Resolution adapts to the measured frame rate: lowered when frames drop, raised back when it recovers
  const maxDpr = lowPower ? 1.5 : 1.75;
  const [dpr, setDpr] = useState(maxDpr);

  return (
    <Canvas
      dpr={dpr}
      shadows={lowPower ? false : "soft"}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0.4, 7], fov: 30, near: 0.1, far: 60 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
      style={{ width: "100%", height: "100%", touchAction: "pan-y" }}
      fallback={<div className="canvasFallback">Ce navigateur ne prend pas en charge WebGL : le modèle 3D ne peut pas s&apos;afficher.</div>}
    >
      <PerformanceMonitor
        flipflops={3}
        onDecline={() => setDpr((d) => Math.max(1, d - 0.25))}
        onIncline={() => setDpr((d) => Math.min(maxDpr, d + 0.25))}
        onFallback={() => setDpr(1)}
      />
      <Studio lowPower={lowPower} />
      <Rig>
        <Model />
        <Annotations />
        <ModelBoundary fallback={null}>
          <Suspense fallback={null}>
            <NovaDock />
          </Suspense>
        </ModelBoundary>
      </Rig>
      <ContactShadows
        position={[0, -1.78, 0]}
        opacity={0.55}
        scale={8}
        blur={2.8}
        far={2.6}
        resolution={lowPower ? 256 : 512}
        color="#000000"
      />
      <EffectsLayer>
        <WaveField />
        <Atmosphere />
        <SoundStage />
        <GameRings />
      </EffectsLayer>
      <CaptureBridge />
      <ProgressBridge onProgress={onProgress} />
      <ReadySignal onReady={onReady} />
    </Canvas>
  );
}

export default memo(HeadphonesScene);
