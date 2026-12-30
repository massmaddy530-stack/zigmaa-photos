import { NextRequest, NextResponse } from "next/server";
import { getPool, getStudioPlanInDb, SUPERADMIN_EMAIL } from "@/lib/auth/db";
import { hasCsrfHeader } from "@/lib/auth/request";
import { verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { recordUserEvent } from "@/lib/auth/user-events";
import {
  API_BASE_URL,
  authConfig,
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
} from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

interface ChatAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
  attachments?: ChatAttachment[];
}

interface AuthContext {
  userEmail: string;
  adminApiKey: string;
  isSuperAdmin: boolean;
}

async function authenticate(req: NextRequest): Promise<{ ok: true; ctx: AuthContext } | { ok: false; res: NextResponse }> {
  const config = authConfig();
  if (!config) {
    return { ok: false, res: NextResponse.json({ error: "Auth is not configured on the server." }, { status: 503 }) };
  }
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const sessionValid = Boolean(
    token &&
      ((await verifySessionToken(token, config, SESSION_MAX_AGE_S)) !== null ||
        (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S)) !== false),
  );
  if (!token || !sessionValid) {
    return { ok: false, res: NextResponse.json({ error: "Please sign in first." }, { status: 401 }) };
  }
  if (!hasCsrfHeader(req)) {
    return { ok: false, res: NextResponse.json({ error: "Invalid request header." }, { status: 403 }) };
  }

  let userEmail = "";
  try {
    const p = await verifySessionToken(token, config, SESSION_MAX_AGE_S);
    if (p?.sub && p.sub.includes("@")) userEmail = p.sub.trim().toLowerCase();
  } catch {}
  if (!userEmail) {
    const profileRaw = req.cookies.get("evp_profile")?.value;
    if (profileRaw) {
      try {
        const parsed = JSON.parse(decodeURIComponent(profileRaw));
        if (typeof parsed?.email === "string" && parsed.email.includes("@")) {
          userEmail = parsed.email.trim().toLowerCase();
        }
      } catch {}
    }
  }
  if (!userEmail) {
    userEmail = config.username.toLowerCase();
  }

  const isSuperAdmin = userEmail === SUPERADMIN_EMAIL;
  if (!isSuperAdmin && userEmail.includes("@")) {
    const studio = await getStudioPlanInDb(userEmail);
    if (studio?.plan_status === "suspended") {
      return { ok: false, res: NextResponse.json({ error: "Your studio account is suspended." }, { status: 403 }) };
    }
  }

  return {
    ok: true,
    ctx: { userEmail, adminApiKey: config.adminApiKey, isSuperAdmin },
  };
}

async function callBackend(ctx: AuthContext, path: string, method = "GET", body?: unknown) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${ctx.adminApiKey}`,
    Accept: "application/json",
    "x-user-email": ctx.userEmail,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || data?.detail || `Backend returned ${res.status}`;
    return { ok: false, status: res.status, error: msg };
  }
  return { ok: true, data };
}

const TOOL_DECLARATIONS = [
  {
    name: "list_events",
    description: "List the logged-in studio's events with ID, name, status, photo counts, face counts, and guest share URL.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "create_event",
    description: "Create a new photography event in Zigmaa Moments for the logged-in studio.",
    parameters: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING", description: "Event name, e.g. 'Priya & Karthik Wedding'" },
        event_date: { type: "STRING", description: "Optional event date in YYYY-MM-DD format" },
        venue: { type: "STRING", description: "Optional venue or city name" },
        description: { type: "STRING", description: "Optional short description" },
      },
      required: ["name"],
    },
  },
  {
    name: "get_event_status",
    description: "Get detailed photo indexing and processing counts for a specific event by event_id.",
    parameters: {
      type: "OBJECT",
      properties: {
        event_id: { type: "STRING", description: "UUID of the event" },
      },
      required: ["event_id"],
    },
  },
  {
    name: "retry_failed_photos",
    description: "Retry AI face indexing for any failed photos in a specific event.",
    parameters: {
      type: "OBJECT",
      properties: {
        event_id: { type: "STRING", description: "UUID of the event" },
      },
      required: ["event_id"],
    },
  },
  {
    name: "get_storage_and_plan",
    description: "Get the studio's current subscription plan, expiry, storage used, and event limits.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_camera_settings",
    description: "Get the studio's saved Camera FTP settings (host, port, username, passive mode, target event ID, camera model).",
    parameters: { type: "OBJECT", properties: {} },
  },
];

async function executeTool(ctx: AuthContext, name: string, args: Record<string, unknown>) {
  switch (name) {
    case "list_events": {
      const r = await callBackend(ctx, "/api/v1/events?limit=25");
      if (!r.ok) return r;
      const items = Array.isArray(r.data?.items)
        ? r.data.items.map((e: Record<string, unknown>) => ({
            id: e.id,
            name: e.name,
            slug: e.slug,
            status: e.status,
            event_date: e.event_date,
            venue: e.venue,
            photo_count: e.photo_count,
            indexed_count: e.indexed_count,
            public_url: e.public_url,
            dashboard_url: `/dashboard/events/${e.id}`,
          }))
        : [];
      return { ok: true, total: r.data?.total ?? items.length, events: items };
    }
    case "create_event": {
      const eventName = typeof args.name === "string" ? args.name.trim() : "";
      if (!eventName) return { ok: false, error: "Event name is required." };
      const payload: Record<string, unknown> = { name: eventName };
      if (typeof args.event_date === "string" && args.event_date.trim()) payload.event_date = args.event_date.trim();
      if (typeof args.venue === "string" && args.venue.trim()) payload.venue = args.venue.trim();
      if (typeof args.description === "string" && args.description.trim()) payload.description = args.description.trim();
      const r = await callBackend(ctx, "/api/v1/events", "POST", payload);
      if (!r.ok) return r;
      if (r.data?.id && ctx.userEmail) {
        await recordUserEvent(ctx.userEmail, String(r.data.id)).catch(() => {});
      }
      return {
        ok: true,
        event: {
          id: r.data?.id,
          name: r.data?.name,
          slug: r.data?.slug,
          public_url: r.data?.public_url,
          dashboard_url: `/dashboard/events/${r.data?.id}`,
        },
      };
    }
    case "get_event_status": {
      const id = typeof args.event_id === "string" ? encodeURIComponent(args.event_id.trim()) : "";
      if (!id) return { ok: false, error: "event_id is required." };
      return await callBackend(ctx, `/api/v1/events/${id}/status`);
    }
    case "retry_failed_photos": {
      const id = typeof args.event_id === "string" ? encodeURIComponent(args.event_id.trim()) : "";
      if (!id) return { ok: false, error: "event_id is required." };
      return await callBackend(ctx, `/api/v1/events/${id}/retry-failed`, "POST", {});
    }
    case "get_storage_and_plan": {
      const [plan, storage] = await Promise.all([
        ctx.userEmail.includes("@") ? getStudioPlanInDb(ctx.userEmail) : Promise.resolve(null),
        callBackend(ctx, "/api/v1/dashboard/storage"),
      ]);
      return {
        ok: true,
        email: ctx.userEmail,
        is_super_admin: ctx.isSuperAdmin,
        plan: plan
          ? {
              plan: plan.plan,
              status: plan.plan_status,
              storage_limit_gb: plan.storage_limit_gb,
              max_events: plan.max_events,
              expires_at: plan.expires_at ? new Date(plan.expires_at).toISOString() : null,
            }
          : null,
        storage: storage.ok ? storage.data : null,
      };
    }
    case "get_camera_settings": {
      const pool = getPool();
      if (!pool) return { ok: false, error: "Database unavailable." };
      try {
        const res = await pool.query(
          "SELECT config_json FROM public.camera_settings WHERE user_key = $1 LIMIT 1",
          [ctx.userEmail],
        );
        if (!res.rows.length) {
          return { ok: true, configured: false, message: "No saved camera settings yet. Open /dashboard/camera-settings to configure." };
        }
        const cfg = JSON.parse(res.rows[0].config_json);
        return {
          ok: true,
          configured: true,
          ftpHost: cfg.ftpHost || "ftp.zigmaamoments.com",
          ftpPort: cfg.ftpPort || 21,
          ftpUsername: cfg.ftpUsername || "",
          ftpPassiveMode: cfg.ftpPassiveMode !== false,
          targetEventId: cfg.targetEventId || "",
          cameraModel: cfg.cameraModel || "",
          passwordConfigured: Boolean(cfg.ftpPassword),
        };
      } catch {
        return { ok: false, error: "Could not read camera settings." };
      }
    }
    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

const SYSTEM_PROMPT = `You are Zigmaa AI, the built-in studio assistant for Zigmaa Moments (zigmaamoments.com).
You help photographers and studio owners manage their events, photos, camera FTP connections, and plans.

Language rule:
- Reply in the user's language (English, Tanglish, or Tamil). Keep replies concise, practical, and friendly.

Capabilities & Rules:
- You have tools to list events, create events, check event status, retry failed photo indexing, check studio plan & storage, and inspect Camera FTP settings.
- Always call tools to get live facts or perform requested actions; never invent event names, IDs, photo counts, or URLs.
- Only claim an action succeeded after the tool returns ok: true.
- When sharing links inside the dashboard, use paths like /dashboard/events/<id>, /dashboard/camera-settings, or /dashboard/plans.
- For Sony/Canon/Nikon FTP troubleshooting, remind users of: Host ftp.zigmaamoments.com, Port 21, Passive Mode ON, Secure Protocol OFF, Auto FTP Transfer ON, and JPEG format (RAW is skipped).`;

export async function POST(req: NextRequest) {
  const auth = await authenticate(req);
  if (!auth.ok) return auth.res;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY is not configured on the server." }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const messages: ChatTurn[] = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  if (!messages.length) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const contents: Array<Record<string, unknown>> = messages.map((m) => {
    const parts: Array<Record<string, unknown>> = [];
    const text = String(m.text || "").slice(0, 4000);
    if (text) parts.push({ text });
    if (Array.isArray(m.attachments)) {
      for (const att of m.attachments.slice(0, 4)) {
        const cleanMime = typeof att.mimeType === "string" ? att.mimeType.split(";")[0].trim() : "";
        if (
          att.dataBase64 &&
          (cleanMime.startsWith("image/") || cleanMime.startsWith("audio/") || cleanMime === "application/pdf")
        ) {
          if (att.dataBase64.length <= 7_000_000) {
            parts.push({ inlineData: { mimeType: cleanMime, data: att.dataBase64 } });
          }
        } else if (att.textContent && typeof att.name === "string") {
          parts.push({ text: `\n[Attached file: ${att.name}]\n${String(att.textContent).slice(0, 12000)}` });
        }
      }
    }
    if (!parts.length) parts.push({ text: "Please inspect the attached file." });
    return {
      role: m.role === "assistant" ? "model" : "user",
      parts,
    };
  });

  try {
    for (let step = 0; step < 4; step++) {
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
            tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
          }),
        },
      );

      const data = await geminiRes.json().catch(() => null);
      if (!geminiRes.ok) {
        const msg = data?.error?.message || `Gemini API error (${geminiRes.status})`;
        return NextResponse.json({ error: msg }, { status: 502 });
      }

      const candidate = data?.candidates?.[0];
      const parts: Array<Record<string, unknown>> = candidate?.content?.parts ?? [];
      const fnCalls = parts.filter((p) => p.functionCall);

      if (!fnCalls.length) {
        const reply = parts
          .map((p) => (typeof p.text === "string" ? p.text : ""))
          .join("\n")
          .trim();
        return NextResponse.json({
          ok: true,
          reply: reply || "Done!",
        });
      }

      contents.push({ role: "model", parts });
      const responseParts: Array<Record<string, unknown>> = [];
      for (const p of fnCalls) {
        const fc = p.functionCall as { name: string; args?: Record<string, unknown> };
        const result = await executeTool(auth.ctx, fc.name, fc.args ?? {});
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: result,
          },
        });
      }
      contents.push({ role: "user", parts: responseParts });
    }

    return NextResponse.json({ ok: true, reply: "Completed the requested checks. Please ask if you need anything else!" });
  } catch {
    return NextResponse.json({ error: "Could not reach Gemini AI service. Please try again." }, { status: 502 });
  }
}
