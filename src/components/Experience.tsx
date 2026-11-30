"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDown, ArrowRight, ArrowUp, Menu, MousePointer2, Volume2, X } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  cleanEngraving,
  setEngraving as setStageEngraving,
  setFinish as setStageFinish,
  setImmersion as setStageImmersion,
  setPads as setStagePads,
  setShowDock,
  stage,
  type Finish,
  type Pads,
} from "./three/store";
import { buildScrollTimeline } from "@/lib/scrollTimeline";
import Loader from "./ui/Loader";
import SoundPanel from "./ui/SoundPanel";
import GamePanel from "./ui/GamePanel";
import Atelier, { isFinish, isPads, type Config } from "./ui/Atelier";

const Scene = dynamic(() => import("./HeadphonesScene"), { ssr: false, loading: () => null });

const CHAPTERS = [
  { id: "hero", label: "Studio One" },
  { id: "design", label: "Design" },
  { id: "technology", label: "Technologie" },
  { id: "immersion", label: "Immersion" },
  { id: "sound", label: "Son 3D" },
  { id: "finishes", label: "Atelier" },
  { id: "game", label: "Calibrage" },
  { id: "final", label: "NOVA" },
];
const GAME_INDEX = CHAPTERS.findIndex((c) => c.id === "game");

const icon = { size: 16, strokeWidth: 1.5 } as const;

function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={i}>
          <span className="word"><span className="wordInner">{word}</span></span>{" "}
        </span>
      ))}
    </>
  );
}

function Logo({ className }: { className: string }) {
  return (
    <span className={className} aria-label="NOVA" role="img">
      {["N", "●", "V", "A"].map((c, i) => (
        <span key={i} className="charMask" aria-hidden="true">
          <span className={c === "●" ? "char charDot" : "char"}>{c === "●" ? "" : c}</span>
        </span>
      ))}
    </span>
  );
}

export default function Experience() {
  const [config, setConfig] = useState<Config>({ finish: "graphite", pads: "noir", engraving: "", dock: true });
  const [immersion, setImmersion] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const progressBar = useRef<HTMLSpanElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const dragHint = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const intro = useRef<gsap.core.Timeline | null>(null);

  const onReady = useCallback(() => setReady(true), []);
  const onProgress = useCallback((p: number) => setProgress(p), []);

  // A shared link opens the Atelier configuration as it was composed
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const finish = params.get("finition");
    const pads = params.get("coussinets");
    const engraving = cleanEngraving(params.get("gravure") ?? "").trim();
    const dock = params.get("support") !== "0";
    if (!isFinish(finish) && !isPads(pads) && !engraving && dock) return;
    const next: Config = {
      finish: isFinish(finish) ? finish : "graphite",
      pads: isPads(pads) ? pads : "noir",
      engraving,
      dock,
    };
    stage.finish = next.finish; // no showcase turn on load
    setStagePads(next.pads);
    setStageEngraving(next.engraving);
    setShowDock(next.dock);
    setConfig(next);
  }, []);

  useEffect(() => {
    stage.dom.backdrop = backdrop.current;
    stage.dom.dragHint = dragHint.current;
    stage.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.registerPlugin(ScrollTrigger);
    const reduced = stage.reducedMotion;

    const ctx = gsap.context(() => {
      // Hero intro: prepared now, played once the studio is on screen (see the `ready` effect)
      if (!reduced) {
        intro.current = gsap.timeline({ paused: true, delay: 0.2 })
          .from(".heroLogo .char", { yPercent: 115, duration: 1.3, ease: "expo.out", stagger: 0.08 })
          .from(".heroIntro", { y: 18, opacity: 0, duration: 0.9, ease: "power3.out", stagger: 0.08 }, 0.55);
      }

      // Section copy: words rise when a chapter arrives, and go back when scrolling up past it
      gsap.utils.toArray<HTMLElement>(".chapter:not(.hero)").forEach((section) => {
        const words = gsap.utils.toArray<HTMLElement>(".wordInner", section);
        const items = gsap.utils.toArray<HTMLElement>(".reveal", section);
        if (!words.length && !items.length) return;
        const tl = gsap.timeline({
          scrollTrigger: { trigger: section, start: "top 72%", toggleActions: "play none none reverse" },
        });
        if (reduced) {
          tl.from([...words, ...items], { opacity: 0, duration: 0.01 });
        } else {
          // the final chapter has no animated title (its wordmark is scrubbed below): only tween what exists
          if (words.length) tl.from(words, { yPercent: 110, duration: 0.9, ease: "expo.out", stagger: 0.05 });
          if (items.length) tl.from(items, { y: 16, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.07 }, 0.2);
        }
      });

      // Final wordmark: scrubbed with the scroll, so it builds and unbuilds in both directions
      gsap.fromTo(
        ".finalLogo .char",
        { yPercent: 115 },
        { yPercent: 0, ease: "none", stagger: 0.12, scrollTrigger: { trigger: "#final", start: "top 75%", end: "top 5%", scrub: reduced ? true : 0.6 } }
      );

      // Experience progress + current chapter (state only changes when the chapter changes)
      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => {
          if (progressBar.current) progressBar.current.style.transform = `scaleX(${self.progress.toFixed(4)})`;
        },
      });
      CHAPTERS.forEach((c, i) =>
        ScrollTrigger.create({
          trigger: `#${c.id}`,
          start: "top 55%",
          end: "bottom 55%",
          onToggle: (self) => self.isActive && setChapter(i),
        })
      );
    }, root);

    // 3D timeline, rebuilt when the layout really changes (not on mobile toolbar jitter)
    let dispose = buildScrollTimeline();
    let size = { w: window.innerWidth, h: window.innerHeight };
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (w === size.w && Math.abs(h - size.h) < 140) return;
        size = { w, h };
        dispose();
        ScrollTrigger.refresh();
        dispose = buildScrollTimeline();
      }, 220);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
      dispose();
      ctx.revert();
      intro.current = null;
      stage.dom.backdrop = null;
      stage.dom.dragHint = null;
    };
  }, []);

  useEffect(() => {
    if (ready) intro.current?.play();
  }, [ready]);

  // Never keep the page behind the loader (WebGL unavailable, very slow network)
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 10000);
    return () => window.clearTimeout(t);
  }, []);

  const update = (patch: Partial<Config>) => setConfig((c) => ({ ...c, ...patch }));
  const chooseFinish = (finish: Finish) => {
    update({ finish });
    setStageFinish(finish);
  };
  const choosePads = (pads: Pads) => {
    update({ pads });
    setStagePads(pads);
  };
  const changeEngraving = (engraving: string) => {
    update({ engraving });
    setStageEngraving(engraving);
  };
  const toggleDock = (dock: boolean) => {
    update({ dock });
    setShowDock(dock);
  };
  const toggleImmersion = () => {
    setImmersion(!immersion);
    setStageImmersion(!immersion);
  };
  const backToTop = () => window.scrollTo({ top: 0, behavior: stage.reducedMotion ? "auto" : "smooth" });
  const closeMenu = () => setMenuOpen(false);

  return (
    <main id="top" className="site" ref={root}>
      <Loader ready={ready} progress={progress} />
      <div className="progressTrack" aria-hidden="true"><span ref={progressBar} /></div>

      <header className="header">
        <a className="brand" href="#top" onClick={closeMenu} aria-label="NOVA, retour au début">
          N<span className="brandDot" aria-hidden="true" />VA
        </a>
        <nav className={menuOpen ? "nav navOpen" : "nav"} aria-label="Navigation principale">
          <a href="#design" onClick={closeMenu}>Design</a>
          <a href="#technology" onClick={closeMenu}>Technologie</a>
          <a href="#sound" onClick={closeMenu}>Son 3D</a>
          <a href="#finishes" onClick={closeMenu}>Atelier</a>
          <a href="#game" onClick={closeMenu}>Jouer</a>
        </nav>
        <a className="button buttonGhost buttonSmall headerCta" href="#finishes">Personnaliser</a>
        <button type="button" className="mobileMenu" aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
        </button>
      </header>

      <div className="stage" aria-label="Casque NOVA Studio One en 3D. Faites glisser pour le tourner quand l'indication apparaît.">
        <div className="stageBackdrop" ref={backdrop} />
        <Scene onReady={onReady} onProgress={onProgress} />
        <div className="dragHint" ref={dragHint}><MousePointer2 {...icon} /> Glisser pour tourner</div>
      </div>

      <div className="chapterIndex" aria-hidden="true">
        <span className="mono">{String(chapter + 1).padStart(2, "0")}</span>
        <span className="chapterTrack"><span style={{ transform: `scaleX(${(chapter + 1) / CHAPTERS.length})` }} /></span>
        <span className="mono">{String(CHAPTERS.length).padStart(2, "0")}</span>
        <span className="chapterLabel">{CHAPTERS[chapter].label}</span>
      </div>

      <div className="chapters">
        <section className="chapter hero" id="hero" aria-labelledby="hero-title">
          <div className="sticky">
            <div className="copy copyLeft">
              <p className="eyebrow heroIntro"><span className="mono">Studio One</span><span className="rule" /><span>Concept 2026</span></p>
              <h1 id="hero-title" className="heroTitle"><Logo className="heroLogo" /><span className="srOnly">NOVA Studio One</span></h1>
              <p className="lead heroIntro">Un casque circum-aural pensé comme un objet : arceau gainé de cuir, coques en aluminium, articulations usinées.</p>
              <div className="actions heroIntro">
                <a className="button buttonPrimary" href="#design">Découvrir <ArrowDown {...icon} /></a>
                <a className="button buttonGhost" href="#finishes">Personnaliser <ArrowRight {...icon} /></a>
              </div>
            </div>
          </div>
        </section>

        <section className="chapter tall-2" id="design" aria-labelledby="design-title">
          <div className="sticky">
            <div className="copy copyRight">
              <p className="eyebrow reveal"><span className="mono">01</span><span className="rule" /><span>Design</span></p>
              <h2 id="design-title" className="title"><Words text="L'art du détail" /></h2>
              <p className="body reveal">Un arceau aplati, un coussin en cuir, deux coques ovales superposées. Chaque pièce est dessinée pour la main autant que pour l&apos;oreille.</p>
              <dl className="specs reveal">
                <div><dt>Poids</dt><dd className="mono">270<span>g</span></dd></div>
                <div><dt>Autonomie*</dt><dd className="mono">40<span>h</span></dd></div>
                <div><dt>Rotation</dt><dd className="mono">360<span>°</span></dd></div>
              </dl>
              <p className="fine reveal">*Caractéristiques fictives, présentées pour ce concept</p>
            </div>
          </div>
        </section>

        <section className="chapter tall-3" id="technology" aria-labelledby="technology-title">
          <div className="sticky">
            <div className="copy copyLeft">
              <p className="eyebrow reveal"><span className="mono">02</span><span className="rule" /><span>Technologie</span></p>
              <h2 id="technology-title" className="title"><Words text="Chaque pièce à sa place" /></h2>
              <p className="body reveal">Coussinet, grille acoustique, transducteur, coque et plaque brossée se séparent le long de leur axe, puis se réassemblent au fil du défilement.</p>
              <p className="fine reveal">Vue éclatée interactive, pilotée par le scroll</p>
            </div>
          </div>
        </section>

        <section className="chapter tall-2" id="immersion" aria-labelledby="immersion-title">
          <div className="sticky stickyBottom">
            <div className="copy copyCenter">
              <p className="eyebrow reveal"><span className="mono">03</span><span className="rule" /><span>Immersion</span></p>
              <h2 id="immersion-title" className="title"><Words text="Faites le vide" /></h2>
              <p className="body reveal">Le monde extérieur s&apos;efface, l&apos;essentiel reste. Activez le mode immersion pour intensifier les ondes autour du casque et sous vos pas.</p>
              <div className="toggle reveal">
                <span className="toggleIcon"><Volume2 {...icon} /></span>
                <span className="toggleText">
                  <strong>Mode immersion</strong>
                  <span>{immersion ? "Ondes lumineuses activées" : "Ondes lumineuses au repos"}</span>
                </span>
                <button type="button" role="switch" aria-checked={immersion} aria-label="Mode immersion" className={immersion ? "switch on" : "switch"} onClick={toggleImmersion}><span /></button>
              </div>
              <p className="fine reveal">Bougez la souris : le sol réagit à votre passage</p>
            </div>
          </div>
        </section>

        <section className="chapter tall-2" id="sound" aria-labelledby="sound-title">
          <div className="sticky">
            <div className="copy copyLeft">
              <p className="eyebrow reveal"><span className="mono">04</span><span className="rule" /><span>Son 3D</span></p>
              <h2 id="sound-title" className="title"><Words text="Le son vous entoure" /></h2>
              <p className="body reveal">Une source sonore tourne autour du casque. Avec un casque ou des écouteurs, le rendu binaural vous la fait entendre passer devant, puis derrière vous.</p>
              <SoundPanel />
              <p className="fine reveal">Musique générée en direct dans le navigateur, aucun fichier téléchargé. Volume modéré.</p>
            </div>
          </div>
        </section>

        <section className="chapter tall-2" id="finishes" aria-labelledby="finish-title">
          <div className="sticky">
            <div className="copy copyRight copyWide">
              <p className="eyebrow reveal"><span className="mono">05</span><span className="rule" /><span>Atelier</span></p>
              <h2 id="finish-title" className="title titleCompact"><Words text="Composez le vôtre" /></h2>
              <Atelier config={config} onFinish={chooseFinish} onPads={choosePads} onEngraving={changeEngraving} onDock={toggleDock} />
            </div>
          </div>
        </section>

        <section className="chapter tall-2" id="game" aria-labelledby="game-title">
          <div className="sticky stickyBottom">
            <div className="copy copyCenter">
              <p className="eyebrow reveal"><span className="mono">06</span><span className="rule" /><span>Calibrage</span></p>
              <h2 id="game-title" className="title titleCompact"><Words text="Trouvez le rythme" /></h2>
              <GamePanel active={chapter === GAME_INDEX} />
            </div>
          </div>
        </section>

        <section className="chapter tall-2 finalChapter" id="final" aria-labelledby="final-title">
          <div className="sticky stickyBottom">
            <div className="copy copyCenter">
              <h2 id="final-title" className="finalTitle"><Logo className="finalLogo" /><span className="srOnly">NOVA</span></h2>
              <p className="closing reveal">Le son, sans limites.</p>
              <button type="button" className="button buttonPrimary reveal" onClick={backToTop}>Revenir au début <ArrowUp {...icon} /></button>
            </div>
          </div>
        </section>
      </div>

      <footer className="footer">
        <span className="brand">N<span className="brandDot" aria-hidden="true" />VA</span>
        <span>© 2026 NOVA, projet conceptuel non commercial</span>
        <span>Design, développement et 3D temps réel</span>
      </footer>
    </main>
  );
}
