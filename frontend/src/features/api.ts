import type { DeskView } from "../../../backend/src/services/desk";
export type View = DeskView;
let sessionReady: Promise<void> | undefined;
export function buildSessionHeaders(context: string | null, judgeCode: string | null) {
  const normalizedContext = ["market", "synthetic", "evidence"].includes(context || "")
    ? context!
    : "market";
  const code = judgeCode || "";
  const isByteString = Array.from(code).every((character) => {
    const point = character.codePointAt(0)!;
    return point <= 0xff && point !== 0x0a && point !== 0x0d;
  });
  return {
    "X-Research-Context": normalizedContext,
    // Invalid Unicode credentials fail closed as an empty key instead of throwing in fetch.
    "X-Judge-Code": isByteString ? code : "",
  };
}
export const sessionHeaders = () =>
  buildSessionHeaders(
    sessionStorage.getItem("research-context"),
    sessionStorage.getItem("judge-code"),
  );
export async function api<T>(
  path: string,
  body?: unknown,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = sessionHeaders();
  if (body !== undefined) headers["Content-Type"] = "application/json";
  // Establish the HttpOnly session once before concurrent company/source requests.
  sessionReady ??= fetch("/api/session", { headers })
    .then(async (r) => {
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        throw Error(data.error || "Session initialization failed");
      }
    })
    .catch((error) => {
      sessionReady = undefined;
      throw error;
    });
  await sessionReady;
  const res = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw Error(data.error || "Request failed (" + res.status + ")");
  }
  return res.json();
}
export const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
export const pct = (n: number) => (n * 100).toFixed(1) + "%";
export const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);
