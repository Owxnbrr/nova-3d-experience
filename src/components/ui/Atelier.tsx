"use client";

import { useState } from "react";
import { Check, Download, Link2 } from "lucide-react";
import { ENGRAVING_MAX, cleanEngraving, setFocusPlate, stage, type Finish, type Pads } from "../three/store";

export const FINISHES: Array<{ id: Finish; label: string; chip: string }> = [
  { id: "graphite", label: "Graphite", chip: "linear-gradient(150deg, #6c7476, #353b3d)" },
  { id: "silver", label: "Silver", chip: "linear-gradient(150deg, #eef0ed, #a9aea9)" },
  { id: "copper", label: "Copper", chip: "linear-gradient(150deg, #c78e6f, #7b4c38)" },
  { id: "obsidian", label: "Obsidian", chip: "linear-gradient(150deg, #3a3f42, #0c0e0f)" },
  { id: "sable", label: "Sable", chip: "linear-gradient(150deg, #e6d6bd, #a48b6c)" },
];

export const PADS: Array<{ id: Pads; label: string; chip: string }> = [
  { id: "noir", label: "Noir", chip: "linear-gradient(150deg, #2a2e2e, #0d0f0f)" },
  { id: "gris", label: "Gris", chip: "linear-gradient(150deg, #707676, #393e3e)" },
  { id: "creme", label: "Crème", chip: "linear-gradient(150deg, #efe5d2, #b9aa8c)" },
];

export type Config = { finish: Finish; pads: Pads; engraving: string; dock: boolean };

export const isFinish = (v: string | null): v is Finish => FINISHES.some((f) => f.id === v);
export const isPads = (v: string | null): v is Pads => PADS.some((p) => p.id === v);

export function describe(c: Config) {
  const finish = FINISHES.find((f) => f.id === c.finish)!.label;
  const pads = PADS.find((p) => p.id === c.pads)!.label.toLowerCase();
  return [finish, `coussinets ${pads}`, c.engraving ? `gravure « ${c.engraving} »` : null, c.dock ? "sur support NOVA Dock" : null]
    .filter(Boolean)
    .join(" · ");
}

/** PNG of the current view on the studio background, with the configuration as a caption */
function downloadImage(summary: string) {
  const data = stage.capture?.();
  if (!data) return false;
  const img = new Image();
  img.onload = () => {
    const w = img.width;
    const h = img.height;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const bg = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.7);
    bg.addColorStop(0, "#161b15");
    bg.addColorStop(1, "#070908");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    const s = Math.max(0.6, h / 1000);
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    ctx.fillStyle = "#eef1ea";
    ctx.font = `600 ${30 * s}px ${family}`;
    ctx.fillText("NOVA Studio One", 48 * s, h - 78 * s);
    ctx.fillStyle = "#a7ada6";
    ctx.font = `400 ${19 * s}px ${family}`;
    ctx.fillText(summary, 48 * s, h - 44 * s);
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "nova-studio-one.png";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, "image/png");
  };
  img.src = data;
  return true;
}

function shareUrl(c: Config) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "finishes";
  url.searchParams.set("finition", c.finish);
  url.searchParams.set("coussinets", c.pads);
  if (c.engraving) url.searchParams.set("gravure", c.engraving);
  if (!c.dock) url.searchParams.set("support", "0");
  return url.toString();
}

type Props = {
  config: Config;
  onFinish: (f: Finish) => void;
  onPads: (p: Pads) => void;
  onEngraving: (text: string) => void;
  onDock: (value: boolean) => void;
};

export default function Atelier({ config, onFinish, onPads, onEngraving, onDock }: Props) {
  const [notice, setNotice] = useState("");
  const summary = describe(config);

  const copyLink = async () => {
    const url = shareUrl(config);
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Lien copié : votre configuration s'ouvrira telle quelle.");
    } catch {
      setNotice(`Copiez ce lien : ${url}`);
    }
  };

  const capture = () => {
    setNotice(downloadImage(summary) ? "Image enregistrée : nova-studio-one.png" : "La capture n'est pas disponible sans la vue 3D.");
  };

  return (
    <div className="atelier reveal">
      <fieldset className="configGroup">
        <legend>Finition</legend>
        <div className="chips">
          {FINISHES.map((f) => (
            <button key={f.id} type="button" className={config.finish === f.id ? "finish selected" : "finish"} aria-pressed={config.finish === f.id} onClick={() => onFinish(f.id)}>
              <span className="chip" style={{ background: f.chip }} />
              {f.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="configGroup">
        <legend>Coussinets en cuir</legend>
        <div className="chips">
          {PADS.map((p) => (
            <button key={p.id} type="button" className={config.pads === p.id ? "finish selected" : "finish"} aria-pressed={config.pads === p.id} onClick={() => onPads(p.id)}>
              <span className="chip" style={{ background: p.chip }} />
              {p.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="configSplit">
        <label className="configGroup engrave">
          <span className="legend">Gravure sur les plaques</span>
          <span className="engraveField">
            <input
              type="text"
              value={config.engraving}
              maxLength={ENGRAVING_MAX}
              placeholder="Vos initiales"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => onEngraving(cleanEngraving(e.target.value))}
              onFocus={() => setFocusPlate(true)}
              onBlur={() => setFocusPlate(false)}
            />
            <span className="mono" aria-hidden="true">{config.engraving.length}/{ENGRAVING_MAX}</span>
          </span>
        </label>
        <div className="configGroup dock">
          <span className="legend" id="dock-label">Support NOVA Dock</span>
          <button type="button" role="switch" aria-checked={config.dock} aria-labelledby="dock-label" className={config.dock ? "switch on" : "switch"} onClick={() => onDock(!config.dock)}>
            <span />
          </button>
        </div>
      </div>

      <p className="finishNote" aria-live="polite">{summary}</p>

      <div className="configActions">
        <button type="button" className="button buttonGhost buttonSmall" onClick={capture}>
          <Download size={16} strokeWidth={1.5} /> Télécharger l&apos;image
        </button>
        <button type="button" className="button buttonGhost buttonSmall" onClick={copyLink}>
          <Link2 size={16} strokeWidth={1.5} /> Copier le lien
        </button>
      </div>
      {notice && (
        <p className="configNotice" role="status">
          <Check size={14} strokeWidth={1.75} /> {notice}
        </p>
      )}
    </div>
  );
}
