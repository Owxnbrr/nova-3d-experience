import * as THREE from "three";

// Procedural textures drawn once on a canvas (client only), cached for the lifetime of the page.
// Seeded so every load produces the same surfaces.

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext("2d")! };
}

function finish(t: THREE.Texture, opts: { color?: boolean; repeat?: [number, number] } = {}) {
  t.colorSpace = opts.color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...opts.repeat);
  }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, THREE.Texture>();
function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

/** Roughness map with fine streaks along U: brushed aluminium on bands, forks and sliders */
export const brushedLinear = () =>
  cached("brushedLinear", () => {
    const { c, ctx } = canvas(512, 256);
    const r = rng(7);
    ctx.fillStyle = "rgb(214,214,214)";
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) {
      const y = r() * 256;
      const v = 170 + r() * 85;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.18 + r() * 0.3})`;
      ctx.fillRect(r() * 512 - 256, y, 120 + r() * 520, 0.6 + r() * 0.9);
    }
    return finish(new THREE.CanvasTexture(c), { repeat: [6, 1] });
  });

/** Concentric brushing for the outer plates: anisotropy direction (RG) + strength (B) */
export const brushedRadialAniso = () =>
  cached("brushedRadialAniso", () => {
    const size = 256;
    const { c, ctx } = canvas(size, size);
    const img = ctx.createImageData(size, size);
    const half = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const du = x - half;
        const dv = half - y; // canvas Y runs opposite to texture V
        const len = Math.hypot(du, dv) || 1;
        const tu = -dv / len;
        const tv = du / len;
        const i = (y * size + x) * 4;
        img.data[i] = (tu * 0.5 + 0.5) * 255;
        img.data[i + 1] = (tv * 0.5 + 0.5) * 255;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finish(new THREE.CanvasTexture(c));
  });

/** Concentric roughness rings matching the anisotropy map */
export const brushedRadialRough = () =>
  cached("brushedRadialRough", () => {
    const size = 512;
    const { c, ctx } = canvas(size, size);
    const r = rng(11);
    ctx.fillStyle = "rgb(220,220,220)";
    ctx.fillRect(0, 0, size, size);
    for (let rad = 2; rad < size * 0.72; rad += 0.8 + r() * 1.6) {
      const v = 180 + r() * 75;
      ctx.strokeStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.35})`;
      ctx.lineWidth = 0.5 + r();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    return finish(new THREE.CanvasTexture(c));
  });

/** Leather grain used as a bump map on the headband cushion and ear pads */
export const leatherGrain = () =>
  cached("leatherGrain", () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(23);
    ctx.fillStyle = "rgb(128,128,128)";
    ctx.fillRect(0, 0, 512, 512);
    ctx.filter = "blur(1.2px)";
    for (let i = 0; i < 5200; i++) {
      const v = 60 + r() * 150;
      ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
      ctx.beginPath();
      ctx.ellipse(r() * 512, r() * 512, 2 + r() * 5, 2 + r() * 4, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    return finish(new THREE.CanvasTexture(c), { repeat: [3, 3] });
  });

/** Very low contrast blotches: breaks the "plastic" uniformity of painted metal */
export const microRoughness = () =>
  cached("microRoughness", () => {
    const { c, ctx } = canvas(256, 256);
    const r = rng(41);
    ctx.fillStyle = "rgb(236,236,236)";
    ctx.fillRect(0, 0, 256, 256);
    ctx.filter = "blur(6px)";
    for (let i = 0; i < 140; i++) {
      const v = 200 + r() * 55;
      ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
      ctx.beginPath();
      ctx.arc(r() * 256, r() * 256, 6 + r() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    return finish(new THREE.CanvasTexture(c), { repeat: [2, 2] });
  });

/** Acoustic fabric weave for the baffle behind the pads */
export const fabricWeave = () =>
  cached("fabricWeave", () => {
    const { c, ctx } = canvas(64, 64);
    ctx.fillStyle = "#0c0e0e";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#1d2120";
    for (let i = 0; i < 64; i += 4) {
      ctx.fillRect(i, 0, 2, 64);
      ctx.fillRect(0, i + 2, 64, 1);
    }
    return finish(new THREE.CanvasTexture(c), { color: true, repeat: [14, 14] });
  });

/** Soft radial light used for the halo behind the product */
export const haloTexture = () =>
  cached("halo", () => {
    const { c, ctx } = canvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, "rgba(214,245,150,0.85)");
    g.addColorStop(0.35, "rgba(199,242,100,0.28)");
    g.addColorStop(0.7, "rgba(120,160,70,0.06)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return finish(new THREE.CanvasTexture(c), { color: true });
  });

/** Round sprite for particles */
export const dotTexture = () =>
  cached("dot", () => {
    const { c, ctx } = canvas(32, 32);
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return finish(new THREE.CanvasTexture(c), { color: true });
  });

/** Personal engraving under the wordmark: alpha mask redrawn whenever the text changes */
export const ENGRAVING_ASPECT = 5;

export const engravingTexture = () =>
  cached("engraving", () => {
    const w = 640;
    const { c } = canvas(w, w / ENGRAVING_ASPECT);
    return finish(new THREE.CanvasTexture(c));
  });

export function drawEngraving(text: string) {
  const texture = engravingTexture();
  const c = texture.image as HTMLCanvasElement;
  const ctx = c.getContext("2d")!;
  const { width: w, height: h } = c;
  ctx.clearRect(0, 0, w, h);
  if (text) {
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${h * 0.5}px ${family}`;
    // Wide tracking, drawn letter by letter so it works in every browser
    const chars = [...text];
    const tracking = h * 0.16;
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
    const scale = Math.min(1, (w * 0.94) / total);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, 1);
    let x = -total / 2;
    chars.forEach((ch, i) => {
      ctx.fillText(ch, x, 0);
      x += widths[i] + tracking;
    });
    ctx.restore();
  }
  texture.needsUpdate = true;
}

/**
 * "N●VA" engraved wordmark as an alpha mask. The "O" is left empty: a lime LED sits there,
 * always at the exact centre of the texture whatever font ends up loaded.
 */
export const LOGO_ASPECT = 4;

export const logoTexture = () =>
  cached("logo", () => {
    const w = 512;
    const h = w / LOGO_ASPECT;
    const { c, ctx } = canvas(w, h);
    const texture = finish(new THREE.CanvasTexture(c));
    const draw = () => {
      const family = getComputedStyle(document.body).fontFamily || "sans-serif";
      const gap = h * 0.56;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${h * 0.62}px ${family}`;
      ctx.textAlign = "right";
      ctx.fillText("N", w / 2 - gap / 2, h / 2);
      ctx.textAlign = "left";
      ctx.fillText("VA", w / 2 + gap / 2, h / 2);
      // thin engraved ring around the LED
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = h * 0.035;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, h * 0.17, 0, Math.PI * 2);
      ctx.stroke();
      texture.needsUpdate = true;
    };
    draw();
    document.fonts?.ready.then(draw).catch(() => undefined);
    return texture;
  });
