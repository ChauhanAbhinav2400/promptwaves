import { storageMode } from "./context";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { MongoClient, type Collection } from "mongodb";
import type { Desk } from "../../../packages/shared/index.ts";
import { newBook } from "../portfolio/risk";
type Saved = { _id: string; revision: number; desk: Desk };
const locks = new Map<string, Promise<unknown>>();
let connection: Promise<Collection<Saved>> | undefined;
function collection() {
  connection ??= new MongoClient(process.env.MONGODB_URI!, {
    serverSelectionTimeoutMS: 5000,
    ignoreUndefined: true,
  })
    .connect()
    .then((c) => c.db("signalcourt").collection<Saved>("sessions"))
    .catch((e) => {
      connection = undefined;
      throw e;
    });
  return connection;
}
export const empty = (): Desk => ({
  hearings: [],
  evidence: [],
  forecasts: [],
  book: newBook(),
  shocks: [],
  settlements: [],
});
const createSessionKey = (id: string) =>
  createHash("sha256")
    .update(id + "|" + storageMode())
    .digest("hex");
const dir = () => resolve(process.env.DATA_DIR || ".data", storageMode());
async function get(id: string): Promise<Saved> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid session");
  id = createSessionKey(id);
  if (process.env.MONGODB_URI)
    return (
      (await (await collection()).findOne({ _id: id })) ?? {
        _id: id,
        revision: 0,
        desk: empty(),
      }
    );
  try {
    return JSON.parse(await readFile(resolve(dir(), id + ".json"), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return { _id: id, revision: 0, desk: empty() };
  }
}
export async function readDesk(id: string) {
  return (await get(id)).desk;
}
export function transaction<T>(
  id: string,
  fn: (d: Desk) => Promise<T>,
): Promise<T> {
  const prior = locks.get(id) ?? Promise.resolve();
  const next = prior
    .catch(() => {})
    .then(async () => {
      const saved = await get(id),
        result = await fn(saved.desk);
      if (Buffer.byteLength(JSON.stringify(saved.desk)) > 10000000)
        throw Error("Session archive capacity reached");
      if (
        saved.desk.evidence.length > 400 ||
        saved.desk.forecasts.length > 150 ||
        saved.desk.book.trades.length + saved.desk.book.vetoes.length > 1000
      )
        throw Error("Session capacity reached");
      if (process.env.MONGODB_URI) {
        const c = await collection();
        const r = await c.replaceOne(
          { _id: saved._id, revision: saved.revision },
          { ...saved, revision: saved.revision + 1 },
          { upsert: saved.revision === 0 },
        );
        if (!r.modifiedCount && !r.upsertedCount)
          throw Error("Concurrent session write. Retry.");
      } else {
        await mkdir(dir(), { recursive: true });
        const path = resolve(dir(), saved._id + ".json"),
          temp = path + "." + randomUUID() + ".tmp";
        await writeFile(
          temp,
          JSON.stringify({ ...saved, revision: saved.revision + 1 }),
          { mode: 0o600 },
        );
        await rename(temp, path);
      }
      return result;
    });
  locks.set(id, next);
  void next
    .finally(() => {
      if (locks.get(id) === next) locks.delete(id);
    })
    .catch(() => {});
  return next;
}
