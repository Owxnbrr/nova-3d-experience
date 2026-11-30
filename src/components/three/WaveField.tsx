"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "./store";
import { LIME } from "./materials";

export const FLOOR_Y = -1.78;
const RIPPLES = 6;
const RADIUS = 9;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uLevel;
  uniform float uRadius;
  uniform vec4 uRipples[${RIPPLES}];
  attribute float aSeed;
  varying float vGlow;
  varying float vFade;

  void main() {
    vec3 p = position;
    float d = length(p.xz);

    // Slow breathing wave travelling out from the product, stronger with the sound level
    float h = sin(d * 2.4 - uTime * 1.5) * 0.05 * (0.35 + uLevel) * exp(-d * 0.16);

    // Ripples: a wave front leaving each impact point, fading with age
    for (int i = 0; i < ${RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age > 0.0 && age < 4.0) {
        float rd = distance(p.xz, r.xy);
        float front = age * 2.2;
        float band = exp(-pow((rd - front) * 2.0, 2.0));
        h += sin((rd - front) * 7.0) * band * 0.15 * r.w * (1.0 - age / 4.0);
      }
    }

    p.y += h;
    vGlow = clamp(abs(h) * 9.0, 0.0, 1.0);
    vFade = 1.0 - smoothstep(uRadius * 0.35, uRadius, d);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (0.7 + 0.6 * fract(aSeed * 7.13)) / -mv.z;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  varying float vGlow;
  varying float vFade;

  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, r);
    vec3 color = mix(uColorA, uColorB, vGlow);
    gl_FragColor = vec4(color, soft * vFade * uOpacity * (0.32 + 0.68 * vGlow));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Floor of luminous points, displaced on the GPU: a breathing wave from the product,
 * ripples under the mouse, under the orbiting sound source and on every hit in the mini-game.
 */
export default function WaveField() {
  const { gl } = useThree();
  const points = useRef<THREE.Points>(null);
  const spawn = useRef({ index: 0, last: -10, x: 1e3, z: 1e3 });

  const tools = useMemo(
    () => ({
      raycaster: new THREE.Raycaster(),
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y),
      hit: new THREE.Vector3(),
      ndc: new THREE.Vector2(),
    }),
    []
  );

  const res = useMemo(() => {
    const n = stage.lowPower ? 92 : 150;
    const size = RADIUS * 2;
    const positions = new Float32Array(n * n * 3);
    const seeds = new Float32Array(n * n);
    let seed = 9;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const step = size / (n - 1);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const k = i * n + j;
        positions[k * 3] = -RADIUS + i * step + (rand() - 0.5) * step * 0.5;
        positions[k * 3 + 1] = 0;
        positions[k * 3 + 2] = -RADIUS + j * step + (rand() - 0.5) * step * 0.5;
        seeds[k] = rand();
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), RADIUS * 1.5);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 34 },
        uPixelRatio: { value: 1 },
        uLevel: { value: 0 },
        uRadius: { value: RADIUS },
        uOpacity: { value: 0 },
        uRipples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0)) },
        uColorA: { value: new THREE.Color("#cfd8cf") },
        uColorB: { value: new THREE.Color(LIME) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry, material };
  }, []);

  useEffect(
    () => () => {
      res.geometry.dispose();
      res.material.dispose();
    },
    [res]
  );

  useFrame((state, delta) => {
    const r = stage.rig;
    const u = res.material.uniforms;
    const t = state.clock.elapsedTime;
    const opacity = r.field * stage.intro.reveal;
    u.uOpacity.value = opacity;
    u.uPixelRatio.value = gl.getPixelRatio();
    u.uTime.value = stage.reducedMotion ? 0 : t;
    const level = Math.max(stage.audio.level * 1.6, stage.immersion ? 0.45 : 0, r.eq * 0.35);
    u.uLevel.value = THREE.MathUtils.damp(u.uLevel.value, level, 4, delta);
    if (points.current) points.current.visible = opacity > 0.004;

    const ripples = u.uRipples.value as THREE.Vector4[];
    const s = spawn.current;
    const add = (x: number, z: number, strength: number) => {
      ripples[s.index].set(x, z, t, strength);
      s.index = (s.index + 1) % RIPPLES;
    };

    // Requested ripples (sound source, mini-game hits)
    while (stage.ripples.length) {
      const q = stage.ripples.shift()!;
      if (!stage.reducedMotion && opacity > 0.01) add(q.x, q.z, q.s);
    }

    // Mouse ripples: where the pointer crosses the floor, at most a few per second
    const now = performance.now() / 1000;
    if (stage.reducedMotion || opacity < 0.05 || now - stage.pointer.moved > 0.12 || t - s.last < 0.16) return;
    tools.ndc.set(stage.pointer.x, stage.pointer.y);
    tools.raycaster.setFromCamera(tools.ndc, state.camera);
    if (!tools.raycaster.ray.intersectPlane(tools.plane, tools.hit)) return;
    const { x, z } = tools.hit;
    if (Math.hypot(x, z) > RADIUS * 0.8 || Math.hypot(x - s.x, z - s.z) < 0.55) return;
    s.x = x;
    s.z = z;
    s.last = t;
    add(x, z, 0.7);
  });

  return <points ref={points} geometry={res.geometry} material={res.material} position={[0, FLOOR_Y, 0]} frustumCulled={false} />;
}
