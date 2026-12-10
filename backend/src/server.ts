import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { createApp } from "./routes/api";
if (process.argv.includes("--production")) process.env.NODE_ENV = "production";
const app = createApp(),
  port = Number(process.env.PORT || 5173);
if (process.argv.includes("--production")) {
  app.use(express.static(resolve("dist")));
  app.get("/{*path}", (_q, r) => r.sendFile(resolve("dist/index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: resolve("frontend/vite.config.ts"),
    server: {
      middlewareMode: true,
      fs: {
        strict: true,
        allow: [
          resolve("frontend"),
          resolve("packages/shared/index.ts"),
          resolve("node_modules"),
        ],
      },
    },
  });
  app.use(vite.middlewares);
}
app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("SignalCourt listening on port " + port),
);
