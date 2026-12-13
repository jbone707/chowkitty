import { formatMoney, formatMoneyRounded, plural, yearOf } from "../lib/format";
import { href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import { yearWrapUp, type Ranked } from "../lib/wrapup";
import type { Shift } from "../lib/types";

function Board({ title, rows, shift, fmt }: { title: string; rows: Ranked[]; shift: Shift; fmt: (v: number) => string }) {
  const id = title.replace(/\W+/g, "-").toLowerCase();
  return (
    <section aria-labelledby={id}>
      <div className="section-head"><h2 id={id} className="eyebrow" style={{ margin: 0 }}>{title}</h2></div>
      <div className="list">
        {rows.length === 0 && <div className="row small">Nothing logged yet this year.</div>}
        {rows.map((r, i) => (
          <div className="row" key={r.memberId} style={{ justifyContent: "flex-start" }}>
            <div className="big num owes" style={{ width: 22 }}>{i + 1}</div>
            <div style={{ flex: 1, fontWeight: 600 }}>{memberName(shift, r.memberId)}</div>
            <div className="num small" style={{ fontSize: 14 }}>{fmt(r.value)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function WrapUp() {
  const { shift, today } = useStore();
  const year = yearOf(today);
  usePageTitle(`${year} Wrap-Up`);
  const w = yearWrapUp(shift, year);

  return (
    <div className="stack">
      <a href={href("home")} className="link-btn muted" style={{ alignSelf: "flex-start", padding: 0, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
        ← Back
      </a>
      <section className="card red">
        <div className="eyebrow">{shift.station} · {shift.name}</div>
        <h1 style={{ fontSize: 32, marginTop: 6, lineHeight: 1.05 }}>{year} in Chow</h1>
        <div className="grid3" style={{ marginTop: 16 }}>
          <div><div className="big num" style={{ fontSize: 22 }}>{w.meals}</div><div className="small">meals</div></div>
          <div><div className="big num" style={{ fontSize: 22 }}>{formatMoneyRounded(w.spent)}</div><div className="small">spent</div></div>
          <div><div className="big num" style={{ fontSize: 22 }}>{formatMoney(w.perPlate)}</div><div className="small">a plate</div></div>
        </div>
      </section>
      <Board title="Top cook" rows={w.topCooks.slice(0, 1)} shift={shift} fmt={(v) => plural(v, "meal")} />
      <Board title="Top shopper" rows={w.topSpenders.slice(0, 1)} shift={shift} fmt={formatMoneyRounded} />
      {(w.mostCooked || w.biggestReceipt || w.vendored > 0) && (
        <div className="card" style={{ fontSize: 14, lineHeight: 1.45 }}>
          {w.mostCooked && <>Most cooked meal: <strong>{w.mostCooked.title}</strong> ({plural(w.mostCooked.times, "time")}). </>}
          {w.biggestReceipt && <>Biggest single receipt: <strong>{formatMoney(w.biggestReceipt.total)}</strong> for {w.biggestReceipt.title}. </>}
          {w.vendored > 0 && <>Vendored <strong>{plural(w.vendored, "time")}</strong>.</>}
        </div>
      )}
    </div>
  );
}
