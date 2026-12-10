import { it, expect } from "vitest";
import { BSON } from "mongodb";
import { empty } from "../src/services/store";
import { prepare, execute } from "../src/services/desk";
import { chain } from "../src/forecasting/ledger";
it("retains commitment hashes across the MongoDB wire contract", async () => {
  const d = empty(),
    s = await prepare(d, "INFY");
  await execute(d, s, () => {});
  expect(chain(d.forecasts)).toBe(true);
  const restored = BSON.deserialize(
    BSON.serialize(d, { ignoreUndefined: true }),
  );
  expect(chain(restored.forecasts)).toBe(true);
});
