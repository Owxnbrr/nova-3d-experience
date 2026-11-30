// Renders the NOVA presentation video, frame by frame, from the running site.
//
// The page's clock is virtual (performance.now, Date.now, requestAnimationFrame, timers): every frame
// advances it by exactly 1/fps, so the video is perfectly smooth whatever the machine. The script
// scrolls, drags and clicks on a fixed schedule, overlays captions in the site's style and pipes the
// frames to ffmpeg.
//
// 1. Serve a production build:  npm run build && npm run start -- -p 3001
// 2. From the project root:
//      node tools/video/render.mjs --format wide       → video/nova-16x9.mp4 (1920×1080)
//      node tools/video/render.mjs --format portrait   → video/nova-4x5.mp4  (1080×1350)
//    Options: --stills 5,15.5,33 (PNG checks instead of a video), --from/--to (seconds),
//             --fps 60, --url http://localhost:3001/, --chrome <path to chrome.exe>

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";

const { values: opt } = parseArgs({
  options: {
    format: { type: "string", default: "wide" },
    url: { type: "string", default: "http://localhost:3001/" },
    fps: { type: "string", default: "60" },
    from: { type: "string", default: "0" },
    to: { type: "string" },
    stills: { type: "string" },
    chrome: { type: "string", default: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" },
  },
});

const FORMATS = {
  wide: { width: 1920, height: 1080, file: "nova-16x9.mp4" },
  portrait: { width: 1080, height: 1350, file: "nova-4x5.mp4" },
};
const format = FORMATS[opt.format];
if (!format) throw new Error(`--format must be one of ${Object.keys(FORMATS).join(", ")}`);
const FPS = Number(opt.fps);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(ROOT, "video");
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------------------------
// Scenario (seconds). Scroll targets are a section id and the progress through its sticky travel.

const DURATION = 46;

const SCROLL = [
  [0, "hero", 0],
  [8.6, "hero", 0],
  [13.0, "design", 0.55],
  [14.2, "design", 0.62],
  [17.0, "technology", 0.3],
  [20.5, "technology", 0.66],
  [22.5, "technology", 0.98],
  [25.0, "immersion", 0.5],
  [28.0, "sound", 0.55],
  [30.5, "finishes", 0.5],
  [38.6, "finishes", 0.5],
  [41.6, "final", 1],
  [DURATION, "final", 1],
];

/** [start, end, text, align]: captions sit under the logo, the closing address is centred */
const CAPTIONS = [
  [5.0, 9.4, "Modélisé entièrement en code", "left"],
  [10.4, 14.4, "Annotations ancrées sur les pièces", "left"],
  [15.8, 21.8, "Vue éclatée pilotée par le scroll", "left"],
  [25.6, 29.8, "Son binaural généré en direct", "left"],
  [31.0, 38.4, "Configurateur en temps réel", "left"],
  [41.8, DURATION, "nova-steel-gamma.vercel.app", "center"],
];

/** Page actions, run at the first frame at or after their time */
const ACTIONS = [
  [31.2, { finish: "Copper" }],
  [33.4, { finish: "Silver" }],
  [35.4, { focus: true }],
  ...[..."NOVA 01"].map((_, i, all) => [35.9 + i * 0.17, { type: all.slice(0, i + 1).join("") }]),
  [38.2, { blur: true }],
];

/** Mouse path in the hero (fractions of the viewport): press, drag the product round, release, come back */
const DRAG =
  opt.format === "portrait"
    ? { from: [0.64, 0.3], to: [0.36, 0.32], rest: [0.5, 0.32] }
    : { from: [0.68, 0.5], to: [0.42, 0.53], rest: [0.5, 0.5] };
const DRAG_TIME = { down: 5.2, up: 6.4, rest: 7.6 };

// ---------------------------------------------------------------------------------------------

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));
const lerp = (a, b, k) => a + (b - a) * k;

function scrollAt(t, sections) {
  const y = ([, id, at]) => sections[id].top + at * sections[id].travel;
  for (let i = 1; i < SCROLL.length; i++) {
    const [t0] = SCROLL[i - 1];
    const [t1] = SCROLL[i];
    if (t <= t1) return Math.round(lerp(y(SCROLL[i - 1]), y(SCROLL[i]), smooth((t - t0) / (t1 - t0))));
  }
  return Math.round(y(SCROLL[SCROLL.length - 1]));
}

function captionsAt(t) {
  return CAPTIONS.map(([t0, t1, text, align]) => {
    const a = smooth((t - t0) / 0.45);
    const b = t1 >= DURATION ? 0 : smooth((t - (t1 - 0.35)) / 0.35);
    return { text, align, o: Math.round(a * (1 - b) * 1000) / 1000, dy: Math.round((1 - a) * 14 - b * 8) };
  }).filter((c) => c.o > 0);
}

const fadeAt = (t) => smooth((t - (DURATION - 0.8)) / 0.8);

function mouseAt(t) {
  const p = (pt) => [pt[0] * format.width, pt[1] * format.height];
  if (t < DRAG_TIME.down) return { at: p(DRAG.from), down: false };
  if (t < DRAG_TIME.up) {
    const k = smooth((t - DRAG_TIME.down) / (DRAG_TIME.up - DRAG_TIME.down));
    const [a, b] = [p(DRAG.from), p(DRAG.to)];
    return { at: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], down: true };
  }
  const k = smooth((t - DRAG_TIME.up) / (DRAG_TIME.rest - DRAG_TIME.up));
  const [a, b] = [p(DRAG.to), p(DRAG.rest)];
  return { at: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], down: false };
}

// ---------------------------------------------------------------------------------------------
// In the page: virtual clock + film helpers (installed before any site script runs)

function installFilm() {
  const epoch = Date.now();
  let now = 0;
  let rafs = new Map();
  let rafSeq = 0;
  const timers = new Map();
  let timerSeq = 0;

  performance.now = () => now;
  Date.now = () => epoch + now;
  window.requestAnimationFrame = (cb) => {
    rafs.set(++rafSeq, cb);
    return rafSeq;
  };
  window.cancelAnimationFrame = (id) => void rafs.delete(id);
  window.setTimeout = (fn, ms, ...a) => {
    timers.set(++timerSeq, { fn, at: now + Math.max(0, Number(ms) || 0), every: 0, a });
    return timerSeq;
  };
  window.setInterval = (fn, ms, ...a) => {
    const every = Math.max(1, Number(ms) || 0);
    timers.set(++timerSeq, { fn, at: now + every, every, a });
    return timerSeq;
  };
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);

  const run = (fn, a) => {
    try {
      if (typeof fn === "function") fn(...a);
    } catch (e) {
      console.error(e);
    }
  };
  const advance = (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 2000; guard++) {
      let id = 0;
      let next = null;
      for (const [k, v] of timers) if (v.at <= end && (!next || v.at < next.at)) [id, next] = [k, v];
      if (!next) break;
      now = Math.max(now, next.at);
      if (next.every) next.at += next.every;
      else timers.delete(id);
      run(next.fn, next.a);
    }
    now = end;
    const due = rafs;
    rafs = new Map();
    for (const cb of due.values()) run(cb, [now]);
  };
  // Lets React commit what the frame scheduled (its scheduler posts messages, not timers)
  const settle = () =>
    new Promise((done) => {
      let left = 3;
      const ch = new MessageChannel();
      ch.port1.onmessage = () => (--left ? ch.port2.postMessage(0) : done());
      ch.port2.postMessage(0);
    });

  let overlay = null;
  const setup = () => {
    const style = document.createElement("style");
    style.textContent = `
      html { scroll-behavior: auto !important; }
      .loader { display: none !important; }
      *, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }
      #film { position: fixed; inset: 0; z-index: 400; pointer-events: none; }
      #film .cap {
        position: absolute; left: var(--gutter); top: calc(var(--header) + 26px);
        display: flex; align-items: center; gap: 0.55em; white-space: nowrap;
        padding: 0.55em 1em 0.55em 0.8em; border-radius: 999px;
        font: 500 ${Math.round(Math.min(innerWidth, innerHeight) / 46)}px/1.2 var(--font-sans), system-ui, sans-serif;
        letter-spacing: -0.01em; color: #eef1ea;
        background: rgba(10, 12, 12, 0.74); border: 1px solid rgba(238, 241, 234, 0.14);
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      }
      #film .cap.center { left: 50%; }
      #film .cap::before { content: ""; width: 0.42em; height: 0.42em; border-radius: 50%; background: #c7f264; }
      #film .fade { position: absolute; inset: 0; background: #000; opacity: 0; }`;
    document.head.append(style);
    overlay = document.createElement("div");
    overlay.id = "film";
    overlay.innerHTML = `<div class="fade"></div>`;
    document.body.append(overlay);
  };

  const sections = () =>
    Object.fromEntries(
      [...document.querySelectorAll(".chapter")].map((s) => {
        const top = s.getBoundingClientRect().top + window.scrollY;
        return [s.id, { top, travel: Math.max(0, s.offsetHeight - innerHeight) }];
      })
    );

  const ready = () => !!document.querySelector(".stage canvas") && !!document.querySelector(".loader.loaderDone");

  const act = (a) => {
    const input = document.querySelector(".engraveField input");
    if (a.finish) [...document.querySelectorAll(".atelier .finish")].find((b) => b.textContent.trim() === a.finish)?.click();
    if (a.focus) input?.focus();
    if (a.blur) input?.blur();
    if (a.type != null && input) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, a.type);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };

  const frame = async (s, dt) => {
    s.actions.forEach(act);
    window.scrollTo({ top: s.y, behavior: "instant" });
    window.dispatchEvent(new Event("scroll"));
    const caps = overlay.querySelectorAll(".cap");
    s.captions.forEach((c, i) => {
      let el = caps[i];
      if (!el) {
        el = document.createElement("div");
        el.className = "cap";
        overlay.append(el);
      }
      if (el.textContent !== c.text) el.textContent = c.text;
      el.className = c.align === "center" ? "cap center" : "cap";
      el.style.opacity = String(c.o);
      el.style.transform = `translate(${c.align === "center" ? "-50%" : "0"}, ${c.dy}px)`;
    });
    for (let i = s.captions.length; i < caps.length; i++) caps[i].remove();
    overlay.querySelector(".fade").style.opacity = String(s.fade);
    advance(dt);
    await settle();
  };

  window.__film = { advance, settle, setup, sections, ready, frame };
}

// ---------------------------------------------------------------------------------------------

const browser = await puppeteer.launch({
  executablePath: opt.chrome,
  headless: true,
  defaultViewport: { width: format.width, height: format.height, deviceScaleFactor: 1 },
  args: [
    `--window-size=${format.width},${format.height}`,
    "--hide-scrollbars",
    "--mute-audio",
    "--ignore-gpu-blocklist",
    "--enable-gpu-rasterization",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});

try {
  const page = await browser.newPage();
  page.on("console", (m) => m.type() === "error" && console.error("[page]", m.text()));
  page.on("pageerror", (e) => console.error("[page]", e.message));
  await page.evaluateOnNewDocument(installFilm);
  await page.goto(opt.url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready.then(() => true));

  // Warm-up: run the clock until the studio is on screen (React reveals the lazy 3D scene on a timer).
  // The site's intro starts on that first frame, so the film starts with it.
  const started = Date.now();
  while (!(await page.evaluate(() => window.__film.ready()))) {
    if (Date.now() - started > 60000) {
      const state = await page.evaluate(() => ({
        film: typeof window.__film,
        canvas: !!document.querySelector(".stage canvas"),
        fallback: document.querySelector(".canvasFallback")?.textContent ?? null,
        loader: document.querySelector(".loader")?.className ?? null,
        webgl: !!document.createElement("canvas").getContext("webgl2"),
      }));
      throw new Error(`The scene did not start within 60 s: ${JSON.stringify(state)}`);
    }
    await page.evaluate((dt) => (window.__film.advance(dt), window.__film.settle()), 1000 / FPS);
    await new Promise((r) => setTimeout(r, 30));
  }
  await page.waitForNetworkIdle({ idleTime: 800, timeout: 60000 }).catch(() => {});
  await page.evaluate(() => window.__film.setup());
  const sections = await page.evaluate(() => window.__film.sections());

  const stills = opt.stills ? opt.stills.split(",").map(Number).sort((a, b) => a - b) : null;
  const from = Math.round(Number(opt.from) * FPS);
  const to = Math.round((opt.to != null ? Number(opt.to) : stills ? Math.max(...stills) + 0.01 : DURATION) * FPS);
  const stillFrames = new Set(stills?.map((s) => Math.round(s * FPS)));

  let ffmpeg = null;
  if (!stills) {
    const file = resolve(OUT, opt.from !== "0" || opt.to ? format.file.replace(".mp4", `-${opt.from}-${opt.to ?? DURATION}.mp4`) : format.file);
    ffmpeg = spawn(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
        // JPEG frames are full-range BT.601: convert to the limited-range BT.709 every player expects
        "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
        "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high",
        "-movflags", "+faststart", file],
      { stdio: ["pipe", "inherit", "inherit"] }
    );
    console.log(`→ ${file}`);
  }

  const mouse = { down: false };
  const t0 = Date.now();
  let actionIndex = 0;
  for (let f = 0; f < to; f++) {
    const t = f / FPS;
    const m = mouseAt(t);
    await page.mouse.move(m.at[0], m.at[1]);
    if (m.down && !mouse.down) await page.mouse.down();
    if (!m.down && mouse.down) await page.mouse.up();
    mouse.down = m.down;

    const actions = [];
    while (actionIndex < ACTIONS.length && ACTIONS[actionIndex][0] <= t) actions.push(ACTIONS[actionIndex++][1]);
    const state = { y: scrollAt(t, sections), captions: captionsAt(t), fade: fadeAt(t), actions };
    await page.evaluate((s, dt) => window.__film.frame(s, dt), state, 1000 / FPS);

    if (stills && stillFrames.has(f)) {
      const png = resolve(OUT, `still-${opt.format}-${t.toFixed(2)}s.png`);
      writeFileSync(png, await page.screenshot({ type: "png" }));
      console.log(`still ${png}`);
    } else if (ffmpeg && f >= from) {
      const jpg = await page.screenshot({ type: "jpeg", quality: 93, optimizeForSpeed: true });
      if (!ffmpeg.stdin.write(jpg)) await once(ffmpeg.stdin, "drain");
      if ((f - from) % FPS === 0) {
        const done = (f - from) / (to - from);
        const rate = (f - from + 1) / ((Date.now() - t0) / 1000);
        console.log(`${(t).toFixed(0).padStart(3)} s  ${(done * 100).toFixed(0).padStart(3)} %  ${rate.toFixed(1)} img/s`);
      }
    }
  }

  if (ffmpeg) {
    ffmpeg.stdin.end();
    const [code] = await once(ffmpeg, "close");
    if (code !== 0) throw new Error(`ffmpeg exited with ${code}`);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  await browser.close();
}
