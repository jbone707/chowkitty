import type { Receipt } from "./types";

// The browser shrinks the photo, sends it to our own server route, and gets
// back the store, date, line items and total. The API key never reaches the phone.

export const SAMPLE_RECEIPT: Receipt = {
  store: "WinCo Foods #112",
  date: null,
  items: [
    { name: "Beef tri-tip, 2 pk", amount: 5418 },
    { name: "Pinto beans x4", amount: 796 },
    { name: "Flour tortillas 20 ct", amount: 649 },
    { name: "Onions and peppers", amount: 932 },
    { name: "Shredded cheese 2 lb", amount: 1299 },
    { name: "Sour cream", amount: 429 },
    { name: "Rice, 10 lb", amount: 1199 },
  ],
  total: 10722,
};

const usingSample = import.meta.env.VITE_SAMPLE_RECEIPT === "1";

/** True in the static preview, where there is no server to read receipts. */
export const receiptIsSample = usingSample;

async function shrink(file: File, maxSide = 1600): Promise<{ data: string; mediaType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return { data: url.slice(url.indexOf(",") + 1), mediaType: "image/jpeg" };
}

export type ScanResult = { ok: true; receipt: Receipt } | { ok: false; message: string };

export async function scanReceipt(file: File, today: string): Promise<ScanResult> {
  if (usingSample) {
    await new Promise((r) => setTimeout(r, 1400));
    return { ok: true, receipt: { ...SAMPLE_RECEIPT, date: today } };
  }
  try {
    const image = await shrink(file);
    const res = await fetch("/api/scan-receipt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(image),
    });
    const body = (await res.json().catch(() => null)) as { receipt?: Receipt; message?: string } | null;
    if (res.ok && body?.receipt) return { ok: true, receipt: body.receipt };
    return { ok: false, message: body?.message ?? "We couldn't read that receipt. Type the total in below." };
  } catch {
    return { ok: false, message: "We couldn't reach the receipt reader. Check your signal, or type the total in below." };
  }
}
