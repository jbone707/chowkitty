import { useState, type FormEvent } from "react";
import { formatDate, formatLongDate, formatMoney, mealKindLabel, plural } from "../lib/format";
import { guestDues, netBalances } from "../lib/ledger";
import { newId } from "../lib/ids";
import { currentDay, dayDate, nextMeal, peopleHere, receiptsTotal, resolveCooks, startTour } from "../lib/tour";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { PlannedMeal } from "../lib/types";

// This Shift: the shift's meals in order. The next one sits on top with its one next step.
export function Home() {
  const { shift, data, today, isTreasurer, updateShift } = useStore();
  usePageTitle("This Shift");
  const tour = shift.tour;
  const me = data.meId;
  const mine = netBalances(shift).get(me) ?? 0;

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
  const rollDue = next && tour.days[next.day].here === null;
  const myDues = guestDues(shift).filter((d) => d.to === me);
  const allDone = !next;

  return (
    <div className="stack-lg" style={{ gap: 20 }}>
      <div>
        <div className="eyebrow">{shift.station} · {shift.name}</div>
        <h1>{allDone ? "Shift Done" : `Day ${day + 1} of ${tour.days.length}`}</h1>
        <div className="small">{formatLongDate(dayDate(tour, day))}</div>
      </div>

      {(mine !== 0 || myDues.length > 0) && (
        <a className="quiet-link" href={href("settle")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
          <span>
            {mine < 0 ? `You owe ${formatMoney(mine)}` : mine > 0 ? `You're owed ${formatMoney(mine)}` : ""}
            {mine !== 0 && myDues.length > 0 ? " · " : ""}
            {myDues.length > 0 && `${plural(myDues.length, "cover")} owe you today`}
          </span>
          <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>Settle up</span>
        </a>
      )}

      {rollDue && next ? (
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
            {shift.settleMode === "tab" && shift.tabEvery === "shift" ? " Time to settle the tab." : ""}
          </div>
          <a className="btn" href={href("settle")} style={{ width: "100%", marginTop: 12 }}>Settle up</a>
          {isTreasurer && (
            <button className="btn primary" style={{ width: "100%", marginTop: 8 }}
              onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>
              Start the next shift
            </button>
          )}
        </section>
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
    </div>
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
  return (
    <div className="row" style={{ padding: "10px 14px", alignItems: "flex-start", opacity: meal.status === "skipped" ? 0.55 : 1, background: isNext ? "var(--green-tint)" : undefined }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontWeight: 700 }}>
          {mealKindLabel(meal.kind)}
          <span style={{ fontWeight: 500 }}> · {cookLabel(meal, cook, data.meId, cook ? memberName(shift, cook) : "")}</span>
        </div>
        {meal.menu && <div className="small" style={{ marginTop: 2 }}>{meal.menu}</div>}
      </div>
      <div className="small num" style={{ fontWeight: 600, textAlign: "right", flexShrink: 0 }}>
        {done ? <span style={{ color: "var(--green-ink)" }}>{right} logged</span> : right}
      </div>
    </div>
  );
}

/** The next meal: what it is, who's cooking, and the one thing to do next. */
function NextMeal({ meal, cook }: { meal: PlannedMeal; cook: string | null }) {
  const { shift, data, isTreasurer, updateShift } = useStore();
  const me = data.meId;
  const isCook = cook === me;
  const kind = meal.kind;
  const so = receiptsTotal(meal);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(meal.menu ?? "");
  const canMenu = isCook || isTreasurer;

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
      <div className="small" style={{ fontWeight: 600 }}>Next up: {kind}</div>
      <div className="big" style={{ fontSize: 22 }}>
        {cook ? (isCook ? "You're cooking" : `${memberName(shift, cook)} is cooking`) : "Nobody's cooking yet"}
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
      {meal.receipts.length > 0 && (
        <div className="small num" style={{ marginTop: 6 }}>{plural(meal.receipts.length, "receipt")}, {formatMoney(so)} so far</div>
      )}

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
