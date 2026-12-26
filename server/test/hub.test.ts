import { describe, expect, it } from "vitest";
import { Hub, type Conn } from "../src/clients.ts";
import { Referee } from "../src/referee.ts";

const setup = () => {
  const hub = new Hub(new Referee({ now: () => 0, random: () => 0 }), () => {});
  const conn = (name: string) => {
    const sent: any[] = [];
    const c: Conn = { from: name, send: (m) => sent.push(m), close: () => void (c as any).closed++ };
    (c as any).closed = 0;
    return { c, sent };
  };
  return { hub, conn };
};

describe("seats", () => {
  it("a returning phone gets its old seat even if the other phone left first", () => {
    const { hub, conn } = setup();
    const a = conn("a"), b = conn("b");
    hub.onMessage(a.c, { type: "hello", role: "phone" }, 0);
    hub.onMessage(b.c, { type: "hello", role: "phone" }, 0);
    hub.onClose(b.c);
    hub.onClose(a.c); // both gone, B first
    const b2 = conn("b2"), a2 = conn("a2");
    hub.onMessage(b2.c, { type: "hello", role: "phone", player: 2 }, 0);
    hub.onMessage(a2.c, { type: "hello", role: "phone", player: 1 }, 0);
    expect(b2.sent[0]).toEqual({ type: "assigned", player: 2 });
    expect(a2.sent[0]).toEqual({ type: "assigned", player: 1 });
  });

  it("replaces a stale socket that has not timed out yet, and its late close changes nothing", () => {
    const { hub, conn } = setup();
    const old = conn("old"), fresh = conn("fresh");
    hub.onMessage(old.c, { type: "hello", role: "phone" }, 0);
    hub.onMessage(fresh.c, { type: "hello", role: "phone", player: 1 }, 0);
    expect((old.c as any).closed).toBe(1);
    expect(fresh.sent[0]).toEqual({ type: "assigned", player: 1 });
    hub.onClose(old.c);
    const third = conn("third");
    hub.onMessage(third.c, { type: "hello", role: "phone" }, 0);
    expect(third.sent[0]).toEqual({ type: "assigned", player: 2 }); // seat 1 is still taken by fresh
  });
});

describe("two app runs claiming one seat", () => {
  it("gives the newcomer another seat instead of kicking the holder", () => {
    const { hub, conn } = setup();
    const holder = conn("holder"), other = conn("other");
    hub.onMessage(holder.c, { type: "hello", role: "phone", client: "x" }, 0);
    hub.onMessage(other.c, { type: "hello", role: "phone", client: "y", player: 1 }, 0);
    expect((holder.c as any).closed).toBe(0);
    expect(other.sent[0]).toEqual({ type: "assigned", player: 2 });
  });
});

describe("three seats", () => {
  it("seats three phones and turns a fourth away", () => {
    const { hub, conn } = setup();
    const phones = [conn("a"), conn("b"), conn("c"), conn("d")];
    for (const p of phones) hub.onMessage(p.c, { type: "hello", role: "phone" }, 0);
    expect(phones.slice(0, 3).map((p) => p.sent[0])).toEqual([1, 2, 3].map((player) => ({ type: "assigned", player })));
    expect(phones[3].sent[0]).toEqual({ type: "full" });
  });
});

describe("replay", () => {
  it("passes a phone's motion to lobbies, and rejects junk or another round's data", () => {
    const { hub, conn } = setup();
    const lobby = conn("lobby"), a = conn("a");
    hub.onMessage(lobby.c, { type: "hello", role: "lobby" }, 0);
    hub.onMessage(a.c, { type: "hello", role: "phone" }, 0);
    const events = [{ kind: "button" as const, t: 2300, deg: 12 }];
    hub.onMessage(a.c, { type: "replay", round: 0, samples: [[0, 0, -90], [10, 1, -80]], events }, 0);
    const got = lobby.sent.filter((m) => m.type === "replay");
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ player: 1, round: 0, events });
    hub.onMessage(a.c, { type: "replay", round: 5, samples: [[0, 0, -90]], events }, 0); // wrong round
    hub.onMessage(a.c, { type: "replay", round: 0, samples: [[0, 0]] as any, events }, 0); // bad row
    hub.onMessage(a.c, { type: "replay", round: 0, samples: [[0, 0, NaN]], events }, 0);
    expect(lobby.sent.filter((m) => m.type === "replay")).toHaveLength(1);
  });
});
