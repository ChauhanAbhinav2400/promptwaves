import { afterAll, beforeAll, it, expect } from "vitest";
import request from "supertest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/routes/api";
const app = createApp(),
  agent = request.agent(app);
let temp = "";
beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), "signalcourt-"));
  process.env.DATA_DIR = temp;
});
afterAll(async () => {
  await rm(temp, { recursive: true, force: true });
});
it("exercises session isolation, SSE, quarantine, admission, ledger and allocation through HTTP", async () => {
  await agent.get("/api/health").expect(200);
  const session = await agent.get("/api/session").expect(200);
  expect(session.body.authenticated).toBe(true);
  const before = await agent.get("/api/desk/RELIANCE").expect(200);
  expect(before.body.mode).toBe("Synthetic");
  const start = await agent
    .post("/api/research")
    .send({ symbol: "RELIANCE" })
    .expect(202);
  const stream = await agent
    .get("/api/runs/" + start.body.id + "/events")
    .expect(200);
  expect(stream.text).toContain("completed");
  const initial = (await agent.get("/api/desk/RELIANCE")).body;
  expect(initial.desk.forecasts).toHaveLength(1);
  const first = initial.desk.forecasts[0];
  await agent
    .post("/api/portfolio/allocate")
    .send({ symbol: "RELIANCE", target: "auto" })
    .expect(200);
  const pre = (await agent.get("/api/desk/RELIANCE")).body;
  const attack = await agent
    .post("/api/shocks")
    .send({
      symbol: "RELIANCE",
      text: "Unseen market rumor with no independent source",
    })
    .expect(200);
  expect(attack.body.item.status).toBe("QUARANTINED");
  expect(attack.body.results[0].before).toBe(attack.body.results[0].after);
  const after = (await agent.get("/api/desk/RELIANCE")).body;
  expect(after.desk.forecasts[0]).toEqual(first);
  expect(after.desk.book).toEqual(pre.desk.book);
  expect(after.integrity.valid).toBe(after.integrity.claims);
  const submission = await agent
    .post("/api/documents/RELIANCE")
    .set("Content-Type", "application/pdf")
    .send(
      await (
        await import("node:fs/promises")
      ).readFile("fixtures/training-filing.pdf"),
    )
    .expect(200);
  expect(submission.body.item.status).toBe("VERIFIED");
  expect(submission.body.item.intake.kind).toBe("PDF");
  const invalid = await agent
    .post("/api/documents/RELIANCE")
    .set("Content-Type", "application/pdf")
    .send(Buffer.from("empty"))
    .expect(200);
  expect(invalid.body.item.status).toBe("REJECTED");
  await agent
    .post("/api/shocks")
    .send({ symbol: "RELIANCE", text: before.body.training[0] })
    .expect(200);
  expect((await agent.get("/api/forecasts")).body).toHaveLength(2);
  const veto = await agent
    .post("/api/portfolio/allocate")
    .send({ symbol: "RELIANCE", target: 0.5 })
    .expect(200);
  expect(veto.body.message).toContain("limit");
  await agent
    .post("/api/portfolio/stress")
    .send({ scope: "market", target: "", shock: -0.2 })
    .expect(200);
  const other = request.agent(app);
  expect((await other.get("/api/forecasts")).body).toEqual([]);
  await other.get("/api/runs/" + start.body.id).expect(404);
  await agent
    .post("/api/shocks")
    .send({ symbol: "RELIANCE", text: "a", verified: true })
    .expect(422);
  await agent
    .post("/api/research")
    .set("Origin", "https://unrelated.example")
    .send({ symbol: "TCS" })
    .expect(403);
});

it("refuses financial mutations in the evidence-only context", async () => {
  await agent
    .post("/api/research")
    .set("X-Research-Context", "evidence")
    .send({ symbol: "INFY" })
    .expect(409);
  await agent
    .post("/api/portfolio/allocate")
    .set("X-Research-Context", "evidence")
    .send({ symbol: "INFY", target: "auto" })
    .expect(409);
  const forecasts = await agent
    .get("/api/forecasts")
    .set("X-Research-Context", "evidence")
    .expect(200);
  expect(forecasts.body).toEqual([]);
});
