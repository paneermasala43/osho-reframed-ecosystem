"use client";

import { useRef, useState } from "react";
import { cleanUsername, DEFAULT_LOGO, fileToLogoData, persistLogo } from "@/lib/branding";
import { useStudio } from "@/lib/store";
import { Button, Card, Notice } from "./ui";

/**
 * Saved watermark (DP + @username). Shows what is saved; "Edit" lets you change
 * the image and/or the username; "Save" stores it for every future video.
 */
export default function WatermarkCard() {
  const { settings, updateSettings } = useStudio();
  const [editing, setEditing] = useState(false);
  const [draftLogo, setDraftLogo] = useState(settings.logoSrc);
  const [draftUser, setDraftUser] = useState(settings.username);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function startEdit() {
    setDraftLogo(settings.logoSrc);
    setDraftUser(settings.username);
    setMsg(null);
    setEditing(true);
  }

  function save() {
    try {
      persistLogo(draftLogo);
      updateSettings({ logoSrc: draftLogo, username: cleanUsername(draftUser) });
      setEditing(false);
      setMsg({ kind: "ok", text: "Watermark save ho gaya ✓ — ab har video mein yahi aayega." });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  }

  const logo = editing ? draftLogo : settings.logoSrc;
  const user = editing ? cleanUsername(draftUser) : settings.username;

  return (
    <Card
      title="Watermark (saved)"
      right={
        !editing && (
          <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={startEdit}>
            ✎ Edit
          </Button>
        )
      }
    >
      {/* how it will look on the video */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5 rounded-full bg-gradient-to-r from-neutral-800 to-neutral-900 py-1.5 pl-1.5 pr-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="Watermark logo" className="h-11 w-11 rounded-full border-2 border-white/90 object-cover" />
          <span className="text-sm font-bold text-white">{user ? `@${user}` : "(no username)"}</span>
        </div>
        <span className="text-[11px] text-muted">Video par top-left aisa dikhega</span>
      </div>

      {editing && (
        <div className="mt-4 space-y-3 rounded-lg border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => fileRef.current?.click()}>
              Nayi image upload karo
            </Button>
            <button className="text-[11px] text-muted underline" onClick={() => setDraftLogo(DEFAULT_LOGO)}>
              Default OSHO REFRAMED logo
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setDraftLogo(await fileToLogoData(f));
                } catch (err) {
                  setMsg({ kind: "error", text: err instanceof Error ? err.message : String(err) });
                }
              }}
            />
          </div>
          <label className="block text-xs text-muted">
            add username watermark here
            <div className="mt-1 flex items-center rounded-lg border border-line bg-black focus-within:border-accent">
              <span className="pl-3 text-sm text-muted">@</span>
              <input
                value={draftUser}
                onChange={(e) => setDraftUser(e.target.value)}
                placeholder="osho.reframed"
                className="w-full bg-transparent px-1.5 py-2.5 text-sm text-foreground outline-none"
              />
            </div>
          </label>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={save}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {msg && (
        <div className="mt-3">
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}
    </Card>
  );
}
