import { useState } from "react";
import { ReceiptIcon, SpinnerIcon } from "./icons";
import { More } from "./More";
import { formatDate, formatMoney } from "../lib/format";
import { receiptIsSample, scanReceipt } from "../lib/receipt";
import type { Receipt } from "../lib/types";

type Scan = { state: "none" } | { state: "reading" } | { state: "done"; receipt: Receipt } | { state: "failed"; message: string };

/**
 * Photo of a receipt in, receipt details out. The person always checks the
 * total before saving. onChange gets null when they retake.
 */
export function ReceiptScan({ today, onChange }: { today: string; onChange: (r: Receipt | null) => void }) {
  const [scan, setScan] = useState<Scan>({ state: "none" });

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setScan({ state: "reading" });
    const res = await scanReceipt(file, today);
    if (!res.ok) {
      setScan({ state: "failed", message: res.message });
      return;
    }
    setScan({ state: "done", receipt: res.receipt });
    onChange(res.receipt);
  }

  if (scan.state === "reading") {
    return (
      <div className="scan-busy" role="status">
        <SpinnerIcon />
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Reading your receipt…</div>
          <div className="small" style={{ fontSize: 13, color: "#cfcac0", marginTop: 2 }}>Finding the store, items and total</div>
        </div>
      </div>
    );
  }

  if (scan.state === "done") {
    const r = scan.receipt;
    return (
      <div className="receipt">
        <div className="receipt-head">
          <span>Read from your receipt. Check it before you save.</span>
          <button type="button" className="link-btn" style={{ color: "var(--green-ink)", fontSize: 13, flexShrink: 0 }}
            onClick={() => { setScan({ state: "none" }); onChange(null); }}>
            Retake
          </button>
        </div>
        <div className="row" style={{ borderBottom: "1px solid var(--line-soft)" }}>
          <div>
            <div style={{ fontWeight: 700 }}>{r.store || "Store not found"}</div>
            {r.date && <div className="small">{formatDate(r.date, today)}</div>}
          </div>
          <div className="num" style={{ fontWeight: 700 }}>{formatMoney(r.total)}</div>
        </div>
        {r.items.length > 0 && (
          <div style={{ padding: "0 10px" }}>
            <More label="See items">
              {r.items.map((it, i) => (
                <div className="item" key={i} style={{ padding: "6px 4px" }}><span>{it.name}</span><span className="num muted">{formatMoney(it.amount)}</span></div>
              ))}
            </More>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <label className="scan">
        <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} />
        <ReceiptIcon />
        <span>
          <span style={{ display: "block", fontSize: 16, fontWeight: 700 }}>Scan the receipt <span style={{ fontWeight: 400, fontSize: 14 }}>(optional)</span></span>
          <span className="small" style={{ display: "block", fontSize: 13, marginTop: 2 }}>
            We'll fill in the total for you.
            {receiptIsSample && " In this preview, any photo shows a sample receipt."}
          </span>
        </span>
      </label>
      {scan.state === "failed" && <div className="error" role="alert">{scan.message}</div>}
    </div>
  );
}
