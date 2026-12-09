"use client";

import { useEffect, useState } from "react";
import { listMedia } from "@/lib/mediaStore";
import { deleteProject, listProjects, SavedProject } from "@/lib/projects";
import { useStudio } from "@/lib/store";
import { Card, Notice } from "./ui";

export default function ProjectsPanel() {
  const [items, setItems] = useState<SavedProject[]>([]);
  const [err, setErr] = useState("");
  const { loadAudio, setSegments, setScenes, setAi, setProjectId, setStep } = useStudio();

  useEffect(() => {
    setItems(listProjects());
  }, []);

  if (!items.length) return null;

  async function open(p: SavedProject) {
    setErr("");
    const media = await listMedia();
    const m = media.find((x) => x.id === p.mediaId);
    if (!m) {
      setErr(`"${p.audioName}" Media Tray mein nahi mila (shayad delete ho gaya). Audio dobara upload karo.`);
      return;
    }
    await loadAudio(m);
    setSegments(p.segments);
    setScenes(p.scenes);
    setAi(p.ai || {});
    setProjectId(p.id);
    setStep(2);
  }

  return (
    <Card title="Saved projects">
      {err && (
        <div className="mb-3">
          <Notice kind="error">{err}</Notice>
        </div>
      )}
      <ul className="divide-y divide-line">
        {items.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{p.name}</p>
              <p className="text-[11px] text-muted">
                {new Date(p.savedAt).toLocaleString()} · {p.scenes.length} scenes
              </p>
            </div>
            <button onClick={() => void open(p)} className="rounded-md bg-accent px-3 py-1.5 text-xs font-bold text-black">
              Open
            </button>
            <button
              onClick={() => {
                if (!confirm(`"${p.name}" project delete karein? (Audio tray mein rahega)`)) return;
                deleteProject(p.id);
                setItems(listProjects());
              }}
              className="rounded-md border border-line px-2.5 py-1.5 text-xs text-muted hover:text-red-400"
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
