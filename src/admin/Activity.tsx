import { useEffect, useState } from "react";
import { call, formatWhen, say } from "./api";

// Activity: every change an admin made, newest first, with the reference shown at the time.

interface Row { at: string; admin: string; action: string; target: string | null; ref: string | null }

export function Activity() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    call<{ activity: Row[] }>("activity").then((o) => setRows(o.activity), (e) => setErr(say(e)));
  }, []);
  return (
    <div className="stack-lg">
      <div>
        <h1>Activity</h1>
        <p className="lede">Every change an admin made: password resets and department changes. The last 100.</p>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {!rows ? (
        !err && <p role="status" className="lede">Loading...</p>
      ) : rows.length === 0 ? (
        <p className="small">No admin changes yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Admin</th><th>What</th><th>Ref</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="nowrap">{formatWhen(r.at)}</td>
                  <td>{r.admin}</td>
                  <td className="break">{r.action}{r.target ? `: ${r.target}` : ""}</td>
                  <td className="small">{r.ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
