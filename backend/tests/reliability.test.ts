import { it, expect } from "vitest";
import { reliability, predictions } from "../src/quant/reliability";
import { demo } from "../src/providers/market";
it("uses only past observations for historical features", () => {
  const rows = structuredClone(demo("INFY").rows),
    p = predictions(rows, 100, 3, 5);
  rows.slice(101).forEach((r) => (r.close *= 100));
  expect(predictions(rows, 100, 3, 5)).toEqual(p);
});
it("reports held-out sample size and shrinks weak estimates", () => {
  const r = reliability(demo("INFY").rows);
  expect(r.windows).toBe(26);
  expect(r.heldOut).toBe(16);
  expect(r.advantage).toBe(false);
  expect(Math.abs(r.probability - 0.5)).toBeLessThan(0.05);
  expect(r.metrics.find((m) => m.method === "neutral")?.brier).toBe(0.25);
});
