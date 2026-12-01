"use client";

import { uploadPhotos } from "@/lib/api";
import { ACCEPTED_IMAGE_EXTENSIONS, shouldSkipUploadCompression } from "@/lib/config";
import { optimizePhotoForUpload } from "@/lib/image";

export interface FolderSyncSnapshot {
  watching: boolean;
  folderName: string;
  eventId: string;
  eventName: string;
  cloudOnlyMode: boolean;
  synced: number;
  deletedLocal: number;
  errors: number;
  lastSyncedFile: string;
}

const initialSnapshot: FolderSyncSnapshot = {
  watching: false,
  folderName: "",
  eventId: "",
  eventName: "",
  cloudOnlyMode: false,
  synced: 0,
  deletedLocal: 0,
  errors: 0,
  lastSyncedFile: "",
};

let state: FolderSyncSnapshot = { ...initialSnapshot };
let dirHandle: FileSystemDirectoryHandle | null = null;
const processedFiles = new Set<string>();
let isScanning = false;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;
let worker: Worker | null = null;
const listeners = new Set<(snap: FolderSyncSnapshot) => void>();

function emit() {
  const copy = { ...state };
  listeners.forEach((fn) => fn(copy));
}

export function getFolderSyncSnapshot(): FolderSyncSnapshot {
  return { ...state };
}

export function subscribeFolderSync(fn: (snap: FolderSyncSnapshot) => void): () => void {
  listeners.add(fn);
  fn({ ...state });
  return () => {
    listeners.delete(fn);
  };
}

export function updateFolderSyncCloudMode(cloudOnlyMode: boolean): void {
  if (state.cloudOnlyMode !== cloudOnlyMode) {
    state = { ...state, cloudOnlyMode };
    emit();
  }
}

async function scanAndUpload(): Promise<void> {
  if (!dirHandle || !state.watching || !state.eventId || isScanning) return;
  isScanning = true;
  try {
    const pending: { file: File; name: string }[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const entry of (dirHandle as any).values()) {
      if (entry.kind !== "file") continue;
      const lower = entry.name.toLowerCase();
      if (!ACCEPTED_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))) continue;

      const file: File = await entry.getFile();
      if (file.size < 10_000) continue;
      const sig = `${entry.name}:${file.size}:${file.lastModified}`;
      if (processedFiles.has(sig)) continue;

      pending.push({ file, name: entry.name });
      processedFiles.add(sig);
    }

    if (pending.length === 0) return;

    const skipOpt = shouldSkipUploadCompression();
    for (const item of pending) {
      if (!state.watching) break;
      try {
        const readyFile = skipOpt ? item.file : await optimizePhotoForUpload(item.file);
        await uploadPhotos(state.eventId, [readyFile], () => {});

        let deleted = false;
        if (state.cloudOnlyMode && dirHandle) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (dirHandle as any).removeEntry(item.name);
            deleted = true;
          } catch {
            // Ignore if browser didn't grant write permission or file is locked
          }
        }
        state = {
          ...state,
          synced: state.synced + 1,
          deletedLocal: state.deletedLocal + (deleted ? 1 : 0),
          lastSyncedFile: item.name,
        };
        emit();
      } catch {
        state = { ...state, errors: state.errors + 1 };
        emit();
      }
    }
  } finally {
    isScanning = false;
  }
}

function startBackgroundTicker() {
  stopBackgroundTicker();
  // Use a Web Worker interval so Chrome does not throttle folder scanning when switching tabs
  if (typeof Worker !== "undefined" && typeof Blob !== "undefined") {
    try {
      const blob = new Blob(
        [`setInterval(() => postMessage("tick"), 3000);`],
        { type: "application/javascript" },
      );
      const url = URL.createObjectURL(blob);
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = () => {
        void scanAndUpload();
      };
      return;
    } catch {
      worker = null;
    }
  }
  fallbackTimer = setInterval(() => {
    void scanAndUpload();
  }, 3000);
}

function stopBackgroundTicker() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
}

export async function startFolderSync(opts: {
  handle: FileSystemDirectoryHandle;
  eventId: string;
  eventName: string;
  cloudOnlyMode: boolean;
}): Promise<void> {
  stopFolderSync();
  dirHandle = opts.handle;
  processedFiles.clear();
  state = {
    watching: true,
    folderName: opts.handle.name,
    eventId: opts.eventId,
    eventName: opts.eventName,
    cloudOnlyMode: opts.cloudOnlyMode,
    synced: 0,
    deletedLocal: 0,
    errors: 0,
    lastSyncedFile: "",
  };
  emit();
  await scanAndUpload();
  startBackgroundTicker();
}

export function stopFolderSync(): void {
  stopBackgroundTicker();
  dirHandle = null;
  if (state.watching) {
    state = { ...state, watching: false };
    emit();
  }
}
