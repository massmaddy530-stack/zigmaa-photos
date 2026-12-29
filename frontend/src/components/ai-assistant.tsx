"use client";

import Link from "next/link";
import { Bot, Loader2, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CSRF_HEADER } from "@/lib/api";
import { cn } from "@/lib/format";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const STARTER_PROMPTS = [
  "Show my events & photo counts",
  "Check my plan & storage",
  "Sony FTP setup steps",
  "Create a new wedding event",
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

export function AiAssistant({ offsetForSync = false }: { offsetForSync?: boolean }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I'm Zigmaa AI. I can create events, check photo/face counts, check your plan & storage, or help with Camera FTP setup. Ask me in English, Tanglish, or Tamil!",
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages.length, busy]);

  async function sendMessage(textOverride?: string) {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || busy) return;

    const userMsg: ChatMessage = { id: `${Date.now()}-u`, role: "user", text: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput("");
    setBusy(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({
          messages: nextHistory.filter((m) => m.id !== "welcome").map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setMessages((prev) => [
          ...prev,
          { id: `${Date.now()}-e`, role: "assistant", text: data?.error || "Could not get a response. Please try again." },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `${Date.now()}-a`, role: "assistant", text: String(data.reply || "") },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-e`, role: "assistant", text: "Network error while contacting Zigmaa AI." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Zigmaa AI Assistant"
        className={cn(
          "fixed right-4 z-50 inline-flex items-center gap-2 rounded-full bg-[#e11d48] px-4 py-3 text-sm font-semibold text-white shadow-lg transition-all hover:bg-[#be123c] focus:outline-none focus:ring-2 focus:ring-[#e11d48]/40",
          offsetForSync ? "bottom-20" : "bottom-5",
        )}
      >
        {open ? <X className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        <span>{open ? "Close AI" : "Zigmaa AI"}</span>
      </button>

      {open && (
        <div
          className={cn(
            "fixed right-4 z-50 flex h-[480px] max-h-[75dvh] w-[calc(100vw-2rem)] max-w-[390px] flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl",
            offsetForSync ? "bottom-36" : "bottom-20",
          )}
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#e11d48] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              <div>
                <div className="text-sm font-semibold leading-tight">Zigmaa AI Assistant</div>
                <div className="text-[11px] text-rose-100">Events · Camera FTP · Storage & Plans</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-3 text-sm">
            {messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm",
                    m.role === "user"
                      ? "rounded-br-sm bg-[#e11d48] text-white"
                      : "rounded-bl-sm border border-[#E2E8F0] bg-white text-slate-800",
                  )}
                >
                  {m.role === "assistant" ? renderTextWithLinks(m.text) : m.text}
                </div>
              </div>
            ))}

            {messages.length === 1 && !busy && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#e11d48] transition-colors hover:bg-rose-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {busy && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs text-slate-500 shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e11d48]" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-[#E2E8F0] bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Zigmaa AI or give a task..."
              disabled={busy}
              className="h-9 flex-1 rounded-xl border border-[#E2E8F0] bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#e11d48] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#e11d48] text-white transition-colors hover:bg-[#be123c] disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
