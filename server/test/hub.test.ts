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
