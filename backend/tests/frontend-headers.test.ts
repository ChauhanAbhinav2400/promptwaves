import { expect, it } from "vitest";
import { buildSessionHeaders } from "../../frontend/src/features/api";

it("keeps browser request headers ByteString-safe and context allowlisted", () => {
  expect(buildSessionHeaders("synthetic", "abc123")).toEqual({
    "X-Research-Context": "synthetic",
    "X-Judge-Code": "abc123",
  });
  expect(buildSessionHeaders("authorized research 🔒", "code🔒")).toEqual({
    "X-Research-Context": "market",
    "X-Judge-Code": "",
  });
  expect(buildSessionHeaders("evidence", "café")["X-Judge-Code"]).toBe("café");
});
