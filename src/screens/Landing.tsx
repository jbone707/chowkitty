import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from "react";
import { usePageTitle } from "../lib/route";
import { FaqList } from "../components/FaqList";
import { LANDING_FAQ, SUPPORT_EMAIL } from "../lib/faq";
import { LegalLinks } from "../components/LegalLinks";
import { WAKE_PATTERN, canVibrate, needsWake, startPurr, type Purr } from "../lib/purr";

// The chowkitty.com front page (James, 2026-12-13): what Chowkitty does, then one big
// "Make this kitty purrrrr" button. Holding it purrs (the phone vibrates on Android; iPhone
// Safari has no vibration, so the button and the cat shake on screen instead) and letting go
// opens the sign-in screen. Signed-out visitors only. Basic questions and the support address sit above the last button.

const STEPS: { title: string; text: string; icon: ReactElement }[] = [
  {
    title: "Whose Turn to Cook",
    text: "The rotation lives on everyone's phone, with how many times each person has cooked this year.",
    icon: <PanIcon />,
  },
  {
    title: "Snap the Receipt",
    text: "Take a photo and Chowkitty reads the store, the items and the total. Or just type the total.",
    icon: <ReceiptIcon />,
  },
  {
    title: "Split It Fair",
    text: "Costs split by who actually ate. Covers and guests pay the same day. Dues and the kitty are tracked for you.",
    icon: <SplitIcon />,
  },
  {
    title: "Pay With No Fees",
    text: "Venmo, Cash App, PayPal or Zelle opens with the amount filled in. Tap \u201cI paid\u201d and the treasurer checks it off.",
    icon: <PhoneIcon />,
  },
];

export function Landing({ onEnter }: { onEnter: () => void }) {
  usePageTitle("Meal Money for the Fire House");
  // A line under the buttons after a short tap or the Android wake-up; both buttons share it.
  const [hint, setHint] = useState("");
  return (
    <div className="landing">
      <header className="top landing-top">
        <span className="brand">
          <img src="./logo.svg" alt="" />
          Chowkitty
        </span>
        <button type="button" className="link-btn" onClick={onEnter}>Sign in</button>
      </header>
      <main>
        <section className="landing-hero">
          <img className="landing-cat" src="./logo.svg" alt="Chowkitty's chubby orange cat eating from a bowl, surrounded by money" />
          <h1>The Meal Kitty for Your Fire House</h1>
          <p className="landing-lede">
            Chowkitty keeps track of who cooked, who ate and who owes, so the shift eats well and nobody has to chase anybody for
            grocery money.
          </p>
          <PurrButton onEnter={onEnter} hint={hint} onHint={setHint} />
        </section>

        <section className="landing-section" aria-labelledby="how">
          <h2 id="how">How It Works</h2>
          <ol className="landing-steps">
            {STEPS.map((s) => (
              <li key={s.title}>
                <span className="landing-icon" aria-hidden="true">{s.icon}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-section landing-facts" aria-labelledby="money">
          <h2 id="money">Your Money Stays Yours</h2>
          <p>
            Chowkitty never holds money. It keeps the books for your shift and points each person to one payment, straight to whoever
            is owed. Every shift at every station has its own kitty and its own treasurer, and nobody sees another shift's books.
          </p>
        </section>

        <section className="landing-section landing-facts" aria-labelledby="who">
          <h2 id="who">Made at the Fire House</h2>
          <p>
            Built by a firefighter for the way a real shift eats: roll call in the morning, one cook, three meals, covers and
            rideouts coming and going. Starting with Santa Rosa Fire.
          </p>
        </section>

        <section className="landing-section" aria-labelledby="faq">
          <h2 id="faq">Questions</h2>
          <FaqList items={LANDING_FAQ} />
          <p className="small" style={{ marginTop: 12 }}>
            Anything else? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
          </p>
        </section>

        <section className="landing-end">
          <p className="landing-lede">Hungry? Sign in or make an account. It's free.</p>
          <PurrButton onEnter={onEnter} hint={hint} onHint={setHint} />
        </section>
      </main>
      <footer className="landing-foot small">
        <LegalLinks />
        <div>© {new Date().getFullYear()} Chowkitty</div>
      </footer>
    </div>
  );
}

/** Purrs while held (vibration where the phone allows it, a shake everywhere), opens sign-in on release. */
/** How long the button must be held before letting go opens sign-in. */
export const HOLD_MS = 900;

function PurrButton({ onEnter, hint, onHint }: { onEnter: () => void; hint: string; onHint: (h: string) => void }) {
  const [purring, setPurring] = useState(false);
  const purr = useRef<Purr | null>(null);
  const started = useRef(0);
  // This press can't vibrate yet (Android Chrome before the first tap): it wakes the kitty instead.
  const waking = useRef(false);

  const stop = () => {
    purr.current?.stop();
    purr.current = null;
    setPurring(false);
    document.documentElement.classList.remove("purring");
  };
  useEffect(() => stop, []);

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // Keep getting this finger's events even if it slides a little.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    purr.current?.stop();
    waking.current = needsWake();
    purr.current = waking.current ? { stop: () => undefined } : startPurr();
    started.current = performance.now();
    onHint("");
    setPurring(true);
    document.documentElement.classList.add("purring");
  };
  const release = (inside: boolean) => {
    if (!purr.current) return;
    const held = performance.now() - started.current;
    stop();
    if (!inside) return;
    if (waking.current && !needsWake()) {
      // Lifting the finger counted as the first tap: a short purr now, and the next hold purrs throughout.
      try {
        navigator.vibrate(WAKE_PATTERN);
      } catch {
        // No purr; the next hold still works.
      }
      onHint("Kitty's awake. Now press and hold to feel the purr.");
      return;
    }
    // A quick tap only teases the kitty: sign-in opens after a real hold.
    if (held < HOLD_MS) {
      onHint("Keep holding until the gold bar fills up.");
      return;
    }
    onEnter();
  };
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    // Let go over the button: in you go. Slid off first: changed your mind.
    const r = e.currentTarget.getBoundingClientRect();
    release(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
  };

  return (
    <div className="purr-wrap">
      <button
        type="button"
        className={"btn primary purr-btn" + (purring ? " is-purring" : "")}
        style={{ ["--hold" as string]: HOLD_MS + "ms" }}
        onPointerDown={down}
        onPointerUp={up}
        // The phone took the touch over (a system gesture): count it as a release on the button.
        onPointerCancel={() => release(true)}
        onContextMenu={(e) => e.preventDefault()}
        // Keyboard and screen readers: no hold, a short purr and straight in.
        onClick={(e) => {
          if (e.detail !== 0 || purr.current) return;
          if (canVibrate()) navigator.vibrate(120);
          onEnter();
        }}
      >
        <span className="purr-fill" aria-hidden="true" />
        <PawIcon />
        <span>Make this kitty purrrrr</span>
      </button>
      <p className="purr-hint small" aria-live="polite">{hint}</p>
    </div>
  );
}

function PawIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <ellipse cx="12" cy="16" rx="5" ry="4.2" />
        <ellipse cx="5.5" cy="10.5" rx="2.1" ry="2.6" />
        <ellipse cx="9.5" cy="6.5" rx="2.1" ry="2.7" />
        <ellipse cx="14.5" cy="6.5" rx="2.1" ry="2.7" />
        <ellipse cx="18.5" cy="10.5" rx="2.1" ry="2.6" />
      </g>
    </svg>
  );
}

const S = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function PanIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" {...S}>
      <path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path d="M2 11h20" />
      <path d="M9 3c0 1.5 1 1.5 1 3.5M14 3c0 1.5 1 1.5 1 3.5" />
    </svg>
  );
}
function ReceiptIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" {...S}>
      <path d="M6 2h12v20l-3-2-3 2-3-2-3 2z" />
      <path d="M9 7h6M9 11h6M9 15h3" />
    </svg>
  );
}
function SplitIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" {...S}>
      <path d="M11 4a9 9 0 1 0 9 9h-9z" />
      <path d="M14 1.5V10h8.5A8.5 8.5 0 0 0 14 1.5z" />
    </svg>
  );
}
function PhoneIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" {...S}>
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M10 18h4" />
      <path d="M12 7v6M10 8.5c0-1 1-1.5 2-1.5s2 .5 2 1.5-1 1.3-2 1.5-2 .5-2 1.5 1 1.5 2 1.5 2-.5 2-1.5" />
    </svg>
  );
}
