import { useEffect, useRef, useState } from "react";

// The sign-in page's cat (James, 2026-12-13): the logo's chubby orange cat walks around eating
// whatever food turns up, and every few bites stops, heaves, and coughs up a pile of money.
// Plain SVG moved by one animation loop that writes attributes straight to the page (no React
// work per frame), so it stays smooth on a phone and never slows the form. Purely decoration:
// hidden from screen readers, and a still picture when the phone asks for less motion.

const W = 360;
const GROUND = 128;
const INK = "#1B1B1A";
const FUR = "#EE8F3E";
const FUR_DARK = "#B85F1C";
const PINK = "#F4A3A0";
const GOLD = "#F2B630";
const BILL = "#7DB36A";
const FOOD_SIZE = 1.45;

type Mode = "walk" | "eat" | "heave" | "puke" | "proud";
type Food = "drumstick" | "pizza" | "donut" | "burger" | "taco";
const FOODS: Food[] = ["drumstick", "pizza", "donut", "burger", "taco"];

interface Coin {
  el: SVGGElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  restY: number;
  landed: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function prefersStill(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HungryCat() {
  const [still, setStill] = useState(prefersStill);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setStill(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  useEffect(() => {
    if (still || !svg.current) return;
    return run(svg.current);
  }, [still]);

  return (
    <svg ref={svg} className="hungry-cat" viewBox={`0 0 ${W} 150`} aria-hidden="true" focusable="false">
      <ellipse cx={W / 2} cy={GROUND + 4} rx={W / 2 - 8} ry="5" fill="#EADBD2" />
      <g data-part="pile" />
      <g data-part="food" transform={`translate(-100 ${GROUND})`}>
        {FOODS.map((f) => <g key={f} data-food={f} style={{ display: "none" }}><FoodArt kind={f} /></g>)}
      </g>
      <g data-part="crumbs" />
      <g data-part="cat" transform={`translate(${still ? 150 : 60} ${GROUND})`}>
        <ellipse cx="0" cy="2" rx="34" ry="4" fill={INK} opacity="0.12" />
        <g data-part="flip">
          <g data-part="squash">
            <g data-part="tail">
              <path d="M-27 -30 C-46 -34 -52 -58 -40 -66" fill="none" stroke={INK} strokeWidth="10" strokeLinecap="round" />
              <path d="M-27 -30 C-46 -34 -52 -58 -40 -66" fill="none" stroke={FUR} strokeWidth="5.5" strokeLinecap="round" />
            </g>
            {[-19, -8, 12, 23].map((x, i) => (
              <g key={x} data-leg={i} transform={`translate(${x} -14)`}>
                <rect x="-4.5" y="0" width="9" height="15" rx="4.5" fill={FUR} stroke={INK} strokeWidth="2.5" />
              </g>
            ))}
            <ellipse cx="0" cy="-28" rx="31" ry="19" fill={FUR} stroke={INK} strokeWidth="3" />
            <path d="M-10 -45 q2 5 0 9 M-2 -46 q2 5 0 9 M6 -45 q2 5 0 9" fill="none" stroke={FUR_DARK} strokeWidth="2.2" strokeLinecap="round" />
            <g data-part="head" transform="translate(30 -46)">
              <path d="M-13 -9 L-11 -28 L1 -15 Z M3 -15 L15 -27 L16 -6 Z" fill={FUR} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
              <path d="M-10 -13 L-9 -22 L-3 -15 Z M6 -15 L13 -21 L13 -11 Z" fill={PINK} />
              <circle cx="0" cy="0" r="17" fill={FUR} stroke={INK} strokeWidth="3" />
              <path data-part="eye" d="M2 -3 q4 -4.5 8 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
              <path data-part="eye-shut" d="M1 -4 l8 3 M1 -1 l8 -3" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" style={{ display: "none" }} />
              <ellipse cx="7" cy="5" rx="3.6" ry="2.2" fill={PINK} />
              <path d="M14.5 -0.5 h3.5 l-1.6 2.2 Z" fill={INK} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
              <g data-part="mouth" transform="translate(13 7)">
                <ellipse cx="0" cy="0" rx="3.4" ry="2" fill="#7A2A20" stroke={INK} strokeWidth="1.6" />
              </g>
              <path d="M17 3 l10 -2 M17 6 l10 2" stroke={INK} strokeWidth="1.3" strokeLinecap="round" />
            </g>
            <g data-part="hurk" opacity="0">
              <path d="M58 -78 q4 -6 0 -12 M66 -74 q5 -6 2 -13 M50 -80 q3 -5 0 -10" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
        </g>
      </g>
      {still && <StillPile />}
    </svg>
  );
}

function StillPile() {
  const coins: [number, number][] = [[200, 0], [212, 0], [224, 0], [206, -7], [218, -7], [212, -14]];
  return (
    <g>
      <g transform={`translate(230 ${GROUND - 3}) rotate(-12)`}><Bill /></g>
      <g transform={`translate(196 ${GROUND - 4}) rotate(10)`}><Bill /></g>
      {coins.map(([x, y], i) => <g key={i} transform={`translate(${x} ${GROUND - 4 + y})`}><Coin /></g>)}
    </g>
  );
}

function Coin() {
  return (
    <>
      <circle r="5" fill={GOLD} stroke={INK} strokeWidth="1.8" />
      <circle r="2.2" fill="none" stroke={INK} strokeWidth="1" />
    </>
  );
}

function Bill() {
  return (
    <>
      <rect x="-8" y="-4.5" width="16" height="9" rx="1.5" fill={BILL} stroke={INK} strokeWidth="1.6" />
      <circle r="2.4" fill="none" stroke={INK} strokeWidth="1.1" />
    </>
  );
}

function FoodArt({ kind }: { kind: Food }) {
  const s = { stroke: INK, strokeWidth: 2, strokeLinejoin: "round" as const };
  switch (kind) {
    case "drumstick":
      return (
        <g transform="translate(0 -8)">
          <rect x="4" y="-2" width="12" height="4" rx="2" fill="#FFF7EC" {...s} />
          <circle cx="17" cy="-2.5" r="2.6" fill="#FFF7EC" {...s} />
          <circle cx="17" cy="2.5" r="2.6" fill="#FFF7EC" {...s} />
          <ellipse cx="-3" cy="0" rx="10" ry="7.5" fill="#B5652B" {...s} />
        </g>
      );
    case "pizza":
      return (
        <g transform="translate(0 -2)">
          <path d="M-11 0 L11 0 L0 -20 Z" fill="#F6C453" {...s} />
          <path d="M-12 0 H12" stroke="#C98A4B" strokeWidth="4" strokeLinecap="round" />
          <circle cx="-2" cy="-6" r="2" fill="#B3261E" />
          <circle cx="3" cy="-11" r="1.7" fill="#B3261E" />
        </g>
      );
    case "donut":
      return (
        <g transform="translate(0 -8)">
          <circle r="9" fill="#C98A4B" {...s} />
          <path d="M-8 -2 a8 8 0 0 1 16 0 q-2 3 -4 0 q-2 3 -4 0 q-2 3 -4 0 q-2 3 -4 0 Z" fill={PINK} />
          <circle r="3" fill="#FBE9E7" {...s} />
        </g>
      );
    case "burger":
      return (
        <g transform="translate(0 -2)">
          <path d="M-11 -9 q11 -12 22 0 Z" fill="#E0A458" {...s} />
          <rect x="-12" y="-9" width="24" height="3" fill={BILL} />
          <rect x="-11" y="-7" width="22" height="4" rx="2" fill="#6B3A1E" {...s} />
          <rect x="-11" y="-3" width="22" height="3.5" rx="1.5" fill="#E0A458" {...s} />
        </g>
      );
    case "taco":
      return (
        <g transform="translate(0 -1)">
          <path d="M-12 0 a12 12 0 0 1 24 0 Z" fill="#F6C453" {...s} />
          <path d="M-8 -6 q2 -4 4 0 q2 -4 4 0 q2 -4 4 0 q2 -4 4 0" fill="none" stroke={BILL} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
  }
}

// ---------------------------------------------------------------- the loop

function run(root: SVGSVGElement): () => void {
  const q = <T extends Element>(sel: string) => root.querySelector(sel) as T;
  const cat = q<SVGGElement>('[data-part="cat"]');
  const flip = q<SVGGElement>('[data-part="flip"]');
  const squash = q<SVGGElement>('[data-part="squash"]');
  const tail = q<SVGGElement>('[data-part="tail"]');
  const head = q<SVGGElement>('[data-part="head"]');
  const mouth = q<SVGGElement>('[data-part="mouth"]');
  const eye = q<SVGPathElement>('[data-part="eye"]');
  const eyeShut = q<SVGPathElement>('[data-part="eye-shut"]');
  const hurk = q<SVGGElement>('[data-part="hurk"]');
  const foodG = q<SVGGElement>('[data-part="food"]');
  const pileG = q<SVGGElement>('[data-part="pile"]');
  const crumbG = q<SVGGElement>('[data-part="crumbs"]');
  const legs = Array.from(root.querySelectorAll<SVGGElement>("[data-leg]"));
  const foodArt = Array.from(root.querySelectorAll<SVGGElement>("[data-food]"));
  const NS = "http://www.w3.org/2000/svg";

  let x = 60;
  let dir = 1;
  let mode: Mode = "walk";
  let modeAt = 0;
  let bites = 0;
  let nextPuke = 3;
  let foodX = 0;
  let foodShown = -1;
  let coins: Coin[] = [];
  let pileFadeAt = Infinity;
  let walkPhase = 0;
  let last = 0;
  let frame = 0;

  const REACH = 50; // feet to mouth

  function placeFood() {
    let fx = 0;
    for (let i = 0; i < 10; i++) {
      fx = rand(28, W - 28);
      if (Math.abs(fx - x) > 90) break;
    }
    foodX = fx;
    foodShown = Math.floor(Math.random() * foodArt.length);
    foodArt.forEach((el, i) => (el.style.display = i === foodShown ? "" : "none"));
    foodG.setAttribute("transform", `translate(${foodX} ${GROUND}) scale(${FOOD_SIZE})`);
    foodG.style.opacity = "1";
  }

  function addCoin(t: number) {
    const bill = Math.random() < 0.35;
    const g = document.createElementNS(NS, "g");
    g.innerHTML = bill
      ? `<rect x="-8" y="-4.5" width="16" height="9" rx="1.5" fill="${BILL}" stroke="${INK}" stroke-width="1.6"/><circle r="2.4" fill="none" stroke="${INK}" stroke-width="1.1"/>`
      : `<circle r="5" fill="${GOLD}" stroke="${INK}" stroke-width="1.8"/><circle r="2.2" fill="none" stroke="${INK}" stroke-width="1"/>`;
    pileG.appendChild(g);
    const mx = x + dir * (REACH + 2);
    coins.push({
      el: g,
      x: mx,
      y: GROUND - 34,
      vx: dir * rand(10, 60),
      vy: -rand(30, 110),
      spin: rand(-400, 400),
      angle: 0,
      restY: GROUND - 4 - rand(0, Math.min(22, coins.length * 0.9)),
      landed: false,
    });
    void t;
  }

  function crumb() {
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("r", String(rand(1, 2)));
    c.setAttribute("fill", "#C98A4B");
    const cx = foodX + rand(-10, 10);
    const cy = GROUND - rand(4, 14);
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", String(cy));
    crumbG.appendChild(c);
    const born = performance.now();
    const vx = rand(-30, 30);
    const tick = (now: number) => {
      const s = (now - born) / 1000;
      if (s > 0.6 || !c.isConnected) return c.remove();
      c.setAttribute("cx", String(cx + vx * s));
      c.setAttribute("cy", String(Math.min(GROUND, cy - 30 * s + 160 * s * s)));
      c.setAttribute("opacity", String(1 - s / 0.6));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function setMode(m: Mode, t: number) {
    mode = m;
    modeAt = t;
  }

  placeFood();

  function step(t: number) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0);
    last = t;
    const inMode = (t - modeAt) / 1000;

    let headTilt = 0;
    let mouthOpen = 0.4;
    let sx = 1;
    let sy = 1;
    let shut = false;
    let hurkOn = 0;
    let headX = 0;
    let headY = 0;

    if (mode === "walk") {
      const target = foodX - dir * REACH;
      const want = Math.sign(foodX - x) || 1;
      if (want !== dir && Math.abs(foodX - x) > REACH) dir = want;
      const goal = foodX - dir * REACH;
      const dist = goal - x;
      const speed = 52;
      if (Math.abs(dist) < 1.5 || Math.sign(dist) !== dir) {
        x = Math.abs(dist) < 1.5 ? goal : x;
        if (Math.abs(foodX - x - dir * REACH) < 3) setMode("eat", t);
        else dir = -dir;
      } else {
        x += dir * Math.min(Math.abs(dist), speed * dt);
      }
      void target;
      walkPhase += dt * 9;
    } else if (mode === "eat") {
      headTilt = 28 + Math.sin(inMode * 22) * 5;
      headY = 14;
      headX = 4;
      mouthOpen = 0.6 + Math.abs(Math.sin(inMode * 22)) * 1.3;
      shut = true;
      const left = Math.max(0, 1 - inMode / 1.1);
      foodG.setAttribute("transform", `translate(${foodX} ${GROUND}) scale(${FOOD_SIZE * (0.2 + left * 0.8)})`);
      if (Math.random() < dt * 14) crumb();
      if (inMode > 1.1) {
        foodG.style.opacity = "0";
        bites += 1;
        if (bites >= nextPuke) {
          bites = 0;
          nextPuke = 2 + Math.floor(Math.random() * 3);
          setMode("heave", t);
        } else {
          placeFood();
          setMode("walk", t);
        }
      }
    } else if (mode === "heave") {
      // Three big heaves: the whole cat squashes and stretches, head pushes forward.
      const k = Math.sin(inMode * Math.PI * 2 * 1.6);
      sy = 1 - 0.09 * Math.max(0, k);
      sx = 1 + 0.07 * Math.max(0, k);
      headX = Math.max(0, k) * 4;
      headTilt = 10 + Math.max(0, k) * 10;
      mouthOpen = 0.6 + Math.max(0, k) * 1.4;
      shut = true;
      hurkOn = Math.max(0, k);
      if (inMode > 1.9) setMode("puke", t);
    } else if (mode === "puke") {
      headTilt = 26;
      headX = 4;
      headY = 6;
      mouthOpen = 2.6;
      shut = true;
      sy = 0.96;
      sx = 1.03;
      if (inMode < 1.0 && Math.random() < dt * 34) addCoin(t);
      if (inMode > 1.1) setMode("proud", t);
    } else {
      // Proud of it: sits up a little, tail going.
      mouthOpen = 0.5;
      sy = 1.03;
      if (inMode > 1.4) {
        pileFadeAt = t + 2600;
        placeFood();
        setMode("walk", t);
      }
    }

    const walking = mode === "walk";
    const bob = walking ? Math.abs(Math.sin(walkPhase)) * -2 : 0;
    cat.setAttribute("transform", `translate(${x.toFixed(1)} ${GROUND + bob})`);
    flip.setAttribute("transform", `scale(${dir} 1)`);
    squash.setAttribute("transform", `scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
    legs.forEach((leg, i) => {
      const base = leg.getAttribute("transform")!.replace(/ rotate\([^)]*\)/, "");
      const a = walking ? Math.sin(walkPhase + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 24 : 0;
      leg.setAttribute("transform", `${base} rotate(${a.toFixed(1)})`);
    });
    const wag = Math.sin(t / (mode === "proud" ? 90 : 260)) * (mode === "proud" ? 16 : 8);
    tail.setAttribute("transform", `rotate(${wag.toFixed(1)} -27 -30)`);
    head.setAttribute("transform", `translate(${30 + headX} ${-46 + headY}) rotate(${headTilt.toFixed(1)})`);
    mouth.setAttribute("transform", `translate(13 7) scale(1 ${mouthOpen.toFixed(2)})`);
    eye.style.display = shut ? "none" : "";
    eyeShut.style.display = shut ? "" : "none";
    hurk.setAttribute("opacity", hurkOn.toFixed(2));

    // Money: flies out, bounces once, settles into a pile; the pile fades while the cat walks on.
    for (const c of coins) {
      if (!c.landed) {
        c.vy += 520 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.angle += c.spin * dt;
        if (c.y >= c.restY) {
          c.y = c.restY;
          if (c.vy > 120) {
            c.vy *= -0.3;
            c.vx *= 0.5;
          } else {
            c.landed = true;
            c.angle = rand(-25, 25);
          }
        }
        c.x = Math.max(8, Math.min(W - 8, c.x));
      }
      c.el.setAttribute("transform", `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${c.angle.toFixed(0)})`);
    }
    if (t > pileFadeAt) {
      const fade = 1 - (t - pileFadeAt) / 900;
      pileG.setAttribute("opacity", String(Math.max(0, fade)));
      if (fade <= 0) {
        coins.forEach((c) => c.el.remove());
        coins = [];
        pileFadeAt = Infinity;
        pileG.setAttribute("opacity", "1");
      }
    }
  }

  frame = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(frame);
    coins.forEach((c) => c.el.remove());
    crumbG.replaceChildren();
  };
}
