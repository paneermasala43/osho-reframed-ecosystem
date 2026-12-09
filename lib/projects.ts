"use client";

import type { AiPlan, Scene, Segment } from "./types";

/**
 * Saved projects (localStorage). The audio itself lives in the Media Tray
 * (IndexedDB) and is referenced by mediaId.
 */
export interface SavedProject {
  id: string;
  name: string;
  savedAt: number;
  mediaId: string;
  audioName: string;
  segments: Segment[];
  scenes: Scene[];
  ai: AiPlan;
}

const KEY = "ore.projects";

export function listProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as SavedProject[]) : [];
    return arr.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveProject(p: SavedProject) {
  const all = listProjects().filter((x) => x.id !== p.id);
  all.unshift(p);
  try {
    localStorage.setItem(KEY, JSON.stringify(all.slice(0, 30)));
  } catch {
    throw new Error("Browser storage full — purane projects delete karo.");
  }
}

export function deleteProject(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(listProjects().filter((x) => x.id !== id)));
  } catch {}
}
