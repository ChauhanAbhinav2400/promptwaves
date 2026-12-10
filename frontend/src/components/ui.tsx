import { api } from "../features/api";
import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, BookOpen, Check, FileText, X } from "lucide-react";
import type { Evidence, SymbolId } from "../../../packages/shared/index.ts";
import type { View } from "../features/api";
export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"tag " + tone}>{children}</span>;
}
export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="section-head">
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
export function Spark({ points }: { points: number[] }) {
  const lo = Math.min(...points),
    hi = Math.max(...points),
    path = points
      .map(
        (v, i) =>
          ((i * 58) / (points.length - 1)).toFixed(1) +
          "," +
          (20 - ((v - lo) / (hi - lo || 1)) * 17).toFixed(1),
      )
      .join(" ");
  return (
    <svg width="61" height="24" aria-hidden="true">
      <polyline
        points={path}
        fill="none"
        stroke={points.at(-1)! >= points[0] ? "#a5ce92" : "#d8908c"}
        strokeWidth="1.5"
      />
    </svg>
  );
}
export function Drawer({
  e,
  close,
}: {
  e: Evidence | undefined;
  close: () => void;
}) {
  return (
    <Dialog.Root
      open={!!e}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="drawer" aria-describedby="drawer-info">
          <header className="row">
            <Tag>Evidence DNA</Tag>
            <Dialog.Close className="icon-btn" aria-label="Close evidence">
              <X />
            </Dialog.Close>
          </header>
          <Dialog.Title>{e?.title}</Dialog.Title>
          <Dialog.Description id="drawer-info">
            {e?.documentId} · {e?.symbol}
          </Dialog.Description>
          {e && (
            <>
              <Tag tone={e.eligible ? "green" : "amber"}>{e.status}</Tag>
              <h3>Supporting passage</h3>
              <blockquote>{e.passage}</blockquote>
              {e.raw !== e.passage && (
                <details>
                  <summary>Original submission</summary>
                  <pre>{e.raw}</pre>
                </details>
              )}
              {e.intake && (
                <>
                  <h3>Original intake</h3>
                  <code>
                    {e.intake.kind} {e.intake.ref ?? e.intake.sha256}{" "}
                    {e.intake.bytes ? e.intake.bytes + " bytes" : ""}
                  </code>
                </>
              )}
              <h3>Source record</h3>
              <dl>
                <dt>Provider</dt>
                <dd>{e.provider}</dd>
                <dt>Published / supplied</dt>
                <dd>{e.published}</dd>
                <dt>Retrieved</dt>
                <dd>{e.retrieved}</dd>
                <dt>Locator</dt>
                <dd>
                  {e.locator ? e.locator + " · " : ""}
                  {e.page ? "Page " + e.page + " · " : ""}characters {e.offset}–
                  {e.offset + e.passage.length}
                </dd>
                <dt>Reference</dt>
                <dd>
                  {/^https:\/\//.test(e.ref) ? (
                    <a href={e.ref} target="_blank" rel="noreferrer">
                      {e.ref} ↗
                    </a>
                  ) : (
                    e.ref
                  )}
                </dd>
              </dl>
              {e.formula && (
                <>
                  <h3>Reproduction</h3>
                  <code>{e.formula}</code>
                  <p>{e.inputs?.join(" · ")}</p>
                </>
              )}
              <h3>Verification</h3>
              {e.reasons.map((r) => (
                <p key={r}>{r}</p>
              ))}
              {e.attempts.map((r) => (
                <small key={r}>{r} </small>
              ))}
              {e.investigation && (
                <>
                  <h3>
                    Independent investigation · {e.investigation.verification}
                  </h3>
                  {e.investigation.documents.map((d) => (
                    <details key={d.url}>
                      <summary>
                        {d.title} · retrieved source, not admitted proof
                      </summary>
                      <a href={d.url} target="_blank" rel="noreferrer">
                        {d.url}
                      </a>
                      <p>
                        Published {d.published || "not supplied"} · Retrieved{" "}
                        {d.retrieved}
                      </p>
                      <pre>{d.text}</pre>
                      <p>{d.threats.join(". ")}</p>
                      <code>{d.hash}</code>
                    </details>
                  ))}
                </>
              )}
              {e.claims?.map((c,i)=><article key={i}><h3>{c.claim.text}</h3><Tag>{c.verdict}</Tag><p>{c.reason}</p>{c.quote&&<blockquote>{c.quote}</blockquote>}{c.url&&<a href={c.url} target="_blank" rel="noreferrer">Primary source</a>}</article>)}
              <h3>Chain of custody</h3>
              {e.transitions.map((t) => (
                <div className="transition" key={t.state}>
                  <Check size={13} />
                  <span>
                    {t.state}
                    <small>
                      {t.reason} · {t.policy}
                    </small>
                  </span>
                </div>
              ))}
              <small>SHA-256</small>
              <code>{e.hash}</code>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function EvidenceButton({
  e,
  open,
}: {
  e?: Evidence;
  open: (e: Evidence) => void;
}) {
  return e ? (
    <button
      className="cite"
      onClick={() => open(e)}
      title={"Inspect " + e.title}
    >
      <FileText size={12} />
      {e.id.slice(0, 8)}
      <ArrowUpRight size={11} />
    </button>
  ) : null;
}
export function Explain({
  data,
  symbol,
  open,
}: {
  data: View;
  symbol: SymbolId;
  open: (e: Evidence) => void;
}) {
  const [translation, setTranslation] = useState<{
      id: string;
      text: string;
    } | null>(null),
    [translating, setTranslating] = useState(false);
  const [hindi, setHindi] = useState(false),
    [msg, setMsg] = useState(""),
    f = data.desk.forecasts.findLast((v) => v.symbol === symbol);
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel();
    },
    [],
  );
  if (!f)
    return (
      <Empty>Start research to generate a plain-language explanation.</Empty>
    );
  const p = (f.probability * 100).toFixed(1);
  const fallbackBody = hindi
    ? "अनुमान है कि अगले 20 कारोबारी सत्रों में " +
      symbol +
      " के निफ्टी 50 से बेहतर प्रदर्शन की संभावना " +
      p +
      "% है। दोनों की कीमतें गिरने पर भी यह संभव है। पिछला प्रदर्शन भविष्य की गारंटी नहीं है। नई जानकारी से अनुमान बदल सकता है।"
    : "The desk estimates a " +
      p +
      "% chance that " +
      symbol +
      " will do better than NIFTY 50 over the next 20 trading sessions. Both can lose value and the company can still beat the index. Past patterns may change, and the size of the next price move is unknown.";
  const body =
    hindi && translation?.id === f.id ? translation.text : fallbackBody;
  function speak() {
    if (!window.speechSynthesis) {
      setMsg("Speech is unavailable in this browser.");
      return;
    }
    const lang = hindi ? "hi" : "en",
      voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang));
    if (hindi && !voice) {
      setMsg("No Hindi voice is installed in this browser.");
      return;
    }
    const u = new SpeechSynthesisUtterance(body);
    u.lang = hindi ? "hi-IN" : "en-IN";
    if (voice) u.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  return (
    <div className="explain">
      <header className="row">
        <h3>
          <BookOpen size={15} /> Beginner briefing
        </h3>
        <button
          onClick={() => {
            setHindi(!hindi);
            setMsg("");
          }}
        >
          {hindi ? "English" : "हिन्दी"}
        </button>
      </header>
      <p>{body}</p>
      <div className="briefing-source">
        <small>
          {hindi ? "मुख्य साक्ष्य · मूल स्रोत का कथन" : "What the source says"}
        </small>
        <p>
          {f.arguments.at(-1)?.observation}{" "}
          <EvidenceButton
            e={data.desk.evidence.find(
              (e) => e.id === f.arguments.at(-1)?.evidenceId,
            )}
            open={open}
          />
        </p>
        <small>
          {hindi ? "जोखिम और अनिश्चितता" : "What could change the result"}
        </small>
        <p>
          {hindi
            ? "अगली रिपोर्ट या बाजार की दिशा बदलने से यह अनुमान बदल सकता है। भविष्य की कीमत और लाभ अभी अज्ञात हैं।"
            : f.invalidation +
              " The forecast gives a probability, while the size of a gain or loss remains unknown."}
        </p>
      </div>
      {f.ids.map((id) => (
        <EvidenceButton
          key={id}
          e={data.desk.evidence.find((e) => e.id === id)}
          open={open}
        />
      ))}{" "}
      {hindi && (
        <button
          disabled={translating}
          onClick={async () => {
            setTranslating(true);
            try {
              const r = await api<{ text: string }>(
                "briefing/" + f.id + "/hindi",
                {},
              );
              setTranslation({ id: f.id, text: r.text });
              setMsg(
                "Groq Hindi translation · numbers and evidence IDs checked",
              );
            } catch (e) {
              setMsg((e as Error).message);
            } finally {
              setTranslating(false);
            }
          }}
        >
          {translating ? "Translating…" : "Generate Hindi with Groq"}
        </button>
      )}
      <button onClick={speak}>Read aloud</button>
      {msg && <small>{msg}</small>}
    </div>
  );
}
