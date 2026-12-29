"use client";

import Link from "next/link";
import { ArrowUp, ChevronLeft, Loader2, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ZigmaaAiMascot } from "@/components/zigmaa-ai-mascot";
import { CSRF_HEADER } from "@/lib/api";
import { cn } from "@/lib/format";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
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

export default function ZigmaaAiPage() {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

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
  }, []);

  const persistChats = (next: ChatSession[]) => {
    setChats(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 20)));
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
    setSidebarOpen(false);
  }

  function deleteChat(id: string) {
    const next = chats.filter((c) => c.id !== id);
    persistChats(next);
    if (activeId === id) setActiveId(null);
  }

  async function sendMessage(textOverride?: string) {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || busy) return;

    const userMsg: ChatMessage = { id: `${Date.now()}-u`, role: "user", text: trimmed };
    let targetId = activeId;
    let baseMessages: ChatMessage[] = [];

    if (!targetId || !activeChat) {
      targetId = `chat-${Date.now()}`;
      const newSession: ChatSession = {
        id: targetId,
        title: trimmed.slice(0, 40),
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

    if (!textOverride) setInput("");
    setBusy(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({
          messages: baseMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json().catch(() => null);
      const replyText =
        res.ok && data?.ok
          ? String(data.reply || "Done!")
          : data?.error || "Could not get a response. Please try again.";

      const assistantMsg: ChatMessage = { id: `${Date.now()}-a`, role: "assistant", text: replyText };
      const finalMessages = [...baseMessages, assistantMsg];
      setChats((prev) => {
        const next = prev.map((c) =>
          c.id === targetId ? { ...c, messages: finalMessages, updatedAt: Date.now() } : c,
        );
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 20)));
        } catch {}
        return next;
      });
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

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white">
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
        {/* Top-left mobile menu + top-right close button */}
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

          <Link
            href="/dashboard"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E2E8F0] text-slate-500 transition-colors hover:bg-slate-100 hover:text-ink"
            title="Back to Dashboard"
            aria-label="Close Zigmaa AI"
          >
            <X className="h-4 w-4" />
          </Link>
        </div>

        {messages.length === 0 ? (
          /* Empty / Hero LLM State */
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
            <ZigmaaAiMascot size="lg" thinking={busy} className="mb-6" />
            <h1 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              Hey! I&apos;m Zigmaa AI
            </h1>
            <p className="mt-1.5 text-center text-sm text-muted">
              Ask me in English, Tanglish, or Tamil — I can manage events, check photos, FTP, and plans.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="mt-7 w-full max-w-2xl rounded-3xl border border-rose-200/80 bg-slate-50/70 p-2 shadow-sm focus-within:border-[#e11d48] focus-within:bg-white focus-within:ring-4 focus-within:ring-rose-500/10"
            >
              <div className="flex items-center gap-2 px-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Zigmaa AI or give a task (e.g. Create wedding event)..."
                  disabled={busy}
                  style={{ outline: "none", boxShadow: "none" }}
                  className="h-11 flex-1 border-0 bg-transparent text-sm text-ink placeholder:text-slate-400 !outline-none focus:!outline-none focus-visible:!outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e11d48] text-white transition-colors hover:bg-[#be123c] disabled:opacity-40"
                  aria-label="Send"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                </button>
              </div>
            </form>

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
          /* Active Conversation View */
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
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-[#E2E8F0] bg-slate-50 px-3 py-1.5 focus-within:border-[#e11d48] focus-within:bg-white"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Message Zigmaa AI..."
                  disabled={busy}
                  style={{ outline: "none", boxShadow: "none" }}
                  className="h-10 flex-1 border-0 bg-transparent text-sm text-ink placeholder:text-slate-400 !outline-none focus:!outline-none focus-visible:!outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e11d48] text-white transition-colors hover:bg-[#be123c] disabled:opacity-40"
                  aria-label="Send"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </form>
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
