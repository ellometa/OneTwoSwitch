import { mkdirSync, writeFileSync } from "node:fs";

/** Validates rows from the network and turns them into CSV. */
export function toCsv(rows: unknown): string {
  if (!Array.isArray(rows)) throw new Error("trace rows missing");
  const lines = rows.map((row) => {
    const [sensor, ...nums] = row as unknown[];
    if ((sensor !== "gyro" && sensor !== "linear") || nums.length !== 4 || !nums.every(Number.isFinite)) {
      throw new Error("bad trace row");
    }
    return [sensor, ...nums].join(",");
  });
  return ["sensor,phoneTimeNs,x,y,z", ...lines].join("\n") + "\n";
}

export function saveTrace(device: string, rows: unknown): string {
  const dir = new URL("../../docs/traces/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  const name = `${device.replace(/[^A-Za-z0-9-]+/g, "_")}-${Date.now()}.csv`; // wall clock: file name only
  writeFileSync(new URL(name, dir), toCsv(rows));
  return `docs/traces/${name}`;
}
