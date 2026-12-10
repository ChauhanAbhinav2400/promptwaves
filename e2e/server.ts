import express from "express";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import type { Server } from "node:http";
import { createApp } from "../backend/src/routes/api";
export default async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "sc-browser-"));
  Object.assign(process.env, {
    NODE_ENV: "production",
    DATA_DIR: dir,
    MARKET_DATA_PROVIDER: "synthetic",
    GROQ_API_KEY: "", GEMINI_API_KEY:"",OPENROUTER_API_KEY:"",TAVILY_API_KEY:"",
    MONGODB_URI: "",
    JUDGE_ACCESS_CODE: "",
  });
  const app = createApp();
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_q, r) => r.sendFile(resolve("dist/index.html")));
  const server: Server = await new Promise((ok, fail) => {
    const s = app.listen(0, "127.0.0.1", () => ok(s));
    s.once("error", fail);
  });
  const addr = server.address();
  if (!addr || typeof addr === "string")
    throw Error("Browser test server unavailable");
  process.env.SIGNALCOURT_TEST_URL = "http://127.0.0.1:" + addr.port;
  return async () => {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
    await rm(dir, { recursive: true, force: true });
  };
}
