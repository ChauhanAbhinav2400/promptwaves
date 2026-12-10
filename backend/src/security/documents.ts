import { fork } from "node:child_process";
import { lookup } from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";
export const maxBytes = 2 * 1024 * 1024;
export function permittedUrl(input: string, refs: string[]) {
  const u = new URL(input);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hash ||
    !refs.includes(u.href) ||
    isIP(u.hostname) ||
    !u.hostname.includes(".")
  )
    throw Error("URL must match a registered HTTPS source document");
  return u;
}
export async function fetchDocument(
  input: string,
  refs: string[],
): Promise<{ data: Buffer; pdf: boolean }> {
  const url = permittedUrl(input, refs);
  // Pin the connection to the vetted public IPv4 address. Do not follow redirects.
  const ips = await Promise.race([
    lookup(url.hostname, { family: 4, all: true }),
    new Promise<never>((_, reject) => {
      const t = setTimeout(() => reject(Error("DNS lookup timed out")), 3000);
      t.unref();
    }),
  ]);
  const restricted =
    /^(0|10|127|22[4-9]|23\d|24\d|25[0-5])\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^192\.(168|0|2)\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^198\.(18|19|51)\.|^203\.0\.113\./;
  if (!ips.length || ips.some((ip) => restricted.test(ip.address)))
    throw Error("Source address excluded");
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, ips[0].address, 4),
        signal: AbortSignal.timeout(6500),
        headers:
          /^(www\.|data\.)sec\.gov$/.test(url.hostname) &&
          process.env.SEC_USER_AGENT
            ? { "User-Agent": process.env.SEC_USER_AGENT }
            : undefined,
      },
      (res) => {
        const type = String(res.headers["content-type"] || "").split(";")[0],
          pdf = type === "application/pdf";
        if (
          res.statusCode !== 200 ||
          (!pdf &&
            ![
              "text/plain",
              "text/html",
              "application/xml",
              "text/xml",
              "application/rss+xml",
              ...(url.hostname === "data.sec.gov" ? ["application/json"] : []),
            ].includes(type))
        ) {
          res.destroy();
          reject(
            Error(
              "Unsupported source response (HTTP " +
                res.statusCode +
                "; " +
                type +
                ")",
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on("data", (b: Buffer) => {
          bytes += b.length;
          if (bytes > maxBytes) {
            req.destroy(Error("Document exceeds 2 MiB"));
            return;
          }
          chunks.push(b);
        });
        res.on("end", () => resolve({ data: Buffer.concat(chunks), pdf }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
  });
}
let pdfJobs = 0;
export async function parsePdf(buffer: Buffer): Promise<string> {
  if (buffer.length > maxBytes || buffer.subarray(0, 5).toString() !== "%PDF-")
    throw Error("Invalid PDF signature or size");
  if (pdfJobs >= 2) throw Error("PDF review capacity in use");
  pdfJobs++;
  try {
    return await new Promise<string>((resolve, reject) => {
      // A fixed module runs outside the API process. Only document bytes cross its input boundary.
      const w = fork(new URL("./pdf-worker.mjs", import.meta.url), [], {
        execArgv: ["--max-old-space-size=144"],
        env: { SystemRoot: process.env.SystemRoot },
        stdio: ["pipe", "ignore", "ignore", "ipc"],
      });
      let reply: { text?: string; error?: string } | undefined;
      const timer = setTimeout(() => {
        w.kill("SIGKILL");
        reject(Error("PDF extraction timed out"));
      }, 8000);
      w.once("message", (r) => {
        reply = r as typeof reply;
      });
      w.once("error", () => {
        clearTimeout(timer);
        reject(Error("PDF extraction failed"));
      });
      w.once("exit", (code) => {
        clearTimeout(timer);
        if (code === 0 && reply?.text) resolve(reply.text);
        else
          reject(
            Error(
              reply?.error || "PDF worker stopped without extractable text",
            ),
          );
      });
      w.stdin!.on("error", () => {});
      w.stdin!.end(buffer);
    });
  } finally {
    pdfJobs--;
  }
}
