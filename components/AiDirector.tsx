"use client";

import { useState } from "react";
import { applyDirectorJson, buildDirectorPrompt } from "@/lib/director";
import type { AiPlan, Scene, Segment } from "@/lib/types";
import { Button, Card, Notice } from "./ui";

export default function AiDirector({
  scenes,
  segments,
  username,
  onApply,
}: {
  scenes: Scene[];
  segments: Segment[];
  username: string;
  onApply: (scenes: Scene[], plan: AiPlan) => void;
}) {
  const [open, setOpen] = useState(true);
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [autoBusy, setAutoBusy] = useState(false);

  async function copy() {
    const prompt = buildDirectorPrompt(scenes, segments, username);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setAnswer(prompt);
      setMsg({ kind: "error", text: "Clipboard block hai — prompt neeche box mein daal diya, wahan se copy karo (phir box saaf karke jawab paste karo)." });
    }
  }

  async function auto() {
    setMsg(null);
    setAutoBusy(true);
    const prompt = buildDirectorPrompt(scenes, segments, username);
    try {
      // 1) our server (Gemini, if the owner set GEMINI_API_KEY) — fast, best quality
      let text = "";
      let provider = "";
      try {
        const r = await fetch("/api/director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.text) {
          text = j.text;
          provider = j.provider;
        }
      } catch {}
      // 2) free open-source AI straight from the browser (no server timeout limits)
      if (!text) {
        const r = await fetch("https://text.pollinations.ai/openai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "openai",
            private: true,
            messages: [
              { role: "system", content: "You are a precise scene director. Reply with ONLY valid JSON, no markdown." },
              { role: "user", content: prompt },
            ],
          }),
        });
        if (!r.ok) throw new Error(`Free AI busy hai (${r.status}). 1 minute baad try karo.`);
        const ct = r.headers.get("content-type") || "";
        text = ct.includes("json") ? ((await r.json())?.choices?.[0]?.message?.content ?? "") : await r.text();
        provider = "Pollinations (open-source)";
      }
      if (!text) throw new Error("AI ne khali jawab diya.");
      apply(text, provider);
    } catch (e) {
      setMsg({ kind: "error", text: (e instanceof Error ? e.message : String(e)) + " — 'Prompt copy' wala option use kar sakte ho." });
    } finally {
      setAutoBusy(false);
    }
  }

  function apply(source = answer, provider?: string) {
    try {
      const r = applyDirectorJson(source, scenes);
      onApply(r.scenes, r.plan);
      setMsg({
        kind: "ok",
        text: `${provider ? `${provider} se ` : ""}Ho gaya ✓ ${r.applied}/${scenes.length} scenes AI ke hisaab se set${r.plan.hook ? ", hook" : ""}${r.plan.captions ? ", captions" : ""}${r.plan.hashtags ? ", hashtags" : ""} bhi.`,
      });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <Card
      title="✨ AI Scene Director (free — ChatGPT / Gemini / Claude)"
      right={
        <button onClick={() => setOpen(!open)} className="text-xs font-semibold text-accent">
          {open ? "Band karo" : "Kholo"}
        </button>
      }
    >
      {!open ? (
        <p className="text-xs text-muted">
          Har scene ko baat ke matlab ke hisaab se chunne ke liye, plus hook, captions aur hashtags — 3 click mein. (Optional; bina iske bhi scenes ban chuke hain.)
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["auto", "🤖 AI khud karega", "Ek click — tool backend AI se poochega"],
                ["manual", "📋 Apne AI se (copy-paste)", "Prompt copy → apna ChatGPT/Claude → paste"],
              ] as const
            ).map(([id, label, sub]) => (
              <button
                key={id}
                onClick={() => setMode(id)}
                className={`rounded-lg border p-2.5 text-left ${mode === id ? "border-accent bg-accent/10" : "border-line"}`}
              >
                <span className="block text-xs font-bold">{label}</span>
                <span className="block text-[11px] text-muted">{sub}</span>
              </button>
            ))}
          </div>
          {mode === "auto" ? (
            <>
              <Button onClick={auto} disabled={autoBusy} className="w-full">
                {autoBusy ? "AI scenes chun raha hai… (10–40 sec)" : "✨ Generate — AI khud karega"}
              </Button>
              <p className="text-[11px] leading-relaxed text-muted">
                Free open-source AI (Pollinations) use hota hai. Netlify mein GEMINI_API_KEY daal doge to Google Gemini use hoga (zyada
                accurate). Sirf transcript ka text bheja jaata hai, audio nahi.
              </p>
            </>
          ) : (
          <>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
            <li>
              <b className="text-foreground">Prompt copy karo</b> (neeche button).
            </li>
            <li>chatgpt.com / gemini.google.com / claude.ai kholo, naya chat, paste karke bhejo.</li>
            <li>Jo JSON jawab aaye, poora copy karke neeche box mein paste karo → Apply.</li>
          </ol>
          <Button onClick={copy} className="w-full">
            {copied ? "Copied ✓ — ab AI chat mein paste karo" : "1. Prompt copy karo"}
          </Button>
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={6}
            placeholder='AI ka jawab yahan paste karo… { "hook": "...", "scenes": [...] }'
            className="w-full rounded-lg border border-line bg-black px-3 py-2 font-mono text-xs outline-none focus:border-accent"
          />
          <Button variant="ghost" disabled={!answer.trim()} onClick={() => apply()} className="w-full">
            3. Apply
          </Button>
          </>
          )}
          {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        </div>
      )}
    </Card>
  );
}
