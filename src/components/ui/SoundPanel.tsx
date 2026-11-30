"use client";

import { useEffect, useState } from "react";
import { Headphones } from "lucide-react";
import { stage, type SoundProfile } from "../three/store";
import { audioSupported, disableSound, enableSound, setSoundProfile } from "@/lib/audio";

const PROFILES: Array<{ id: SoundProfile; label: string; hint: string }> = [
  { id: "studio", label: "Studio", hint: "Courbe neutre, telle que mixée" },
  { id: "basses", label: "Basses", hint: "Graves renforcés, médiums en retrait" },
  { id: "voix", label: "Voix", hint: "Médiums mis en avant, graves allégés" },
];

/** Sound on/off (explicit, never automatic) and the EQ profile, which also reshapes the 3D spectrum */
export default function SoundPanel() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<SoundProfile>("studio");
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    setSupported(audioSupported());
    return () => {
      disableSound();
      stage.audio.enabled = false;
    };
  }, []);

  const toggle = async () => {
    if (busy) return;
    if (on) {
      disableSound();
      stage.audio.enabled = false;
      setOn(false);
      return;
    }
    setBusy(true);
    const ok = await enableSound().catch(() => false);
    stage.audio.enabled = ok;
    setOn(ok);
    setBusy(false);
  };

  const choose = (id: SoundProfile) => {
    setProfile(id);
    stage.audio.profile = id;
    setSoundProfile(id);
  };

  const active = PROFILES.find((p) => p.id === profile)!;

  return (
    <div className="panel reveal">
      <div className="panelRow">
        <span className="toggleIcon"><Headphones size={16} strokeWidth={1.5} /></span>
        <span className="toggleText">
          <strong>Écouter en 3D</strong>
          <span>{!supported ? "Audio non pris en charge par ce navigateur" : on ? "Son binaural activé" : "Son coupé"}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Écouter le son spatial"
          className={on ? "switch on" : "switch"}
          onClick={toggle}
          disabled={!supported || busy}
        >
          <span />
        </button>
      </div>
      <div className="segmented" role="group" aria-label="Profil sonore">
        {PROFILES.map((p) => (
          <button key={p.id} type="button" aria-pressed={profile === p.id} className={profile === p.id ? "segment selected" : "segment"} onClick={() => choose(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <p className="panelNote" aria-live="polite">{active.hint}</p>
    </div>
  );
}
