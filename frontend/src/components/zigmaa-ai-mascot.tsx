"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";

interface ZigmaaAiMascotProps {
  size?: "sm" | "lg";
  thinking?: boolean;
  className?: string;
}

/** Animated Zigmaa camera-bot mascot whose eyes smoothly track the mouse cursor. */
export function ZigmaaAiMascot({ size = "lg", thinking = false, className }: ZigmaaAiMascotProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    const maxMove = size === "sm" ? 2.2 : 6;
    const handleMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const scale = Math.min(1, dist / 240);
      setOffset({
        x: (dx / dist) * maxMove * scale,
        y: (dy / dist) * maxMove * scale,
      });
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMove);
  }, [size]);

  useEffect(() => {
    const id = setInterval(() => {
      setBlinking(true);
      setTimeout(() => setBlinking(false), 140);
    }, 3600);
    return () => clearInterval(id);
  }, []);

  if (size === "sm") {
    return (
      <div
        ref={containerRef}
        className={cn(
          "relative flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#e11d48] via-[#be123c] to-[#881337] shadow-sm ring-1 ring-rose-300/60",
          className,
        )}
      >
        {/* Camera flash / antenna dot */}
        <span className="absolute -top-0.5 right-1 h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_4px_rgba(252,211,77,0.9)]" />
        <div
          className="flex items-center gap-1 transition-transform duration-75 ease-out"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
        >
          <span
            className={cn(
              "w-1 rounded-full bg-white transition-all duration-100",
              blinking ? "h-0.5" : "h-2",
            )}
          />
          <span
            className={cn(
              "w-1 rounded-full bg-white transition-all duration-100",
              blinking ? "h-0.5" : "h-2",
            )}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn("relative flex items-center justify-center select-none", className)}
    >
      {/* Ambient glow */}
      <div
        className={cn(
          "absolute h-24 w-24 rounded-full bg-rose-500/25 blur-xl transition-transform duration-500",
          thinking && "animate-pulse scale-110",
        )}
      />

      {/* Camera-bot rounded hexagon/squircle body */}
      <div className="relative flex h-20 w-24 items-center justify-center rounded-[28px] bg-gradient-to-br from-[#fb7185] via-[#e11d48] to-[#881337] p-1 shadow-[0_14px_34px_rgba(225,29,72,0.35)] ring-1 ring-white/30">
        {/* Top camera shutter / viewfinder bump */}
        <div className="absolute -top-2.5 flex h-4 w-10 items-center justify-center rounded-t-xl bg-gradient-to-r from-[#be123c] to-[#9f1239] ring-1 ring-white/25">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.95)]" />
        </div>

        {/* Inner dark visor screen */}
        <div className="flex h-full w-full items-center justify-center rounded-[24px] bg-gradient-to-b from-[#1f1218] to-[#2d131e] shadow-inner">
          {/* Tracking eyes */}
          <div
            className="flex items-center gap-3.5 transition-transform duration-75 ease-out"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
          >
            <span
              className={cn(
                "w-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)] transition-all duration-100",
                blinking ? "h-0.5" : thinking ? "h-3 animate-pulse" : "h-5",
              )}
            />
            <span
              className={cn(
                "w-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)] transition-all duration-100",
                blinking ? "h-0.5" : thinking ? "h-3 animate-pulse" : "h-5",
              )}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
