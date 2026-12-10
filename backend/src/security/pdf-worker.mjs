import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
try {
  const chunks = [];
  for await (const b of process.stdin) chunks.push(b);
  const doc = await getDocument({
    data: new Uint8Array(Buffer.concat(chunks)),
    standardFontDataUrl:
      join(
        dirname(require.resolve("pdfjs-dist/package.json")),
        "standard_fonts",
      ).replaceAll("\\", "/") + "/",
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    stopAtErrors: true,
  }).promise;
  if (doc.numPages > 16) throw Error("PDF exceeds 16 pages");
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n),
      content = await page.getTextContent();
    pages.push(content.items.map((t) => t.str || "").join(" "));
    if (pages.join("\n").length > 24000)
      throw Error("PDF text exceeds 24,000 characters");
  }
  await doc.destroy();
  process.send({ text: pages.join("\n") });
} catch {
  process.send({ error: "PDF failed extraction or exceeded document limits" });
} finally {
  process.disconnect();
}
