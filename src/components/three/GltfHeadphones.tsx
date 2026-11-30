"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "./store";
import { useHeadphoneMaterials, type HeadphoneMaterials } from "./materials";
import { EXPLODE, partProgress } from "./Headphones";

/**
 * Optional custom model. Put a .glb in /public/models and set
 *   NEXT_PUBLIC_NOVA_MODEL_URL=/models/nova.glb
 * The procedural model stays as loading state and as fallback if the file fails.
 *
 * Conventions (object names in Blender, case-insensitive):
 *  - material by prefix: shell_, metal_, steel_, plate_, leather_, fabric_, rubber_, cone_, magnet_, led_
 *    (anything else keeps its own glTF material)
 *  - exploded view by name: pad_l / pad_r, baffle_l/r, driver_l/r, plate_l/r, cushion
 *    (the part moves along ±X, the axis of its cup; parents must not be rotated)
 *  - scale: about 2.6 units wide, centred on the origin, front facing +Z
 */
export const MODEL_URL = process.env.NEXT_PUBLIC_NOVA_MODEL_URL || null;

const MATERIAL_BY_PREFIX: Record<string, keyof HeadphoneMaterials> = {
  shell_: "shell",
  metal_: "edge",
  steel_: "steel",
  plate_: "plate",
  leather_: "leather",
  fabric_: "fabric",
  rubber_: "rubber",
  cone_: "cone",
  magnet_: "magnet",
  led_: "led",
};

const AXIAL_PARTS = { pad: EXPLODE.pad, baffle: EXPLODE.baffle, driver: EXPLODE.driver, plate: EXPLODE.plate };

type Moving = { obj: THREE.Object3D; base: THREE.Vector3; dir: THREE.Vector3; amount: number; delay: number };

export default function GltfHeadphones({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const mats = useHeadphoneMaterials();

  const { root, moving } = useMemo(() => {
    const root = scene.clone(true);
    const moving: Moving[] = [];
    root.traverse((obj) => {
      const name = obj.name.toLowerCase();
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const prefix = Object.keys(MATERIAL_BY_PREFIX).find((p) => name.startsWith(p));
        if (prefix) mesh.material = mats[MATERIAL_BY_PREFIX[prefix]];
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      const side = name.endsWith("_l") ? -1 : name.endsWith("_r") ? 1 : 0;
      for (const [part, spec] of Object.entries(AXIAL_PARTS)) {
        if (side && name.startsWith(part)) {
          moving.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(side, 0, 0), amount: spec.z, delay: spec.delay });
        }
      }
      if (name.startsWith("cushion")) {
        moving.push({ obj, base: obj.position.clone(), dir: new THREE.Vector3(0, 1, 0), amount: EXPLODE.cushion.y, delay: EXPLODE.cushion.delay });
      }
    });
    return { root, moving };
  }, [scene, mats]);

  useFrame(() => {
    const e = stage.rig.explode;
    for (const m of moving) m.obj.position.copy(m.base).addScaledVector(m.dir, m.amount * partProgress(e, m.delay));
  });

  return <primitive object={root} />;
}
