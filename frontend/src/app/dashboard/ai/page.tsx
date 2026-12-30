"use client";

import Link from "next/link";
import {
  ArrowUp,
  ChevronLeft,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ZigmaaAiMascot } from "@/components/zigmaa-ai-mascot";
import { CSRF_HEADER } from "@/lib/api";
import { cn } from "@/lib/format";

interface ChatAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  attachments?: ChatAttachment[];
}

interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

const STORAGE_KEY = "zigmaa_ai_chats_v1";

const STARTER_PROMPTS = [
  "Show my events & photo counts",
  "Create a new wedding event",
  "Check my plan & storage",
  "Sony A75 FTP setup steps",
];

function renderTextWithLinks(text: string) {
  const parts = text.split(/(\/dashboard[^\s),]*|https?:\/\/[^\s),]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("/dashboard")) {
      return (
        <Link key={idx} href={part} className="font-medium text-[#e11d48] underline underline-offset-2 hover:text-[#be123c]">
          {part}
        </Link>
      );
    }
    if (part.startsWith("http://") || part.startsWith("https://")) {
      return (
        <a key={idx} href={part} target="_blank" rel="noopener noreferrer" className="font-medium text-[#e11d48] underline underline-offset-2 hover:text-[#be123c]">
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

async function readFileAttachment(file: File): Promise<ChatAttachment | null> {
  if (file.size > 5 * 1024 * 1024) return null;
  if (file.type.startsWith("image/") || file.type === "application/pdf") {
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
    if (!base64) return null;
    return {
      name: file.name || "screenshot.png",
      mimeType: file.type,
      dataBase64: base64,
      previewUrl: file.type.startsWith("image/") ? dataUrl : undefined,
    };
  }
  const textContent = await file.text().catch(() => "");
  if (!textContent) return null;
  return {
    name: file.name,
    mimeType: file.type || "text/plain",
    textContent: textContent.slice(0, 12000),
  };
}

export default function ZigmaaAiPage() {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [speakReplies, setSpeakReplies] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length) {
          setChats(parsed);
        }
      }
    } catch {}
    return () => {
      try {
        if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
          mediaRecRef.current.stop();
        }
        streamRef.current?.getTracks().forEach((t) => t.stop());
        window.speechSynthesis?.cancel();
      } catch {}
    };
  }, []);

  const persistChats = (next: ChatSession[]) => {
    setChats(next);
    try {
      // Strip heavy base64 previews before saving history to localStorage
      const light = next.slice(0, 20).map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({ name: a.name, mimeType: a.mimeType })),
        })),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(light));
    } catch {}
  };

  const activeChat = chats.find((c) => c.id === activeId) ?? null;
  const messages = activeChat?.messages ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy]);

  function startNewChat() {
    setActiveId(null);
    setInput("");
    setAttachments([]);
    setSidebarOpen(false);
  }

  function deleteChat(id: string) {
    const next = chats.filter((c) => c.id !== id);
    persistChats(next);
    if (activeId === id) setActiveId(null);
  }

  function speakText(text: string) {
    if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/https?:\/\/\S+/g, "").replace(/\/dashboard\S*/g, "").slice(0, 450);
      if (!clean.trim()) return;
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = "en-IN";
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  async function toggleVoice() {
    setVoiceError("");
    if (listening) {
      try {
        mediaRecRef.current?.stop();
      } catch {
        setListening(false);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        setListening(false);
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (!chunks.length) return;

        const blobType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunks, { type: blobType });
        if (blob.size < 400) {
          setVoiceError("Recording was too short. Tap mic, speak, then tap mic again to send.");
          return;
        }
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => resolve("");
          reader.readAsDataURL(blob);
        });
        const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
        if (!base64) {
          setVoiceError("Could not process recorded audio.");
          return;
        }
        void sendVoiceMessage({
          name: "voice-message.webm",
          mimeType: blobType.split(";")[0],
          dataBase64: base64,
        });
      };

      mediaRecRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError("Microphone permission denied or unavailable. Please allow mic access in browser settings.");
    }
  }

  async function sendVoiceMessage(audioAtt: ChatAttachment) {
    await sendMessage("🎤 Voice message", [audioAtt]);
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files).slice(0, 4 - attachments.length);
    const loaded: ChatAttachment[] = [];
    for (const f of list) {
      const item = await readFileAttachment(f);
      if (item) loaded.push(item);
    }
    if (loaded.length) {
      setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
    }
  }

  async function sendMessage(textOverride?: string, extraAttachments?: ChatAttachment[]) {
    const trimmed = (textOverride ?? input).trim();
    const currentAttachments = extraAttachments ?? (textOverride ? [] : attachments);
    if ((!trimmed && currentAttachments.length === 0) || busy) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      text: trimmed || `Uploaded ${currentAttachments.map((a) => a.name).join(", ")}`,
      attachments: currentAttachments,
    };
    let targetId = activeId;
    let baseMessages: ChatMessage[] = [];

    if (!targetId || !activeChat) {
      targetId = `chat-${Date.now()}`;
      const newSession: ChatSession = {
        id: targetId,
        title: (trimmed || currentAttachments[0]?.name || "New chat").slice(0, 40),
        messages: [userMsg],
        updatedAt: Date.now(),
      };
      persistChats([newSession, ...chats]);
      setActiveId(targetId);
      baseMessages = [userMsg];
    } else {
      baseMessages = [...activeChat.messages, userMsg];
      const updated = chats.map((c) =>
        c.id === targetId ? { ...c, messages: baseMessages, updatedAt: Date.now() } : c,
      );
      persistChats(updated);
    }

    if (!textOverride) {
      setInput("");
      setAttachments([]);
    }
    setBusy(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({
          messages: baseMessages.map((m) => ({
            role: m.role,
            text: m.text,
            attachments: m.attachments?.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              dataBase64: a.dataBase64,
              textContent: a.textContent,
            })),
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      const replyText =
        res.ok && data?.ok
          ? String(data.reply || "Done!")
          : data?.error || "Could not get a response. Please try again.";

      const assistantMsg: ChatMessage = { id: `${Date.now()}-a`, role: "assistant", text: replyText };
      const finalMessages = [...baseMessages, assistantMsg];
      persistChats(
        (chats.some((c) => c.id === targetId)
          ? chats
          : [{ id: targetId, title: userMsg.text.slice(0, 40), messages: baseMessages, updatedAt: Date.now() }, ...chats]
        ).map((c) => (c.id === targetId ? { ...c, messages: finalMessages, updatedAt: Date.now() } : c)),
      );
      speakText(replyText);
    } catch {
      const errMsg: ChatMessage = {
        id: `${Date.now()}-e`,
        role: "assistant",
        text: "Network error while contacting Zigmaa AI. Please try again.",
      };
      const finalMessages = [...baseMessages, errMsg];
      setChats((prev) => prev.map((c) => (c.id === targetId ? { ...c, messages: finalMessages } : c)));
    } finally {
      setBusy(false);
    }
  }

  const renderComposer = (hero: boolean) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void sendMessage();
      }}
      className={cn(
        hero
          ? "mt-7 w-full max-w-2xl rounded-3xl border border-rose-200/80 bg-slate-50/70 p-2 shadow-sm focus-within:border-[#e11d48] focus-within:bg-white focus-within:ring-4 focus-within:ring-rose-500/10"
          : "mx-auto w-full max-w-3xl rounded-2xl border border-[#E2E8F0] bg-slate-50 p-1.5 focus-within:border-[#e11d48] focus-within:bg-white",
      )}
    >
      {attachments.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5 px-2 pt-1">
          {attachments.map((att, i) => (
            <span
              key={`${att.name}-${i}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-2 py-1 text-xs text-slate-700"
            >
              {att.previewUrl ? (
                <img src={att.previewUrl} alt={att.name} className="h-5 w-5 rounded object-cover" />
              ) : att.mimeType.startsWith("image/") ? (
                <ImageIcon className="h-3.5 w-3.5 text-[#e11d48]" />
              ) : (
                <FileText className="h-3.5 w-3.5 text-[#e11d48]" />
              )}
              <span className="max-w-[140px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                className="rounded-full p-0.5 text-slate-400 hover:bg-rose-50 hover:text-[#e11d48]"
                aria-label="Remove attachment"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 px-1.5">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy || attachments.length >= 4}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-rose-50 hover:text-[#e11d48] disabled:opacity-40"
          title="Upload screenshot or file (images, PDF, text)"
          aria-label="Attach screenshot or file"
        >
          <Plus className="h-4 w-4" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData?.files ?? []);
            if (files.length) {
              e.preventDefault();
              void handleFiles(files);
            }
          }}
          placeholder={
            listening
              ? "Listening... tap mic again to send"
              : hero
              ? "Ask Zigmaa AI, paste a screenshot, or give a task..."
              : "Message Zigmaa AI..."
          }
          disabled={busy}
          style={{ outline: "none", boxShadow: "none" }}
          className="h-10 flex-1 border-0 bg-transparent text-sm text-ink placeholder:text-slate-400 !outline-none focus:!outline-none focus-visible:!outline-none"
        />

        <button
          type="button"
          onClick={() => void toggleVoice()}
          disabled={busy}
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors",
            listening
              ? "animate-pulse bg-rose-100 text-[#e11d48]"
              : "text-slate-500 hover:bg-rose-50 hover:text-[#e11d48]",
          )}
          title={listening ? "Stop listening" : "Voice input"}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="submit"
          disabled={busy || (!input.trim() && attachments.length === 0)}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e11d48] text-white transition-colors hover:bg-[#be123c] disabled:opacity-40"
          aria-label="Send"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </div>
    </form>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.txt,.csv,.json,.md,.log"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Left Chat History Sidebar */}
      <aside
        className={cn(
          "flex w-64 shrink-0 flex-col border-r border-[#E2E8F0] bg-slate-50/90 p-3 transition-all",
          sidebarOpen ? "fixed inset-y-0 left-0 z-40 shadow-xl md:static md:shadow-none" : "hidden md:flex",
        )}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-white"
          >
            <ChevronLeft className="h-4 w-4 text-[#e11d48]" />
            Dashboard
          </Link>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e11d48] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#be123c]"
          >
            <Plus className="h-3.5 w-3.5" />
            New chat
          </button>
        </div>

        <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Recent Chats
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto">
          {chats.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-400">No conversations yet.</p>
          ) : (
            chats.map((chat) => (
              <div
                key={chat.id}
                className={cn(
                  "group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-colors",
                  chat.id === activeId
                    ? "bg-rose-50 font-semibold text-[#e11d48]"
                    : "text-slate-700 hover:bg-white",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(chat.id);
                    setSidebarOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{chat.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteChat(chat.id)}
                  className="ml-1 hidden rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-[#e11d48] group-hover:inline-flex"
                  aria-label="Delete chat"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main LLM Stage */}
      <section className="relative flex min-w-0 flex-1 flex-col bg-white">
        {/* Top bar: mobile menu + voice reply toggle + close */}
        <div className="flex items-center justify-between px-4 pt-3 md:justify-end">
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-ink"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Chats
            </button>
            <button
              type="button"
              onClick={startNewChat}
              className="inline-flex items-center gap-1 rounded-xl bg-[#e11d48] px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (speakReplies) window.speechSynthesis?.cancel();
                setSpeakReplies((v) => !v);
              }}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                speakReplies
                  ? "border-[#e11d48] bg-rose-50 text-[#e11d48]"
                  : "border-[#E2E8F0] text-slate-500 hover:bg-slate-100 hover:text-ink",
              )}
              title="Read Zigmaa AI replies aloud"
            >
              {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{speakReplies ? "Voice On" : "Voice Off"}</span>
            </button>

            <Link
              href="/dashboard"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E8F0] text-slate-500 transition-colors hover:bg-slate-100 hover:text-ink"
              title="Back to Dashboard"
              aria-label="Close Zigmaa AI"
            >
              <X className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
            <ZigmaaAiMascot size="lg" thinking={busy || listening} className="mb-6" />
            <h1 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              Hey! I&apos;m Zigmaa AI
            </h1>
            <p className="mt-1.5 text-center text-sm text-muted">
              Speak, upload screenshots/files with +, or ask in English, Tanglish, or Tamil.
            </p>

            {renderComposer(true)}

            {voiceError && (
              <p className="mt-2 text-center text-xs font-medium text-[#e11d48]">{voiceError}</p>
            )}

            <div className="mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-2">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="rounded-full border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-[#e11d48]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6 sm:px-8">
              <div className="mx-auto max-w-3xl space-y-4">
                {messages.map((m) => (
                  <div key={m.id} className={cn("flex gap-3", m.role === "user" ? "justify-end" : "justify-start")}>
                    {m.role === "assistant" && <ZigmaaAiMascot size="sm" className="mt-1 shrink-0" />}
                    <div
                      className={cn(
                        "max-w-[82%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed",
                        m.role === "user"
                          ? "rounded-br-sm bg-[#e11d48] text-white shadow-sm"
                          : "rounded-bl-sm border border-[#E2E8F0] bg-slate-50/70 text-slate-800",
                      )}
                    >
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {m.attachments.map((a, idx) =>
                            a.previewUrl ? (
                              <img
                                key={idx}
                                src={a.previewUrl}
                                alt={a.name}
                                className="max-h-40 rounded-xl border border-white/30 object-contain"
                              />
                            ) : (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2 py-0.5 text-xs"
                              >
                                <FileText className="h-3 w-3" />
                                {a.name}
                              </span>
                            ),
                          )}
                        </div>
                      )}
                      {m.role === "assistant" ? renderTextWithLinks(m.text) : m.text}
                    </div>
                  </div>
                ))}

                {busy && (
                  <div className="flex items-center gap-3">
                    <ZigmaaAiMascot size="sm" thinking className="shrink-0" />
                    <div className="inline-flex items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e11d48]" />
                      <span>Zigmaa AI is thinking...</span>
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>
            </div>

            <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 sm:px-8">
              {renderComposer(false)}
              {voiceError && (
                <p className="mt-1.5 text-center text-xs font-medium text-[#e11d48]">{voiceError}</p>
              )}
            </div>
          </>
        )}

        <div className="pb-2.5 text-center text-[11px] text-slate-400">
          Zigmaa AI can make mistakes. Double-check important event &amp; billing details.
        </div>
      </section>
    </div>
  );
}
