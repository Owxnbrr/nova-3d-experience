"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "./store";
import { CUP, EXPLODE, MODEL_OFFSET_Y, partProgress } from "./Headphones";

type Dir = "left" | "right" | "up" | "down";
type Box = { x0: number; x1: number; y0: number; y1: number };
type Size = { w: number; h: number };
type Point = { x: number; y: number };

/** Design tour: anchors on real parts of the model (model space, offset included); `dir` is the preferred side */
const DESIGN = [
  { label: "Coussin d'arceau gainé de cuir", at: [0.35, 1.26, 0.1], dir: "right" },
  { label: "Coussinets épais, intérieur rembourré", at: [-0.82, -0.9, 0.44], dir: "left" },
  { label: "Articulation en aluminium usiné", at: [1.12, -0.8, 0.6], dir: "right" },
  { label: "Plaque brossée, logo gravé", at: [1.25, -0.62, 0], dir: "right" },
] as const satisfies ReadonlyArray<{ label: string; at: readonly [number, number, number]; dir: Dir }>;

/**
 * Exploded view (right cup): local depth of each part, the top of the part, and the side of its label.
 * Labels alternate above and below the parts, so neighbours never share a row.
 */
const TECH = [
  { label: "Coussinet", z: -0.16, top: 0.6, move: EXPLODE.pad, dir: "up" },
  { label: "Grille acoustique", z: -0.04, top: 0.5, move: EXPLODE.baffle, dir: "down" },
  { label: "Transducteur", z: 0.04, top: 0.28, move: EXPLODE.driver, dir: "up" },
  { label: "Coque", z: 0.11, top: 0.63, move: null, dir: "down" },
  { label: "Plaque brossée", z: 0.226, top: 0.49, move: EXPLODE.plate, dir: "up" },
] as const;

/** px kept between labels and from the screen edges */
const GAP = 8;
/** Half the anchor dot */
const DOT = 4;
/** Leader lengths tried for an exploded-view label before giving up */
const LEVELS = 5;

const fade = (value: number, index: number, step: number, span: number) =>
  THREE.MathUtils.clamp((value - index * step) / span, 0, 1);

function overlaps(b: Box, boxes: Box[], count: number) {
  for (let k = 0; k < count; k++) {
    const o = boxes[k];
    if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return true;
  }
  return false;
}

/** Screen box of a vertical label (text centred on x) with a leader `len` px long, widened by `grow` */
function verticalBox(out: Box, p: Point, up: boolean, size: Size, len: number, grow: number) {
  const top = up ? p.y - DOT - len - size.h : p.y + DOT + len;
  out.x0 = p.x - size.w / 2 - GAP / 2 - grow;
  out.x1 = p.x + size.w / 2 + GAP / 2 + grow;
  out.y0 = top - GAP / 2 - grow;
  out.y1 = top + size.h + GAP / 2 + grow;
  return out;
}

function measure(els: Array<HTMLDivElement | null>): Size[] {
  return els.map((el) => {
    const text = el?.lastElementChild as HTMLElement | null | undefined;
    return { w: text?.offsetWidth ?? 0, h: text?.offsetHeight ?? 0 };
  });
}

function setDir(el: HTMLDivElement, dir: Dir) {
  if (el.dataset.dir === dir) return;
  el.dataset.dir = dir;
  el.className = `anno anno-${dir}`;
}

function Label({ text, dir, innerRef }: { text: string; dir: Dir; innerRef: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={innerRef} className={`anno anno-${dir}`} data-dir={dir} style={{ opacity: 0, visibility: "hidden" }}>
      <span className="annoDot" />
      <span className="annoLine" />
      <span className="annoText">{text}</span>
    </div>
  );
}

export default function Annotations() {
  const { camera, size } = useThree();
  const design = useRef<Array<HTMLDivElement | null>>([]);
  const designGroups = useRef<Array<THREE.Group | null>>([]);
  const tech = useRef<Array<HTMLDivElement | null>>([]);
  const techGroups = useRef<Array<THREE.Group | null>>([]);
  // Layout scratch, reused every frame
  const scratch = useRef({
    v: new THREE.Vector3(),
    point: { x: 0, y: 0 } as Point,
    points: TECH.map((): Point => ({ x: 0, y: 0 })),
    order: TECH.map((_, i) => i),
    boxes: TECH.map((): Box => ({ x0: 0, x1: 0, y0: 0, y1: 0 })),
    probe: { x0: 0, x1: 0, y0: 0, y1: 0 } as Box,
    levels: TECH.map(() => 0),
    designBoxes: DESIGN.map((): Box => ({ x0: 0, x1: 0, y0: 0, y1: 0 })),
    designHidden: DESIGN.map(() => false),
    sizes: { width: 0, design: [] as Size[], tech: [] as Size[] },
  });

  useFrame(() => {
    const r = stage.rig;
    const s = scratch.current;
    const mobile = size.width <= 760;

    const apply = (el: HTMLDivElement | null, o: number) => {
      if (!el) return;
      const v = Math.round(o * 100) / 100;
      if (el.dataset.o === String(v)) return;
      el.dataset.o = String(v);
      el.style.opacity = String(v);
      el.style.visibility = v > 0 ? "visible" : "hidden";
      el.style.setProperty("--draw", String(v));
    };
    // Same projection drei's <Html> uses this frame, so the layout matches what is on screen
    const project = (o: THREE.Object3D, out: Point) => {
      s.v.setFromMatrixPosition(o.matrixWorld).project(camera);
      out.x = (s.v.x * 0.5 + 0.5) * size.width;
      out.y = (-s.v.y * 0.5 + 0.5) * size.height;
      return out;
    };
    // Text sizes, measured once the labels are in use (fonts loaded) and again when the viewport changes
    const sizes = () => {
      if (s.sizes.width !== size.width) {
        s.sizes = { width: size.width, design: measure(design.current), tech: measure(tech.current) };
        if ([...s.sizes.design, ...s.sizes.tech].some((m) => m.w === 0)) s.sizes.width = 0;
      }
      return s.sizes;
    };

    // A label whose part is out of frame (close-ups) is hidden rather than left dangling at the edge
    const inFrame = (p: Point) => p.x >= GAP && p.x <= size.width - GAP && p.y >= GAP && p.y <= size.height - GAP;

    // --- Design tour: each label keeps its preferred side unless it would leave the screen,
    // and stays hidden while it has room on neither side or would cover an earlier label
    if (r.annot <= 0) design.current.forEach((el) => apply(el, 0));
    else {
      const { design: dims } = sizes();
      const line = (mobile ? 28 : 56) + 2 * DOT;
      let placed = 0;
      DESIGN.forEach((a, i) => {
        const el = design.current[i];
        const g = designGroups.current[i];
        if (!el || !g) return;
        const p = project(g, s.point);
        const dim = dims[i];
        let dir: Dir | null = null;
        if (dim && inFrame(p)) {
          const reach = dim.w + line;
          const fits = (d: Dir, margin: number) =>
            d === "left" ? p.x - reach - margin >= GAP : p.x + reach + margin <= size.width - GAP;
          const current = el.dataset.dir as Dir;
          const other: Dir = a.dir === "left" ? "right" : "left";
          // going back to the preferred side needs room to spare, so a label never flickers at the edge
          if (current === a.dir) dir = fits(a.dir, 0) ? a.dir : fits(other, 0) ? other : null;
          else dir = fits(a.dir, 24) ? a.dir : fits(current, 0) ? current : null;
          if (dir) {
            const grow = s.designHidden[i] ? 6 : 0;
            const b = s.designBoxes[placed];
            b.x0 = (dir === "left" ? p.x - reach : p.x - DOT) - grow;
            b.x1 = (dir === "left" ? p.x + DOT : p.x + reach) + grow;
            b.y0 = p.y - dim.h / 2 - GAP / 2 - grow;
            b.y1 = p.y + dim.h / 2 + GAP / 2 + grow;
            if (overlaps(b, s.designBoxes, placed)) dir = null;
            else {
              placed++;
              setDir(el, dir);
            }
          }
        }
        s.designHidden[i] = !dir;
        apply(el, dir ? fade(r.annot, i, 0.14, 0.4) : 0);
      });
    }

    // --- Exploded view: each label takes the shortest leader that keeps it clear of the others
    if (r.techAnnot > 0) {
      const { tech: dims } = sizes();
      const base = mobile ? 14 : 24;
      TECH.forEach((_, i) => {
        const g = techGroups.current[i];
        if (g) project(g, s.points[i]);
      });
      s.order.sort((a, b) => s.points[a].x - s.points[b].x);
      let placed = 0;
      for (let k = 0; k < s.order.length; k++) {
        const i = s.order[k];
        const el = tech.current[i];
        const dim = dims[i];
        if (!el || !dim) continue;
        const up = TECH[i].dir === "up";
        const step = dim.h + GAP;
        let level = LEVELS - 1;
        for (let l = 0; l < LEVELS; l++) {
          // shortening the leader requires a clear margin, so a label does not hop between two lengths
          const grow = l < s.levels[i] ? 6 : 0;
          if (!overlaps(verticalBox(s.probe, s.points[i], up, dim, base + l * step, grow), s.boxes, placed)) {
            level = l;
            break;
          }
        }
        s.levels[i] = level;
        verticalBox(s.boxes[placed++], s.points[i], up, dim, base + level * step, 0);
        const len = String(base + level * step);
        if (el.dataset.len !== len) {
          el.dataset.len = len;
          el.style.setProperty("--len", `${len}px`);
        }
      }
    } else if (s.levels.some((l) => l > 0)) {
      s.levels.fill(0);
    }

    // --- Exploded view anchors follow their part (applied to the next frame)
    const slider = EXPLODE.slider.y * partProgress(r.explode, EXPLODE.slider.delay);
    TECH.forEach((part, i) => {
      const g = techGroups.current[i];
      if (g) {
        const travel = part.move ? part.move.z * partProgress(r.explode, part.move.delay) : 0;
        const edge = part.dir === "up" ? part.top : -part.top;
        // right cup: local +Z points to world +X
        g.position.set(CUP.x + part.z + travel, CUP.y + MODEL_OFFSET_Y + slider + edge, 0);
      }
      apply(tech.current[i], r.techAnnot > 0 && inFrame(s.points[i]) ? fade(r.techAnnot, i, 0.1, 0.35) : 0);
    });
  });

  return (
    <>
      {DESIGN.map((a, i) => (
        <group key={a.label} position={a.at} ref={(g) => { designGroups.current[i] = g; }}>
          <Html zIndexRange={[12, 0]} pointerEvents="none">
            <Label text={a.label} dir={a.dir} innerRef={(el) => { design.current[i] = el; }} />
          </Html>
        </group>
      ))}
      {TECH.map((part, i) => (
        <group key={part.label} ref={(g) => { techGroups.current[i] = g; }}>
          <Html zIndexRange={[12, 0]} pointerEvents="none">
            <Label text={part.label} dir={part.dir} innerRef={(el) => { tech.current[i] = el; }} />
          </Html>
        </group>
      ))}
    </>
  );
}
