import { useState, type FormEvent } from "react";
import { centsToInput, formatDate, formatLongDate, formatMoney, mealKindLabel, parseMoney, plural } from "../lib/format";
import { guestDues, netBalances, suggestTransfers } from "../lib/ledger";
import { More } from "../components/More";
import { priorOwed } from "../lib/balance";
import { newId } from "../lib/ids";
import { addDays, currentDay, dayDate, mealEaters, nextMeal, peopleHere, receiptsTotal, resolveCooks, rotationView, shiftCook, startTour, tourComplete, tourCooks } from "../lib/tour";
import { cookCounts } from "../lib/wrapup";
import { go, href, usePageTitle } from "../lib/route";
import { appsFor, waitingOnMe } from "../lib/pay";
import { PushCard } from "../components/PushCard";
import { useCloud } from "../lib/cloudStore";
import { memberName, useStore } from "../lib/store";
import type { Meal, PlannedMeal } from "../lib/types";

// This Shift: the shift's meals in order. The next one sits on top with its one next step.
// "Me": the personal view everyone gets, treasurer included. Running the shift lives in ControlPanel.
export function Home() {
  const { shift, data, today, updateShift } = useStore();
  const isTreasurer = false;
  usePageTitle("Me");
  const tour = shift.tour;
  const me = data.meId;
  const mine = netBalances(shift).get(me) ?? 0;
  // Unpaid from earlier shifts carries over into what you owe now.
  const carried = Math.min(Math.max(0, priorOwed(shift).get(me) ?? 0), Math.max(0, -mine));
  const carriedLine = carried > 0 ? <span className="small" style={{ display: "block" }}>Includes {formatMoney(carried)} from earlier shifts</span> : null;
  // Who to pay: the treasurer (for the kitty), or straight to whoever bought the food.
  const treasurerFirst = shift.treasurerId === me ? "the kitty" : memberName(shift, shift.treasurerId).split(" ")[0];
  const toAnswer = waitingOnMe(shift, me, today);
  const cloud = useCloud();
  const hasPayApp = appsFor(shift.members.find((m) => m.id === me)?.pay).length > 0;
  const payWho = shift.payThrough === "shopper"
    ? `Pay ${suggestTransfers(netBalances(shift)).filter((t) => t.from === me).map((t) => `${memberName(shift, t.to).split(" ")[0]} ${formatMoney(t.amount)}`).join(", ") || "the cook"}`
    : `Pay ${treasurerFirst === "the kitty" ? "the kitty" : `${treasurerFirst} for the kitty`}`;

  if (!tour) {
    return (
      <div className="stack-lg">
        <div>
          <div className="eyebrow">{shift.station} · {shift.name}</div>
          <h1>This Shift</h1>
        </div>
        <div className="card" style={{ padding: 16 }}>
          {isTreasurer ? "Start the shift when the crew comes on. You'll take roll call, then the meals line up." : "The treasurer hasn't started this shift yet."}
        </div>
        {isTreasurer && (
          <button className="btn primary" onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>
            Start the shift
          </button>
        )}
      </div>
    );
  }

  const day = currentDay(tour);
  const cooks = resolveCooks(shift, tour);
  const next = nextMeal(tour);
  // Past meals are the shift cook's, so you can heart one and ask them for it.
  const shiftCookId = shiftCook(shift, tour, next?.day ?? day);
  const pastByCook = shiftCookId ? shift.meals.filter((m) => m.cook === shiftCookId && !m.vendored).slice(0, 12) : [];
  const rollDue = next && tour.days[next.day].here === null;
  const allDone = !next;

  return (
    <div className="stack-lg" style={{ gap: 20 }}>
      <div>
        <div className="eyebrow">{shift.station} · {shift.name}</div>
        <h1>{allDone ? "Shift Done" : `Day ${day + 1} of ${tour.days.length}`}</h1>
        <div className="small">{formatLongDate(dayDate(tour, day))}</div>
      </div>

      {mine < 0 && !shift.tour?.totalsConfirmed && (
        <div className="quiet-link" style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", cursor: "default" }}>
          <span>You owe <span className="num" style={{ color: "var(--red)", fontWeight: 700 }}>{formatMoney(mine)}</span> so far{carriedLine}</span>
          <span className="small">Waiting for {shift.treasurerId === me ? "you" : memberName(shift, shift.treasurerId).split(" ")[0]} to confirm totals</span>
        </div>
      )}
      {toAnswer.length > 0 && (
        <a className="card" href={href("pay")} style={{ padding: 14, display: "block", color: "inherit", textDecoration: "none", borderColor: "var(--ink)" }}>
          <div style={{ fontWeight: 700 }}>
            {toAnswer.length === 1
              ? `${memberName(shift, toAnswer[0].from).split(" ")[0]} says they paid ${toAnswer[0].to === "kitty" ? "the kitty" : "you"} ${formatMoney(toAnswer[0].amount)}`
              : `${toAnswer.length} people say they paid ${toAnswer.every((t) => t.to === "kitty") ? "the kitty" : "you"}`}
          </div>
          <div className="small">Tap to say whether it came.</div>
        </a>
      )}
      {mine < 0 && shift.tour?.totalsConfirmed && (
        <section className="card" style={{ padding: 16 }} aria-label="What you owe">
          <div>You owe <span className="num" style={{ color: "var(--red)", fontWeight: 700 }}>{formatMoney(mine)}</span>. {payWho}{carriedLine}</div>
          <button className="btn primary" style={{ width: "100%", marginTop: 10 }} onClick={() => go("pay")}>Pay {formatMoney(mine)}</button>
        </section>
      )}
      {mine > 0 && (
        <div className="quiet-link" style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", cursor: "default" }}>
          <span>You're owed {formatMoney(mine)}</span>
          {!hasPayApp && <a className="small" href={href("payapps")}>Add how you get paid</a>}
        </div>
      )}

      {cloud && <PushCard compact />}

      {rollDue && next && isTreasurer ? (
        <section className="card" style={{ padding: 16 }} aria-label="Roll call">
          <div className="big" style={{ fontSize: 20 }}>Who's here{next.day === 0 ? " today" : ` on day ${next.day + 1}`}?</div>
          <div className="small" style={{ marginTop: 4 }}>Uncheck anyone who's off and add overtime or trades. It fills in who's eating and who cooks.</div>
          {isTreasurer ? (
            <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={() => go("here")}>Take roll call</button>
          ) : (
            <div className="small" style={{ marginTop: 8, fontWeight: 600 }}>Waiting on the treasurer.</div>
          )}
        </section>
      ) : next ? (
        <NextMeal meal={next} cook={cooks.get(next.id) ?? null} />
      ) : (
        <section className="card" style={{ padding: 16 }} aria-label="Shift done">
          <div className="big" style={{ fontSize: 20 }}>That's the shift.</div>
          <div className="small" style={{ marginTop: 4 }}>
            {plural(tour.meals.filter((m) => m.status === "done").length, "meal")} logged.
          </div>
          {isTreasurer && (
            <button className="btn primary" style={{ width: "100%", marginTop: 8 }}
              onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>
              Start the next shift
            </button>
          )}
        </section>
      )}

      {/* The cook's past meals sit up by the announcement, even before the cook is confirmed (James, 2026-12-13). */}
      {shiftCookId && (
        <More label={shiftCookId === me ? "Your past meals" : `Past meals by ${memberName(shift, shiftCookId)}`}>
          {pastByCook.length ? (
            <>
              <div className="small" style={{ marginBottom: 6 }}>{shiftCookId === me ? "What the crew liked from you before." : `Tap the heart on meals you liked. You can ask ${memberName(shift, shiftCookId).split(" ")[0]} for one this shift.`}</div>
              <div className="list">
                {pastByCook.map((m) => (
                  <div className="row" key={m.id} style={{ padding: "4px 4px 4px 14px" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{m.title}</div>
                      <div className="small">{formatDate(m.date, today)}</div>
                    </div>
                    <Heart meal={m} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="small">No past meals by {shiftCookId === me ? "you" : memberName(shift, shiftCookId)} yet.</div>
          )}
        </More>
      )}

      {tour.days.map((d, i) => {
        const meals = tour.meals.filter((m) => m.day === i);
        const covers = d.covers.length;
        return (
          <section key={i} aria-label={`Day ${i + 1}`}>
            <div className="section-head">
              <h2 className="eyebrow" style={{ margin: 0 }}>Day {i + 1} · {formatDate(dayDate(tour, i), today)}</h2>
              <span className="small">
                {d.here ? `${d.here.length} here${covers ? ` + ${plural(covers, "cover")}` : ""}` : "Roll call to come"}
              </span>
            </div>
            <div className="list">
              {meals.map((m) => <MealRow key={m.id} meal={m} cook={cooks.get(m.id) ?? null} isNext={m.id === next?.id} />)}
            </div>
          </section>
        );
      })}
      {peopleHere(shift, tour, day).length === 0 && <div className="small">Nobody is checked in yet.</div>}

      <CookOrder />

    </div>
  );
}

/** Set amount: what each person owes for this shift. The treasurer can change any one. */
export function ShiftAmounts() {
  const { shift, updateShift } = useStore();
  const tour = shift.tour!;
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const charges = shift.charges.filter((c) => c.tourId === tour.id);
  const people = [...new Set(charges.map((c) => c.memberId))];
  const total = (id: string) => charges.filter((c) => c.memberId === id).reduce((a, c) => a + c.amount, 0);
  function save(id: string) {
    const v = parseMoney(text);
    if (v === null || v < 0) return setErr("Enter an amount, like 20.00. Use 0 if they owe nothing.");
    setErr("");
    const mine = charges.filter((c) => c.memberId === id);
    // Put the whole amount on their first day and mark it typed by hand.
    updateShift((s) => ({
      ...s,
      charges: s.charges.flatMap((c) => (c.tourId !== tour.id || c.memberId !== id ? [c] : c.id === mine[0].id ? [{ ...c, amount: v, manual: true }] : [])),
    }));
    setEditing(null);
  }
  if (!people.length) return null;
  return (
    <More label="Set amounts this shift">
      <div className="list">
        {people.map((id) => (
          <div className="row" key={id} style={{ padding: "6px 8px 6px 14px" }}>
            <div style={{ fontWeight: 500 }}>{memberName(shift, id)}</div>
            {editing === id ? (
              <div style={{ display: "flex", gap: 6 }}>
                <label htmlFor={"amt-" + id} className="sr-only">Amount for {memberName(shift, id)}</label>
                <input id={"amt-" + id} className="input num" style={{ width: 90 }} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
                <button type="button" className="btn" onClick={() => save(id)}>Save</button>
              </div>
            ) : (
              <button type="button" className="link-btn num" onClick={() => { setEditing(id); setText(centsToInput(total(id))); setErr(""); }}>
                {formatMoney(total(id))}{charges.some((c) => c.memberId === id && c.manual) ? " (set by hand)" : ""}
              </button>
            )}
          </div>
        ))}
      </div>
      {err && <div className="error" role="alert" style={{ marginTop: 6 }}>{err}</div>}
    </More>
  );
}

/** Like a meal so you can ask that cook for it again. */
export function Heart({ meal }: { meal: Meal }) {
  const { shift, data, updateShift } = useStore();
  const on = shift.favorites.some((f) => f.by === data.meId && f.mealId === meal.id);
  return (
    <button type="button" className="link-btn" aria-pressed={on} aria-label={on ? `Unlike ${meal.title}` : `Like ${meal.title}`}
      style={{ minWidth: 44, fontSize: 20, color: on ? "var(--red)" : "var(--muted)" }}
      onClick={() => updateShift((s) => ({
        ...s,
        favorites: on ? s.favorites.filter((f) => !(f.by === data.meId && f.mealId === meal.id)) : [...s.favorites, { by: data.meId, mealId: meal.id }],
      }))}>
      {on ? "\u2665" : "\u2661"}
    </button>
  );
}

function cookLabel(meal: PlannedMeal, cook: string | null, me: string, name: string) {
  if (meal.status === "skipped") return "Skipped";
  if (!cook) return "No cook yet";
  return (cook === me ? "You" : name) + (meal.guestCook ? " (guest cook)" : "");
}

function MealRow({ meal, cook, isNext }: { meal: PlannedMeal; cook: string | null; isNext: boolean }) {
  const { shift, data } = useStore();
  const done = meal.status === "done";
  const logged = done ? shift.meals.find((x) => x.id === meal.mealId) : undefined;
  const so = receiptsTotal(meal);
  const right = done ? formatMoney(logged?.total ?? so) : meal.status === "skipped" ? "" : so ? `${formatMoney(so)} so far` : "";
  // The confirmed cook sees each meal's headcount (read-only) so they know how much to buy.
  const cookSees = meal.status === "open" && !!shift.tour?.cookConfirmed && cook === data.meId;
  const dues = logged ? guestDues(shift).filter((d) => d.mealId === logged.id) : [];
  return (
    <div className="row" style={{ padding: "10px 14px", alignItems: "flex-start", opacity: meal.status === "skipped" ? 0.55 : 1, background: isNext ? "var(--green-tint)" : undefined }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontWeight: 700 }}>
          {mealKindLabel(meal.kind)}
          <span style={{ fontWeight: 500 }}> · {cookLabel(meal, cook, data.meId, cook ? memberName(shift, cook) : "")}</span>
        </div>
        {cookSees && <div className="small" style={{ marginTop: 2, fontWeight: 600 }}>{mealEaters(shift, shift.tour!, meal).length} eating</div>}
        {meal.menu && <div className="small" style={{ marginTop: 2 }}>{meal.menu}</div>}
        {meal.requests?.length ? <div className="small" style={{ marginTop: 2 }}>Requested: {[...new Set(meal.requests.map((r) => shift.meals.find((m) => m.id === r.mealId)?.title))].join(", ")}</div> : null}
        {dues.map((d) => (
          <div key={d.from} className="small owes" style={{ marginTop: 2, fontWeight: 600 }}>
            Due today: {memberName(shift, d.from)} pays {memberName(shift, d.to)} {formatMoney(d.amount)}
          </div>
        ))}
      </div>
      {logged && logged.cook && !logged.vendored && <Heart meal={logged} />}
      <div className="small num" style={{ fontWeight: 600, textAlign: "right", flexShrink: 0 }}>
        {done ? <span style={{ color: "var(--green-ink)" }}>{right} logged</span> : right}
      </div>
    </div>
  );
}

/** The next meal: what it is, who's cooking, and the one thing to do next. */
function NextMeal({ meal, cook }: { meal: PlannedMeal; cook: string | null }) {
  const { shift, data, updateShift } = useStore();
  const isTreasurer = false;
  const me = data.meId;
  const confirmed = !!shift.tour?.cookConfirmed;
  // The cook gets menus and receipts once confirmed, by the treasurer or by tapping "I'm cooking".
  const isCook = confirmed && cook === me;
  const claim = () => updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, cooks: s.tour.cooks.map((c, i) => (i === 0 ? me : c)), cookConfirmed: true } }));
  const kind = meal.kind;
  const so = receiptsTotal(meal);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(meal.menu ?? "");
  const canMenu = isCook || isTreasurer;
  const liked = cook && !isCook
    ? shift.favorites.filter((f) => f.by === me).map((f) => shift.meals.find((m) => m.id === f.mealId)).filter((m): m is Meal => !!m && m.cook === cook)
    : [];
  const asked = new Set((meal.requests ?? []).filter((r) => r.by === me).map((r) => r.mealId));
  const ask = (mealId: string) =>
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal.id ? { ...m, requests: [...(m.requests ?? []), { by: me, mealId }] } : m)) } }));
  const requests = meal.requests ?? [];
  const tourId = shift.tour?.id;
  const budget = shift.charges.filter((c) => c.tourId === tourId).reduce((a, c) => a + c.amount, 0);
  const spent = shift.meals.filter((m) => m.tourId === tourId).reduce((a, m) => a + m.total, 0)
    + (shift.tour?.meals ?? []).filter((m) => m.status === "open").reduce((a, m) => a + receiptsTotal(m), 0);

  function saveMenu(e: FormEvent) {
    e.preventDefault();
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal.id ? { ...m, menu: menu.trim() || undefined } : m)) } }));
    setEditing(false);
  }

  const main = isTreasurer && meal.receipts.length
    ? { label: `Close out ${kind}`, route: "close" as const }
    : isCook
      ? { label: meal.receipts.length ? "Add another receipt" : "Add your receipt", route: "receipt" as const }
      : isTreasurer
        ? { label: "Add a receipt", route: "receipt" as const }
        : null;

  return (
    <section className="card" style={{ padding: 16 }} aria-label={`Next up: ${kind}`}>
      <div className="small" style={{ fontWeight: 600 }}>Next up: {kind}{isCook && ` · ${mealEaters(shift, shift.tour!, meal).length} eating`}</div>
      <div className="big" style={{ fontSize: 22 }}>
        {cook ? (cook === me ? (confirmed ? "You're cooking" : "You're up to cook") : `${memberName(shift, cook)} ${confirmed ? "is cooking" : "is up to cook"}`) : "Nobody's cooking yet"}
      </div>
      {editing ? (
        <form onSubmit={saveMenu} style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <label htmlFor="menu" className="sr-only">What's for {kind}?</label>
          <input id="menu" className="input" value={menu} onChange={(e) => setMenu(e.target.value)} autoComplete="off" autoFocus />
          <button className="btn" type="submit">Save</button>
        </form>
      ) : meal.menu ? (
        <div style={{ marginTop: 4 }}>
          {meal.menu}{" "}
          {canMenu && <button type="button" className="link-btn" style={{ padding: 0, minHeight: 0, fontSize: 13 }} onClick={() => setEditing(true)}>Edit</button>}
        </div>
      ) : canMenu ? (
        <button type="button" className="link-btn" style={{ padding: 0 }} onClick={() => setEditing(true)}>+ Add what's for {kind}</button>
      ) : null}
      {requests.length > 0 && (isCook || isTreasurer) && (
        <div className="small" style={{ marginTop: 6 }}>
          Requests: {requests.map((r) => `${shift.meals.find((m) => m.id === r.mealId)?.title} (${memberName(shift, r.by)})`).join(", ")}
        </div>
      )}
      {liked.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div className="small" style={{ fontWeight: 600 }}>You liked from {memberName(shift, cook!)}</div>
          <div className="chips" style={{ marginTop: 4 }}>
            {liked.slice(0, 3).map((m) => (
              <button type="button" key={m.id} className="chip" aria-pressed={asked.has(m.id)} disabled={asked.has(m.id)} onClick={() => ask(m.id)}>
                {asked.has(m.id) ? `Asked for ${m.title}` : `Ask for ${m.title}`}
              </button>
            ))}
          </div>
        </div>
      )}
      {shift.costMode === "set" && shift.settleMode !== "kitty" ? (
        <div className="small num" style={{ marginTop: 6 }}>
          Shift budget {formatMoney(budget)}, {formatMoney(spent)} spent
          {spent > budget && <span className="owes">, {formatMoney(spent - budget)} over (the kitty covers it)</span>}
        </div>
      ) : meal.receipts.length > 0 && (
        <div className="small num" style={{ marginTop: 6 }}>{plural(meal.receipts.length, "receipt")}, {formatMoney(so)} so far</div>
      )}

      {!confirmed && <div className="small" style={{ marginTop: 4 }}>Not confirmed yet.</div>}
      {!confirmed && <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={claim}>I'm cooking this shift</button>}
      {main && <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={() => go(main.route, meal.id)}>{main.label}</button>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 16px", marginTop: 6 }}>
        {main?.route !== "receipt" && (
          <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => go("receipt", meal.id)}>
            {isTreasurer ? "Add a receipt" : "Picked something up? Add a receipt"}
          </button>
        )}
        {isTreasurer && <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => go("cook", meal.id)}>Change cook or skip</button>}
      </div>
    </section>
  );
}



/**
 * Where you are in the cook rotation, so everyone knows when their turn is (James, 2026-12-13).
 * Tap to see the whole order. Read-only: only the treasurer changes it.
 */
function CookOrder() {
  const { shift, data, today } = useStore();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const me = data.meId;
  const t = shift.tour;
  const rotation = rotationView(shift);
  const cooking = t && !tourComplete(t) ? tourCooks(shift, t).filter((id) => !(t.rotated ?? []).includes(id)) : [];
  const waiting = rotation.filter((id) => !cooking.includes(id));
  const place = waiting.indexOf(me) + 1;
  const counts = cookCounts(shift, Number(today.slice(0, 4)));
  if (!rotation.length) return null;
  // A rough date for your turn: one cook per shift, shifts as far apart as the last two were
  // (a 48 every sixth day if there's no history yet). Skips, trades and reorders can move it.
  const starts = [...(shift.pastTours ?? []).map((x) => x.start), ...(t ? [t.start] : [])].sort();
  const gap = starts.length > 1 ? Math.max(1, Math.round((Date.parse(starts[starts.length - 1]) - Date.parse(starts[starts.length - 2])) / 86400000)) : 6;
  const base = t ? t.start : today;
  const when = place > 0 ? `about ${formatDate(addDays(base, gap * (t && !tourComplete(t) ? place : place - 1)), today)}` : "";
  const line = cooking.includes(me) ? "You're cooking this shift"
    : place === 1 ? `You're up next to cook · ${when}`
    : place > 1 ? `Your turn to cook: ${place} shifts from now · ${when}`
    : "Cook rotation";
  return (
    <section aria-label="Cook rotation">
      <button type="button" className="quiet-link" aria-expanded={open} onClick={() => setOpen(!open)}
        style={{ width: "100%", background: "none", border: "none", borderTop: "1px solid var(--line)", borderBottom: open ? "none" : "1px solid var(--line)", padding: 0, cursor: "pointer", textAlign: "left" }}>
        <span>{line}</span>
        <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>{open ? "Hide" : "See the order"}</span>
      </button>
      {open && (
        <div className="list">
          {rotation.map((id, i) => {
            // Tap a name to see what they cooked before (James, 2026-12-13), newest first, with hearts.
            const past = picked === id ? shift.meals.filter((m) => m.cook === id && !m.vendored).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)).slice(0, 12) : [];
            return (
              <div key={id} style={i ? { borderTop: "1px solid var(--line-soft)" } : undefined}>
                <button type="button" className="row" aria-expanded={picked === id} onClick={() => setPicked(picked === id ? null : id)}
                  style={{ width: "100%", padding: "10px 14px", justifyContent: "flex-start", border: "none", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", background: id === me ? "var(--gold-tint)" : "transparent" }}>
                  <span className="num small" style={{ width: 20, fontWeight: 700, fontSize: 13 }}>{i + 1}</span>
                  <span style={{ flex: 1, fontWeight: id === me ? 700 : 500 }}>{memberName(shift, id)}{id === me ? " (you)" : ""}</span>
                  <span className="small num" style={{ marginRight: 8 }}>{counts.get(id) ?? 0} cooked</span>
                  {cooking.includes(id) ? <span className="badge">Cooking</span> : id === waiting[0] ? <span className="badge">Up next</span> : null}
                </button>
                {picked === id && (
                  <div style={{ padding: "0 8px 8px 34px" }} aria-label={`Meals by ${memberName(shift, id)}`}>
                    {past.length ? past.map((m) => (
                      <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderTop: "1px solid var(--line-soft)", padding: "2px 0" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{m.title}</div>
                          <div className="small">{formatDate(m.date, today)}</div>
                        </div>
                        <Heart meal={m} />
                      </div>
                    )) : <div className="small" style={{ padding: "6px 0" }}>No meals cooked yet.</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
