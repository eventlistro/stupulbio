// TODO: pune linkul exact de comandă
const ORDER_URL = "https://faguruldeaur.ro";

import "./style.css";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

/* ───────── Setări ───────── */
const BREAKPOINT = 768;
const FRAME_COUNT = 61; // secvențele de cadre au un cadru din două (121 → 61)
const params = new URLSearchParams(location.search);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ua = navigator.userAgent;
const isIOS =
  !/Android/i.test(ua) && (/iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isWebKitSafari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);

// Motor de scrubbing:
//  - "frames": secvență WebP desenată pe canvas (ca la Apple) — lin pe iOS/Safari
//  - "video":  <video> H.264 all-intra (-g 1), seek direct — lin pe Chrome/Android/Firefox
// Se poate forța pentru test cu ?engine=frames sau ?engine=video
const ENGINE = ["frames", "video"].includes(params.get("engine"))
  ? params.get("engine")
  : isIOS || isWebKitSafari
    ? "frames"
    : "video";

const currentVariant = () => (window.innerWidth < BREAKPOINT ? "mobil" : "desktop");
let variant = currentVariant();

document.documentElement.dataset.engine = reducedMotion ? "loop" : ENGINE;

/* ───────── Link de comandă + an ───────── */
document.querySelectorAll("[data-order]").forEach((a) => {
  a.href = ORDER_URL;
});
document.querySelectorAll("[data-year]").forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});

/* ───────── Motoare de scrubbing ───────── */
class VideoScrub {
  constructor(host, key, loop = false) {
    this.target = 0;
    this.ready = false;
    const v = document.createElement("video");
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("aria-hidden", "true");
    v.disablePictureInPicture = true;
    v.preload = "auto";
    v.poster = `/media/poster/${key}-${variant}.webp`;
    v.style.opacity = "0";
    v.style.transition = "opacity 0.6s ease-out";
    if (loop) {
      v.loop = true;
      v.autoplay = true;
    }
    // MP4 întâi (decodare hardware H.264, seek-uri foarte rapide), WebM ca alternativă
    for (const [ext, type] of [
      ["mp4", "video/mp4"],
      ["webm", "video/webm"],
    ]) {
      const s = document.createElement("source");
      s.src = `/media/video/${key}-${variant}.${ext}`;
      s.type = type;
      v.appendChild(s);
    }
    v.addEventListener(
      "loadeddata",
      () => {
        this.ready = true;
        if (!loop) v.currentTime = this.target;
        v.style.opacity = "1";
      },
      { once: true }
    );
    host.appendChild(v);
    this.v = v;
    if (loop) v.play().catch(() => {});
  }
  setProgress(p) {
    const d = this.v.duration || 5;
    this.target = Math.min(d - 0.05, Math.max(0, p * d));
  }
  tick() {
    const v = this.v;
    if (!this.ready || v.loop || v.seeking) return;
    if (Math.abs(v.currentTime - this.target) > 0.02) {
      if (typeof v.fastSeek === "function" && isWebKitSafari) v.fastSeek(this.target);
      else v.currentTime = this.target;
    }
  }
  destroy() {
    this.v.removeAttribute("src");
    this.v.querySelectorAll("source").forEach((s) => s.remove());
    this.v.load();
    this.v.remove();
  }
}

class FrameScrub {
  constructor(host, key) {
    this.key = key;
    this.frames = new Array(FRAME_COUNT);
    this.loaded = new Uint8Array(FRAME_COUNT);
    this.index = 0;
    this.drawn = -1;
    this.dead = false;
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.opacity = "0";
    this.canvas.style.transition = "opacity 0.6s ease-out";
    this.ctx = this.canvas.getContext("2d", { alpha: false });
    host.appendChild(this.canvas);
    this.resize();
    this.load();
  }
  src(i) {
    return `/media/frames/${this.key}-${variant}/${String(i + 1).padStart(3, "0")}.webp`;
  }
  load() {
    // Încărcare progresivă: întâi cadre rare din tot clipul, apoi le completăm
    const order = [];
    const seen = new Set();
    for (const step of [16, 8, 4, 2, 1]) {
      for (let i = 0; i < FRAME_COUNT; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          order.push(i);
        }
      }
    }
    if (!seen.has(FRAME_COUNT - 1)) order.push(FRAME_COUNT - 1);
    let cursor = 0;
    const next = () => {
      if (this.dead || cursor >= order.length) return;
      const i = order[cursor++];
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.frames[i] = img;
        this.loaded[i] = 1;
        if (i === 0) this.canvas.style.opacity = "1";
        this.drawn = -1; // poate e un cadru mai apropiat de cel cerut
        next();
      };
      img.onerror = next;
      img.src = this.src(i);
    };
    // 4 cereri în paralel
    for (let k = 0; k < 4; k++) next();
  }
  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // cadrele au rezoluția clipului, mai mult nu ajută
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.drawn = -1;
  }
  setProgress(p) {
    this.index = Math.round(Math.min(1, Math.max(0, p)) * (FRAME_COUNT - 1));
  }
  nearest(i) {
    for (let d = 0; d < FRAME_COUNT; d++) {
      if (i - d >= 0 && this.loaded[i - d]) return i - d;
      if (i + d < FRAME_COUNT && this.loaded[i + d]) return i + d;
    }
    return -1;
  }
  tick() {
    const i = this.nearest(this.index);
    if (i < 0 || i === this.drawn) return;
    const img = this.frames[i];
    const { width: cw, height: ch } = this.canvas;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    this.ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
    this.drawn = i;
  }
  destroy() {
    this.dead = true;
    this.canvas.remove();
  }
}

/* ───────── Straturi media ───────── */
class Layer {
  constructor(el) {
    this.el = el;
    this.key = el.dataset.layer;
    this.engine = null;
    this.progress = 0;
    this.host = document.createElement("div");
    this.host.className = "layer__media";
    el.insertBefore(this.host, el.querySelector(".layer__shade"));
    this.poster = el.querySelector(".layer__poster img");
  }
  ensurePoster() {
    if (this.el.querySelector(".layer__poster")) return; // hero: <picture> din HTML
    const pic = document.createElement("picture");
    pic.className = "layer__poster";
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.src = `/media/poster/${this.key}-${variant}.webp`;
    pic.appendChild(img);
    this.el.insertBefore(pic, this.host);
    this.poster = img;
  }
  load() {
    if (this.engine) return;
    this.ensurePoster();
    if (reducedMotion) this.engine = new VideoScrub(this.host, this.key, true);
    else if (ENGINE === "frames") this.engine = new FrameScrub(this.host, this.key);
    else this.engine = new VideoScrub(this.host, this.key);
    this.engine.setProgress(this.progress);
  }
  setProgress(p) {
    this.progress = p;
    if (this.engine) this.engine.setProgress(p);
  }
  tick() {
    if (this.engine && this.el.style.visibility !== "hidden") this.engine.tick();
  }
  resize() {
    if (this.engine && this.engine.resize) this.engine.resize();
  }
  reload() {
    if (!this.engine) return;
    this.engine.destroy();
    this.engine = null;
    if (this.poster && !this.el.querySelector("picture source")) {
      this.poster.src = `/media/poster/${this.key}-${variant}.webp`;
    }
    this.load();
  }
}

const layers = [...document.querySelectorAll("[data-layer]")].map((el) => new Layer(el));
const chapters = [...document.querySelectorAll("[data-chapter]")];

/* ───────── Smooth scroll ───────── */
let lenis = null;
if (!reducedMotion) {
  lenis = new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 0.9 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

// Linkurile interne (#continut) trec prin Lenis
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    const id = a.getAttribute("href");
    if (id.length < 2) return;
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target, { offset: 0 });
    else target.scrollIntoView();
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  });
});

/* ───────── Randare media pe ticker ───────── */
gsap.ticker.add(() => {
  for (const l of layers) l.tick();
});

/* ───────── Lazy-load: hero imediat, restul când se apropie ───────── */
const startHero = () => layers[0].load();
if (document.readyState === "complete") startHero();
else window.addEventListener("load", startHero, { once: true });

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const i = Number(e.target.dataset.chapter);
      layers[i]?.load();
      io.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px 120% 0px" }
);
chapters.slice(1).forEach((c) => io.observe(c));

/* ───────── Scroll: progres clip, cross-dissolve, texte ───────── */
chapters.forEach((section, i) => {
  const layer = layers[i];

  // Clipul avansează cât secțiunea e fixată (sticky)
  ScrollTrigger.create({
    trigger: section,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => layer.setProgress(self.progress),
    onRefresh: (self) => layer.setProgress(self.progress),
  });

  // Dizolvare din stratul anterior
  if (i > 0) {
    const prev = layers[i - 1];
    gsap.fromTo(
      layer.el,
      { opacity: 0, scale: reducedMotion ? 1 : 1.05 },
      {
        opacity: 1,
        scale: 1,
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top bottom",
          end: "top top",
          scrub: true,
          onLeave: () => (prev.el.style.visibility = "hidden"),
          onEnterBack: () => (prev.el.style.visibility = ""),
        },
      }
    );
  }

  const copy = section.querySelector("[data-copy]");
  const reveals = section.querySelectorAll("[data-reveal]");
  if (reducedMotion) return;

  // Intrare (hero la încărcare, restul sincron cu scroll-ul)
  if (i === 0) {
    gsap.from(reveals, {
      opacity: 0,
      y: 28,
      duration: 1.2,
      ease: "power3.out",
      stagger: 0.12,
      delay: 0.15,
    });
  } else {
    gsap.from(reveals, {
      opacity: 0,
      y: 48,
      ease: "power2.out",
      stagger: 0.12,
      scrollTrigger: { trigger: section, start: "top 80%", end: "top 5%", scrub: 0.6 },
    });
  }

  // Ieșire lină înainte să plece secțiunea
  gsap.to(copy, {
    opacity: 0,
    y: -36,
    ease: "power1.in",
    scrollTrigger: { trigger: section, start: "bottom 125%", end: "bottom 100%", scrub: 0.6 },
  });

  const cue = section.querySelector(".scroll-cue");
  if (cue) {
    gsap.to(cue, {
      opacity: 0,
      ease: "none",
      scrollTrigger: { trigger: section, start: "top top", end: "+=25%", scrub: true },
    });
  }
});

/* ───────── Resize: schimbă varianta mobil/desktop doar dacă trece pragul ───────── */
let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const v = currentVariant();
    if (v !== variant) {
      variant = v;
      layers.forEach((l) => l.reload());
    }
    layers.forEach((l) => l.resize());
  }, 200);
});

// Fonturile web schimbă înălțimile textului → recalculează pozițiile
document.fonts?.ready.then(() => ScrollTrigger.refresh());
