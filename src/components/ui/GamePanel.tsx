"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Play, RotateCcw, Target } from "lucide-react";
import { GAME, getGameSnapshot, getServerGameSnapshot, hit, loadBest, startGame, stopGame, subscribeGame } from "@/lib/game";

const LABEL = { parfait: "Parfait", bien: "Bien", "raté": "Raté" } as const;

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/** Controls and score of the calibration game. Input: Space / Enter, the button, or a tap on the scene. */
export default function GamePanel({ active }: { active: boolean }) {
  const snap = useSyncExternalStore(subscribeGame, getGameSnapshot, getServerGameSnapshot);
  const running = snap.phase === "countdown" || snap.phase === "playing";

  useEffect(() => loadBest(), []);

  // Scrolling away ends the round
  useEffect(() => {
    if (!active) stopGame();
  }, [active]);

  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === "Escape") {
        stopGame();
        return;
      }
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault(); // no page scroll while playing
        if (!e.repeat) hit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running]);

  return (
    <div className="panel gamePanel reveal">
      <div className="gameHud" aria-hidden={!running && snap.phase !== "over"}>
        <div>
          <span className="hudLabel">Score</span>
          <span className="hudValue mono">{snap.score.toLocaleString("fr-FR")}</span>
        </div>
        <div>
          <span className="hudLabel">Combo</span>
          <span className="hudValue mono">×{1 + Math.floor(snap.combo / 5)}<small>{snap.combo}</small></span>
        </div>
        <div>
          <span className="hudLabel">Temps</span>
          <span className="hudValue mono">{snap.phase === "countdown" ? GAME.duration : snap.seconds}<small>s</small></span>
        </div>
        <div>
          <span className="hudLabel">Record</span>
          <span className="hudValue mono">{snap.best.toLocaleString("fr-FR")}</span>
        </div>
      </div>

      <div className="gameStage">
        {snap.phase === "countdown" && <span className="countdown mono" key={snap.countdown}>{snap.countdown}</span>}
        {snap.phase === "playing" && snap.last && (
          <span className={`judgement judgement-${snap.last.kind === "raté" ? "miss" : snap.last.kind}`} key={snap.last.id}>
            {LABEL[snap.last.kind]}
          </span>
        )}
        {snap.phase === "over" && (
          <p className="gameResult" role="status">
            Calibrage terminé : <strong>{snap.score.toLocaleString("fr-FR")} points</strong>, précision {snap.accuracy} %
            {snap.score > 0 && snap.score >= snap.best ? ", nouveau record." : "."}
          </p>
        )}
        {snap.phase === "idle" && (
          <p className="gameRules">Appuyez sur <kbd>Espace</kbd> ou touchez l&apos;écran quand un anneau traverse le cercle lime. 30 secondes, le rythme accélère.</p>
        )}
      </div>

      <div className="gameActions">
        {running ? (
          <>
            <button type="button" className="button buttonPrimary hitButton" onPointerDown={(e) => { e.preventDefault(); hit(); }} onKeyDown={(e) => e.key === " " && e.preventDefault()}>
              <Target size={16} strokeWidth={1.5} /> Frapper
            </button>
            <button type="button" className="button buttonGhost buttonSmall" onClick={stopGame}>Arrêter</button>
          </>
        ) : (
          <button type="button" className="button buttonPrimary" onClick={startGame}>
            {snap.phase === "over" ? <><RotateCcw size={16} strokeWidth={1.5} /> Rejouer</> : <><Play size={16} strokeWidth={1.5} /> Lancer le calibrage</>}
          </button>
        )}
      </div>
    </div>
  );
}
