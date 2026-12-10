import { z } from "zod";
import { writeFile } from "node:fs/promises";
import { feedSchema } from "../backend/src/providers/market";
await writeFile(
  "docs/authorized-feed.schema.json",
  JSON.stringify(z.toJSONSchema(feedSchema), null, 2),
);
