import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import * as api from "./cloud";
import { turnOff } from "./push";
import { CloudStoreProvider } from "./cloudStore";
import { StoreProvider } from "./store";
import type { MemberId, Shift } from "./types";
import { Joining, NewPassword, SignIn, StartShift, Loading } from "../screens/SignIn";
import { Landing } from "../screens/Landing";

// Which books this phone shows (shared crew accounts, 2026-12-13):
//  - no Supabase settings in this build: the sample stations, as in v1;
//  - "Try the sample station": the sample stations, no account needed;
//  - signed out: the sign-in screen (an invite link says who it's for);
//  - signed in: your shift, shared live with your crew.

const SAMPLE = "chowkitty:sample";
const LAST = "chowkitty:shift";
const JOIN = "chowkitty:join";

export interface Account {
  /** Shared accounts are switched on for this site. */
  ready: boolean;
  email: string | null;
  sample: boolean;
  shifts: api.MyShift[];
  shiftId: string | null;
  trySample: () => void;
  leaveSample: () => void;
  switchShift: (id: string) => void;
  /** Just joined or started another shift: open it. */
  joined: (id: string) => Promise<void>;
  /** Leave a shift (not as its main treasurer). */
  leave: (id: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AccountCtx = createContext<Account>({
  ready: false, email: null, sample: true, shifts: [], shiftId: null,
  trySample: () => undefined, leaveSample: () => undefined, switchShift: () => undefined,
  joined: async () => undefined, leave: async () => undefined, signOut: async () => undefined,
});

export function useAccount(): Account {
  return useContext(AccountCtx);
}

function readFlag(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function writeFlag(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // Private browsing: the choice lasts this visit only.
  }
}

/** An invite token from the address (?join=...), kept until it's used. */
function takeJoinToken(): string | null {
  const q = new URLSearchParams(location.search).get("join");
  if (q) {
    writeFlag(JOIN, q);
    const clean = new URL(location.href);
    clean.searchParams.delete("join");
    history.replaceState(history.state, "", clean.pathname + clean.search + clean.hash);
  }
  return q ?? readFlag(JOIN);
}

/** Go straight to sign-in, past the landing page. */
function skipLanding(): boolean {
  if (/^#signin$/.test(location.hash) || /(^|[#&])(access_token|error|type)=/.test(location.hash)) return true;
  try {
    return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

interface Open {
  shiftId: string;
  meId: MemberId;
  first: { doc: Shift; version: number };
}

export function AccountRoot({ children }: { children: ReactNode }) {
  const [sample, setSample] = useState(() => !api.cloudReady || readFlag(SAMPLE) === "1");
  const [join, setJoin] = useState<string | null>(() => (api.cloudReady ? takeJoinToken() : null));
  const [session, setSession] = useState<Session | null | undefined>(api.cloudReady ? undefined : null);
  const [shifts, setShifts] = useState<api.MyShift[] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [problem, setProblem] = useState("");
  // Joined through a general invite: signed up, but no shift's books yet.
  const [welcome, setWelcome] = useState(false);
  const [pick, setPick] = useState<string | null>(() => readFlag(LAST));

  // An invite link always means "join", even on a phone that was showing the samples.
  useEffect(() => {
    if (join && sample && api.cloudReady) {
      setSample(false);
      writeFlag(SAMPLE, null);
    }
  }, [join, sample]);

  // Opened from a "set a new password" email: ask for the new password before anything else.
  const [recovering, setRecovering] = useState(() => api.cloudReady && /(^|[#&])type=recovery(&|$)/.test(location.hash));

  useEffect(() => {
    if (!api.cloudReady) return;
    void api.getSession().then((s) => setSession(s));
    const offRecovery = api.onPasswordRecovery(() => setRecovering(true));
    const offSession = api.onSessionChange((s) => setSession(s));
    return () => {
      offRecovery();
      offSession();
    };
  }, []);

  const userId = session?.user.id ?? null;

  // The sign-in link leaves the session (or why it failed) after the # in the address. Take it
  // out once read, so it never sits in the address bar or history.
  useEffect(() => {
    if (/(^|[#&])(access_token|error)=/.test(location.hash) && session !== undefined) {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }, [session]);

  // Signed in: take any invite, then find this person's shifts and open one.
  const loadShifts = useCallback(async () => {
    setProblem("");
    try {
      if (join) {
        try {
          const id = await api.acceptInvite(join);
          setPick(id);
          writeFlag(LAST, id);
        } catch (e) {
          // Not a shift invite: it may be a general invite to Chowkitty.
          if ((e as { code?: string }).code !== "P0002") setProblem(api.friendly(e));
          else {
            try {
              await api.acceptPersonInvite(join);
              setWelcome(true);
            } catch (x) {
              setProblem(api.friendly(x));
            }
          }
        }
        writeFlag(JOIN, null);
        setJoin(null);
      }
      setShifts(await api.myShifts());
    } catch (e) {
      setProblem(api.friendly(e));
      setShifts([]);
    }
  }, [join]);

  useEffect(() => {
    if (sample || !userId) {
      setShifts(null);
      setOpen(null);
      return;
    }
    void loadShifts();
  }, [sample, userId, loadShifts]);

  useEffect(() => {
    if (!shifts || !userId || !shifts.length) return;
    const id = shifts.some((s) => s.id === pick) ? pick! : shifts[0].id;
    if (open?.shiftId === id) return;
    let live = true;
    void (async () => {
      try {
        const [first, linked] = await Promise.all([api.loadShift(id), api.linkedMembers(id)]);
        const me = linked.find((l) => l.userId === userId);
        if (live && me) setOpen({ shiftId: id, meId: me.memberId, first });
      } catch (e) {
        if (live) setProblem(api.friendly(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [shifts, pick, userId, open?.shiftId]);

  const account: Account = {
    ready: api.cloudReady,
    email: session?.user.email ?? null,
    sample,
    shifts: shifts ?? [],
    shiftId: open?.shiftId ?? null,
    trySample: () => {
      writeFlag(SAMPLE, "1");
      setSample(true);
      location.hash = "";
    },
    leaveSample: () => {
      writeFlag(SAMPLE, null);
      setSample(false);
      location.hash = "";
    },
    switchShift: (id) => {
      writeFlag(LAST, id);
      setPick(id);
      setOpen(null);
      location.hash = "";
    },
    joined: async (id) => {
      writeFlag(LAST, id);
      setPick(id);
      setOpen(null);
      await loadShifts();
      location.hash = "";
    },
    leave: async (id) => {
      await api.leaveShift(id);
      if (open?.shiftId === id) {
        writeFlag(LAST, null);
        setPick(null);
        setOpen(null);
      }
      await loadShifts();
    },
    signOut: async () => {
      // This phone stops getting pay reminders for this sign-in (other phones keep theirs).
      await turnOff().catch(() => undefined);
      await api.signOut();
      setOpen(null);
      setShifts(null);
      location.hash = "";
    },
  };

  // Signed-out visitors to the website see the landing page first (James, 2026-12-13); its
  // purr button opens sign-in as #signin, so Back returns to it. Invite links, sign-in returns
  // and the installed Home Screen app go straight to sign-in.
  const [signingIn, setSigningIn] = useState(skipLanding);
  useEffect(() => {
    const on = () => setSigningIn(skipLanding());
    window.addEventListener("popstate", on);
    window.addEventListener("hashchange", on);
    return () => {
      window.removeEventListener("popstate", on);
      window.removeEventListener("hashchange", on);
    };
  }, []);
  const enter = () => {
    history.pushState(history.state, "", location.pathname + location.search + "#signin");
    setSigningIn(true);
    window.scrollTo(0, 0);
  };

  let body: ReactNode;
  if (sample) body = <StoreProvider>{children}</StoreProvider>;
  else if (session === undefined) body = <Loading />;
  else if (!session) body = join || signingIn ? <SignIn join={join} /> : <Landing onEnter={enter} />;
  else if (recovering) body = <NewPassword onDone={() => setRecovering(false)} />;
  else if (shifts === null || (join && !problem)) body = <Joining />;
  else if (!shifts.length) body = <StartShift problem={problem} welcome={welcome} onCreated={(id) => { writeFlag(LAST, id); setPick(id); void loadShifts(); }} />;
  else if (!open) body = problem ? <StartShift problem={problem} onCreated={() => void loadShifts()} /> : <Loading />;
  else body = (
    <CloudStoreProvider key={open.shiftId} shiftId={open.shiftId} userId={userId!} first={open.first} meId={open.meId}
      onGone={() => { setOpen(null); void loadShifts(); }}>
      {children}
    </CloudStoreProvider>
  );
  return <AccountCtx.Provider value={account}>{body}</AccountCtx.Provider>;
}
