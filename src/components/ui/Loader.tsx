"use client";

import { useEffect, useState } from "react";

/**
 * Full-screen loading state. Before the 3D engine chunk arrives the bar creeps on its own;
 * once the scene is mounted it follows the real asset progress, then fades out on the first frame.
 * A safety timeout hides it anyway (WebGL unavailable, slow network).
 */
export default function Loader({ ready, progress }: { ready: boolean; progress: number | null }) {
  const [timedOut, setTimedOut] = useState(false);
  const [gone, setGone] = useState(false);
  const done = ready || timedOut;

  useEffect(() => {
    const t = window.setTimeout(() => setTimedOut(true), 10000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setGone(true), 900);
    return () => window.clearTimeout(t);
  }, [done]);

  if (gone) return null;
  const value = done ? 100 : progress === null ? null : Math.round(40 + progress * 0.58);

  return (
    <div className={done ? "loader loaderDone" : "loader"} role="status" aria-live="polite" aria-busy={!done}>
      <div className="loaderInner">
        <span className="loaderBrand" aria-hidden="true">
          N<span className="loaderDot" />VA
        </span>
        <span className={value === null ? "loaderTrack loaderCreep" : "loaderTrack"} aria-hidden="true">
          <span style={value === null ? undefined : { transform: `scaleX(${value / 100})` }} />
        </span>
        <span className="loaderText mono">
          {done ? "Studio prêt" : value === null ? "Chargement du moteur 3D" : `Préparation du studio — ${value} %`}
        </span>
      </div>
    </div>
  );
}
