import { useCallback, useEffect, useState } from "react";
import { call, formatDay, formatWhen, plural, say } from "./api";

// Usage: are people actually using Chowkitty? Counts only; nothing from any shift's books.
// Admin accounts are left out of every number.

interface Day { day: string; active: number; peakOnline: number; signIns: number; failed: number; signUps: number; errors: number }
export interface UsageData {
  today: string;
  accounts: { total: number; new7: number; new30: number; signedIn1: number; signedIn7: number; signedIn30: number };
  online: { now: number; nowSignedIn: number; peakToday: number; peak30: number; peak30At: string | null };
  active: { day: number; week: number; month: number; visitorsWeek: number };
  events: { signIns1: number; signIns7: number; failed1: number; failed7: number; signUps7: number; resets7: number; errors1: number; errors7: number };
  kitties: { total: number; withCrew: number; saved7: number; remindersOn: number };
  days: Day[];
  failedByEmail: { email: string; n: number; last: string; hasAccount: boolean }[];
  recentErrors: { at: string; detail: string | null; path: string | null; build: string | null; email: string | null }[];
}

const SERIES: { key: keyof Omit<Day, "day">; label: string; what: string }[] = [
  { key: "active", label: "Active people", what: "signed-in people who had the app open" },
  { key: "peakOnline", label: "Peak online", what: "most phones and computers open at once" },
  { key: "signIns", label: "Sign-ins", what: "successful sign-ins" },
  { key: "failed", label: "Failed sign-ins", what: "sign-ins that didn't work" },
  { key: "signUps", label: "New accounts", what: "accounts created" },
  { key: "errors", label: "Errors", what: "errors the app reported" },
];

export function Usage({ onFindPerson }: { onFindPerson: (email: string) => void }) {
  const [data, setData] = useState<UsageData | null>(null);
  const [err, setErr] = useState("");
  const [at, setAt] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const out = await call<{ usage: UsageData }>("usage", { tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setData(out.usage);
      setErr("");
      setAt(new Date().toISOString());
    } catch (e) {
      setErr(say(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => clearInterval(t);
  }, [load]);

  if (!data) return err ? <div className="error" role="alert">{err}</div> : <p role="status" className="lede">Counting...</p>;
  const { accounts: a, online: o, active: act, events: ev, kitties: k } = data;

  return (
    <div className="stack-lg">
      <div className="section-head">
        <div>
          <h1>Usage</h1>
          <p className="lede">Updated {formatWhen(at)}. Refreshes every minute. Admin accounts aren't counted.</p>
        </div>
        <button type="button" className="btn ghost" onClick={load} disabled={busy}>{busy ? "Refreshing..." : "Refresh"}</button>
      </div>
      {err && <div className="error" role="alert">{err}</div>}

      <section aria-labelledby="h-now">
        <h2 id="h-now" className="eyebrow">Right Now</h2>
        <div className="tiles">
          <Tile big value={o.now} label="Online now" sub={`${plural(o.nowSignedIn, "signed-in person", "signed-in people")}, last 10 minutes`} />
          <Tile value={o.peakToday} label="Peak online today" sub="most open at the same time" />
          <Tile value={o.peak30} label="Peak online, 30 days" sub={o.peak30At ? formatWhen(o.peak30At) : "none yet"} />
        </div>
      </section>

      <section aria-labelledby="h-people">
        <h2 id="h-people" className="eyebrow">People Using It</h2>
        <div className="tiles">
          <Tile value={act.day} label="Active today" sub="signed in and opened the app" />
          <Tile value={act.week} label="Active this week" sub="last 7 days" />
          <Tile value={act.month} label="Active this month" sub="last 30 days" />
          <Tile value={a.total} label="Accounts" sub={`${a.new7} new this week, ${a.new30} this month`} />
          <Tile value={act.visitorsWeek} label="Visitors this week" sub="opened the site without signing in" />
        </div>
      </section>

      <section aria-labelledby="h-signin">
        <h2 id="h-signin" className="eyebrow">Sign-Ins and Errors</h2>
        <div className="tiles">
          <Tile value={ev.signIns1} label="Sign-ins today" sub={`${ev.signIns7} in 7 days`} />
          <Tile value={ev.failed1} label="Failed sign-ins today" sub={`${ev.failed7} in 7 days`} warn={ev.failed1 > 0} />
          <Tile value={ev.errors1} label="Errors today" sub={`${ev.errors7} in 7 days`} warn={ev.errors1 > 0} />
          <Tile value={ev.signUps7} label="New accounts, 7 days" sub={`${ev.resets7} asked for a reset link`} />
        </div>
      </section>

      <section aria-labelledby="h-kitties">
        <h2 id="h-kitties" className="eyebrow">Kitties</h2>
        <div className="tiles">
          <Tile value={k.total} label="Kitties" sub="stations and shifts started" />
          <Tile value={k.withCrew} label="With a crew" sub="2 or more people signed in" />
          <Tile value={k.saved7} label="Used this week" sub="something saved in 7 days" />
          <Tile value={k.remindersOn} label="Reminders on" sub="people with pay reminders" />
        </div>
      </section>

      <Trend days={data.days} />

      <section aria-labelledby="h-failed" className="stack">
        <h2 id="h-failed" className="eyebrow">Failed Sign-Ins, Last 7 Days</h2>
        {data.failedByEmail.length === 0 ? (
          <p className="small">None. Everyone who tried got in.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Email typed</th><th className="r">Tries</th><th>Last try</th><th></th></tr></thead>
              <tbody>
                {data.failedByEmail.map((f) => (
                  <tr key={f.email}>
                    <td>{f.email}</td>
                    <td className="r num">{f.n}</td>
                    <td>{formatWhen(f.last)}</td>
                    <td className="r">
                      {f.hasAccount
                        ? <button type="button" className="link-btn" onClick={() => onFindPerson(f.email)}>Help them</button>
                        : <span className="small">No account with this email</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="h-errors" className="stack">
        <h2 id="h-errors" className="eyebrow">Recent Errors</h2>
        {data.recentErrors.length === 0 ? (
          <p className="small">No errors reported.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>What happened</th><th>Screen</th><th>Who</th><th>Version</th></tr></thead>
              <tbody>
                {data.recentErrors.map((x, i) => (
                  <tr key={i}>
                    <td className="nowrap">{formatWhen(x.at)}</td>
                    <td className="break">{x.detail ?? "No details"}</td>
                    <td>{x.path || "Home"}</td>
                    <td>{x.email ?? "Not signed in"}</td>
                    <td className="small">{x.build ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Tile({ value, label, sub, big, warn }: { value: number; label: string; sub?: string; big?: boolean; warn?: boolean }) {
  return (
    <div className={"card stat-tile" + (big ? " big" : "") + (warn ? " warn" : "")}>
      <div className="stat-label">{label}</div>
      <div className="stat-value num">{value.toLocaleString("en-US")}</div>
      {sub && <div className="small">{sub}</div>}
    </div>
  );
}

/** One measure at a time, last 30 days, as bars (one series: no legend). Table view behind a tap. */
function Trend({ days }: { days: Day[] }) {
  const [pick, setPick] = useState(SERIES[0].key);
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const s = SERIES.find((x) => x.key === pick)!;
  const values = days.map((d) => d[pick]);
  const max = Math.max(1, ...values);
  const top = niceTop(max);
  const W = 720, H = 200, padL = 34, padB = 22, padT = 10;
  const bw = (W - padL) / days.length;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / top);
  const total = values.reduce((n, v) => n + v, 0);
  return (
    <section aria-labelledby="h-trend" className="card stack">
      <div className="section-head" style={{ flexWrap: "wrap" }}>
        <h2 id="h-trend" className="eyebrow">Last 30 Days</h2>
        <button type="button" className="link-btn" onClick={() => setAsTable(!asTable)}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      <div className="chips" role="group" aria-label="What to show">
        {SERIES.map((x) => (
          <button key={x.key} type="button" className="chip" aria-pressed={x.key === pick} onClick={() => setPick(x.key)}>{x.label}</button>
        ))}
      </div>
      <p className="small">{s.label}: {s.what}. {total.toLocaleString("en-US")} over 30 days{pick === "peakOnline" || pick === "active" ? " (added up by day)" : ""}.</p>
      {asTable ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Day</th>{SERIES.map((x) => <th key={x.key} className="r">{x.label}</th>)}</tr></thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day}><td>{formatDay(d.day)}</td>{SERIES.map((x) => <td key={x.key} className="r num">{d[x.key]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${s.label} per day for the last 30 days. Highest ${max}.`}>
            {[0, top / 2, top].map((g) => (
              <g key={g}>
                <line x1={padL} x2={W} y1={y(g)} y2={y(g)} className="grid" />
                <text x={padL - 6} y={y(g) + 4} className="axis" textAnchor="end">{g}</text>
              </g>
            ))}
            {days.map((d, i) => {
              const v = d[pick];
              const x = padL + i * bw + 1;
              const h = Math.max(0, y(0) - y(v));
              return (
                <g key={d.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${formatDay(d.day)}: ${v}`}>
                  <rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
                  {v > 0 && <path d={barPath(x, y(v), Math.max(2, bw - 2), h)} className={"bar" + (hover === i ? " on" : "")} />}
                  {(i % 5 === 4 || i === days.length - 1) && (
                    <text x={x + (bw - 2) / 2} y={H - 6} className="axis" textAnchor="middle">{formatDay(d.day)}</text>
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div className="tip" style={{ left: `${((padL + hover * bw + bw / 2) / W) * 100}%` }} role="status">
              <strong>{formatDay(days[hover].day)}</strong> {days[hover][pick].toLocaleString("en-US")} {s.label.toLowerCase()}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function niceTop(max: number): number {
  if (max <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= max) return Math.ceil((m * step) / 2) * 2;
  return max;
}

/** A bar anchored to the baseline with a 4px rounded top. */
function barPath(x: number, top: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  const b = top + h;
  return `M${x},${b} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${b} Z`;
}
