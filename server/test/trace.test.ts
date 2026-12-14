import { expect, it } from "vitest";
import { toCsv } from "../src/trace.ts";

it("writes CSV and rejects anything else", () => {
  expect(toCsv([["gyro", 1, 0.5, 0, -1]])).toBe("sensor,phoneTimeNs,x,y,z\ngyro,1,0.5,0,-1\n");
  expect(() => toCsv([["gyro", "=cmd", 0, 0, 0]])).toThrow();
  expect(() => toCsv("nope")).toThrow();
});
