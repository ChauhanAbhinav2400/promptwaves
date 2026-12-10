import { AsyncLocalStorage } from "node:async_hooks";
export type Context = "market" | "synthetic" | "evidence";
export const contexts = new AsyncLocalStorage<Context>();
export const marketMode = () =>
  contexts.getStore() === "synthetic"
    ? "synthetic"
    : process.env.MARKET_DATA_PROVIDER || "synthetic";
export const storageMode = () =>
  contexts.getStore() === "evidence" ? "evidence" : marketMode();
