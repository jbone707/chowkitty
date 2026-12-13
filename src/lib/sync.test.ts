import { describe, expect, it } from "vitest";
import { SyncedShift, type Remote, type Saved, type SaveProblem } from "./sync";
import type { Shift } from "./types";

// A stand-in server: one copy, a version number, and rules for refusing.
function fakeServer(start: Partial<Shift>) {
  const db: Saved = { doc: start as Shift, version: 1 };
  let offline = false;
  let refuse: ((d: Shift) => string | null) | null = null;
  const remote: Remote = {
    async load() {
      if (offline) throw new Error("offline");
      return { ...db };
    },
    async save(doc, version) {
      if (offline) throw new Error("offline");
      if (version !== db.version) throw new Error("stale");
      const why = refuse?.(doc);
      if (why) throw new Error("refused:" + why);
      db.doc = doc;
      db.version++;
      return db.version;
    },
  };
  const classify = (e: unknown): SaveProblem => {
    const m = (e as Error).message;
    if (m === "stale") return { kind: "stale" };
    if (m === "offline") return { kind: "offline" };
    return { kind: "refused", message: m.replace("refused:", "") };
  };
  return {
    db,
    remote,
    classify,
    otherPhoneSaves(change: (s: Shift) => Shift) {
      db.doc = change(db.doc);
      db.version++;
    },
    setOffline(v: boolean) {
      offline = v;
    },
    setRefuse(f: typeof refuse) {
      refuse = f;
    },
  };
}

const addNote = (n: string) => (s: Shift) => ({ ...s, name: s.name + n });

describe("SyncedShift", () => {
  it("shows a change at once and saves it", async () => {
    const srv = fakeServer({ name: "C" });
    const books = new SyncedShift({ ...srv.db }, srv.remote, srv.classify);
    const p = books.update(addNote("1"));
    expect(books.view().name).toBe("C1");
    await p;
    expect(srv.db.doc.name).toBe("C1");
    expect(books.version).toBe(2);
  });

  it("runs the change again on the newer copy when another phone saved first", async () => {
    const srv = fakeServer({ name: "C" });
    const books = new SyncedShift({ ...srv.db }, srv.remote, srv.classify);
    srv.otherPhoneSaves(addNote("x"));
    await books.update(addNote("1"));
    expect(srv.db.doc.name).toBe("Cx1");
    expect(books.view().name).toBe("Cx1");
    expect(books.note).toBe("");
  });

  it("drops a refused change, says why, and shows the server's copy", async () => {
    const srv = fakeServer({ name: "C" });
    srv.setRefuse(() => "Only the treasurer can change that.");
    const books = new SyncedShift({ ...srv.db }, srv.remote, srv.classify);
    await books.update(addNote("1"));
    expect(books.view().name).toBe("C");
    expect(books.note).toBe("Only the treasurer can change that.");
  });

  it("keeps changes while offline and sends them when back", async () => {
    const srv = fakeServer({ name: "C" });
    const books = new SyncedShift({ ...srv.db }, srv.remote, srv.classify);
    srv.setOffline(true);
    await books.update(addNote("1"));
    await books.update(addNote("2"));
    expect(books.waiting).toBe(true);
    expect(books.view().name).toBe("C12");
    expect(srv.db.doc.name).toBe("C");
    srv.setOffline(false);
    await books.refresh();
    expect(srv.db.doc.name).toBe("C12");
    expect(books.waiting).toBe(false);
  });

  it("takes a newer copy from another phone and keeps unsent changes on top", async () => {
    const srv = fakeServer({ name: "C" });
    const books = new SyncedShift({ ...srv.db }, srv.remote, srv.classify);
    srv.setOffline(true);
    await books.update(addNote("1"));
    books.receive({ doc: { name: "B" } as Shift, version: 5 });
    expect(books.view().name).toBe("B1");
    books.receive({ doc: { name: "old" } as Shift, version: 4 });
    expect(books.view().name).toBe("B1");
  });
});
