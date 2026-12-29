// Server-side PostgreSQL connection pool for Supabase / remote databases.
// Used by user-store to persist users and password updates across Vercel serverless containers.
import { Pool } from "pg";
import type { StoredUser } from "./user-store";

let poolInstance: Pool | null = null;

function getDbUrl(): string | null {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return null;
  }
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.SUPABASE_DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    "";
  const clean = url.replace(/^["']|["']$/g, "");
  // Replace postgresql+asyncpg:// with postgresql:// if passed from Python backend env
  if (clean.startsWith("postgresql+asyncpg://")) {
    return clean.replace("postgresql+asyncpg://", "postgresql://");
  }
  return clean.startsWith("postgres://") || clean.startsWith("postgresql://") ? clean : null;
}

export function getPool(): Pool | null {
  if (poolInstance) return poolInstance;
  const connectionString = getDbUrl();
  if (!connectionString) return null;

  try {
    const isLocalDb =
      connectionString.includes("127.0.0.1") || connectionString.includes("localhost");
    poolInstance = new Pool({
      connectionString,
      ssl: isLocalDb ? false : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    poolInstance.on("error", (err) => {
      console.warn("PostgreSQL pool error:", err.message);
    });

    return poolInstance;
  } catch (err) {
    console.warn("Failed to initialize PostgreSQL pool:", err);
    return null;
  }
}

export async function queryUsersFromDb(): Promise<StoredUser[] | null> {
  const pool = getPool();
  if (!pool) return null;

  await ensureStudioSchema();
  try {
    const res = await pool.query(
      `SELECT id, email, password_hash, name, company, contact, picture, role, created_at 
       FROM public.users`
    );
    return res.rows.map((r) => ({
      id: r.id,
      email: r.email.toLowerCase(),
      passwordHash: r.password_hash,
      name: r.name,
      company: r.company || undefined,
      contact: r.contact || undefined,
      picture: r.picture || "",
      role: r.role === "admin" ? "admin" : "user",
      createdAt: Number(r.created_at) || Date.now(),
    }));
  } catch (err) {
    console.warn("queryUsersFromDb failed (falling back to memory):", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function findUserInDb(email: string): Promise<StoredUser | null> {
  const pool = getPool();
  if (!pool) return null;

  await ensureStudioSchema();
  try {
    const norm = email.trim().toLowerCase();
    const res = await pool.query(
      `SELECT id, email, password_hash, name, company, contact, picture, role, created_at 
       FROM public.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [norm]
    );
    if (!res.rows.length) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email.toLowerCase(),
      passwordHash: r.password_hash,
      name: r.name,
      company: r.company || undefined,
      contact: r.contact || undefined,
      picture: r.picture || "",
      role: r.role === "admin" ? "admin" : "user",
      createdAt: Number(r.created_at) || Date.now(),
    };
  } catch (err) {
    console.warn("findUserInDb failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function saveUserToDb(user: StoredUser): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;

  try {
    await ensureStudioSchema();
    await pool.query(`DELETE FROM public.deleted_studios WHERE LOWER(email) = LOWER($1)`, [user.email]);
    await pool.query(
      `INSERT INTO public.users (id, email, password_hash, name, company, contact, picture, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         name = EXCLUDED.name,
         company = EXCLUDED.company,
         contact = EXCLUDED.contact,
         picture = EXCLUDED.picture,
         role = EXCLUDED.role`,
      [
        user.id,
        user.email.toLowerCase(),
        user.passwordHash,
        user.name,
        user.company || null,
        user.contact || null,
        user.picture || null,
        user.role,
        user.createdAt,
      ]
    );
    return true;
  } catch (err) {
    console.warn("saveUserToDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function updateUserPasswordInDb(email: string, newPasswordHash: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;

  try {
    const norm = email.trim().toLowerCase();
    const res = await pool.query(
      `UPDATE public.users SET password_hash = $1 WHERE LOWER(email) = LOWER($2)`,
      [newPasswordHash, norm]
    );
    if (res.rowCount && res.rowCount > 0) return true;

    // If user does not exist yet in DB, create record
    await pool.query(
      `INSERT INTO public.users (id, email, password_hash, name, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [
        `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        norm,
        newPasswordHash,
        norm.includes("@") ? norm.split("@")[0] : "Studio Administrator",
        "admin",
        Date.now(),
      ]
    );
    return true;
  } catch (err) {
    console.warn("updateUserPasswordInDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function updateUserProfileInDb(email: string, updates: Partial<StoredUser>): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;

  try {
    const norm = email.trim().toLowerCase();
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (updates.name !== undefined) {
      fields.push(`name = $${idx++}`);
      values.push(updates.name);
    }
    if (updates.picture !== undefined) {
      fields.push(`picture = $${idx++}`);
      values.push(updates.picture);
    }
    if (updates.company !== undefined) {
      fields.push(`company = $${idx++}`);
      values.push(updates.company);
    }
    if (updates.contact !== undefined) {
      fields.push(`contact = $${idx++}`);
      values.push(updates.contact);
    }

    if (!fields.length) return true;

    values.push(norm);
    await pool.query(
      `UPDATE public.users SET ${fields.join(", ")} WHERE LOWER(email) = LOWER($${idx})`,
      values
    );
    return true;
  } catch (err) {
    console.warn("updateUserProfileInDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export const SUPERADMIN_EMAIL = "zigmaatech@gmail.com";
const SUPERADMIN_HASH =
  "scrypt$16384$8$5$g5C3T0WtO0dxbRqAdNntkQ==$oD7tFIcsc74KfmQ9icUcqbRQgAJMSFTayFN1tlAK15M=";

export interface StudioRecord {
  id: string;
  email: string;
  name: string;
  company?: string;
  contact?: string;
  role: string;
  plan: string;
  plan_status: "active" | "suspended";
  storage_limit_gb: number;
  max_events: number;
  expires_at: number | null;
  created_at: number;
}

let studioSchemaEnsured = false;
export async function ensureStudioSchema(): Promise<void> {
  if (studioSchemaEnsured) return;
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.users (
        id text PRIMARY KEY,
        email text UNIQUE NOT NULL,
        password_hash text NOT NULL,
        name text NOT NULL,
        company text,
        contact text,
        picture text,
        role text DEFAULT 'user',
        created_at bigint NOT NULL
      );
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS plan text DEFAULT 'trial';
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS plan_status text DEFAULT 'active';
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS storage_limit_gb integer DEFAULT 25;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS max_events integer DEFAULT 5;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS expires_at bigint;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS last_login_at bigint;
      CREATE TABLE IF NOT EXISTS public.deleted_studios (
        email text PRIMARY KEY,
        deleted_at bigint NOT NULL
      );
    `);
    await pool.query(
      `INSERT INTO public.users (id, email, password_hash, name, role, plan, plan_status, storage_limit_gb, max_events, created_at)
       VALUES ($1, $2, $3, $4, 'admin', 'pro', 'active', 5000, 9999, $5)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = 'admin',
         plan = 'pro',
         plan_status = 'active',
         storage_limit_gb = 5000,
         max_events = 9999`,
      ["admin-seed-3", SUPERADMIN_EMAIL, SUPERADMIN_HASH, "Zigmaa Tech", 1700000000000],
    );
    await pool.query(
      `UPDATE public.users
       SET expires_at = (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint + 86400000,
           plan = COALESCE(plan, 'trial'),
           plan_status = COALESCE(plan_status, 'active')
       WHERE LOWER(email) != LOWER($1) AND expires_at IS NULL`,
      [SUPERADMIN_EMAIL],
    );
    studioSchemaEnsured = true;
  } catch (err) {
    console.warn("ensureStudioSchema failed:", err instanceof Error ? err.message : err);
  }
}

export async function syncKnownStudiosToDb(
  users: Array<{
    id: string;
    email: string;
    name: string;
    passwordHash?: string;
    company?: string;
    contact?: string;
    role?: string;
    createdAt?: number;
  }>,
): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureStudioSchema();
  const deletedEmails = new Set<string>();
  try {
    const delRes = await pool.query(`SELECT LOWER(email) AS email FROM public.deleted_studios`);
    for (const r of delRes.rows) {
      if (r.email) deletedEmails.add(String(r.email).toLowerCase());
    }
  } catch {
    /* ignore */
  }
  const oneDayExpiry = Date.now() + 24 * 60 * 60 * 1000;
  for (const u of users) {
    const email = u.email.trim().toLowerCase();
    if (
      !email ||
      email === SUPERADMIN_EMAIL ||
      email === "unassigned" ||
      !email.includes("@") ||
      deletedEmails.has(email)
    ) {
      continue;
    }
    try {
      await pool.query(
        `INSERT INTO public.users (id, email, password_hash, name, company, contact, role, plan, plan_status, storage_limit_gb, max_events, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'trial', 'active', 10, 2, $8, $9)
         ON CONFLICT (email) DO NOTHING`,
        [
          u.id || `usr_${Date.now()}`,
          email,
          u.passwordHash || "",
          u.name || email.split("@")[0],
          u.company || null,
          u.contact || null,
          u.role || "user",
          oneDayExpiry,
          u.createdAt || Date.now(),
        ],
      );
    } catch {
      /* ignore individual insert errors */
    }
  }
}

export async function listStudiosFromDb(): Promise<StudioRecord[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureStudioSchema();
  try {
    const res = await pool.query(
      `SELECT id, email, name, company, contact, role,
              COALESCE(plan, 'trial') AS plan,
              COALESCE(plan_status, 'active') AS plan_status,
              COALESCE(storage_limit_gb, 10) AS storage_limit_gb,
              COALESCE(max_events, 2) AS max_events,
              expires_at,
              created_at,
              last_login_at
       FROM public.users
       WHERE LOWER(email) != LOWER($1)
       ORDER BY created_at DESC`,
      [SUPERADMIN_EMAIL],
    );
    return res.rows.map((r) => ({
      id: r.id,
      email: String(r.email).toLowerCase(),
      name: r.name || r.email,
      company: r.company || undefined,
      contact: r.contact || undefined,
      role: r.role || "user",
      plan: r.plan || "trial",
      plan_status: r.plan_status === "suspended" ? "suspended" : "active",
      storage_limit_gb: Number(r.storage_limit_gb) || 25,
      max_events: Number(r.max_events) || 5,
      expires_at: r.expires_at ? Number(r.expires_at) : null,
      created_at: Number(r.created_at) || Date.now(),
      last_login_at: r.last_login_at ? Number(r.last_login_at) : null,
    }));
  } catch (err) {
    console.warn("listStudiosFromDb failed:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function getStudioPlanInDb(email: string): Promise<StudioRecord | null> {
  const pool = getPool();
  if (!pool || !email) return null;
  await ensureStudioSchema();
  try {
    const res = await pool.query(
      `SELECT id, email, name, company, contact, role,
              COALESCE(plan, 'trial') AS plan,
              COALESCE(plan_status, 'active') AS plan_status,
              COALESCE(storage_limit_gb, 25) AS storage_limit_gb,
              COALESCE(max_events, 5) AS max_events,
              expires_at,
              created_at
       FROM public.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email.trim().toLowerCase()],
    );
    if (!res.rows.length) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      email: String(r.email).toLowerCase(),
      name: r.name || r.email,
      company: r.company || undefined,
      contact: r.contact || undefined,
      role: r.role || "user",
      plan: r.plan || "trial",
      plan_status: r.plan_status === "suspended" ? "suspended" : "active",
      storage_limit_gb: Number(r.storage_limit_gb) || 25,
      max_events: Number(r.max_events) || 5,
      expires_at: r.expires_at ? Number(r.expires_at) : null,
      created_at: Number(r.created_at) || Date.now(),
    };
  } catch {
    return null;
  }
}

export async function updateStudioPlanInDb(
  email: string,
  updates: {
    plan?: string;
    plan_status?: "active" | "suspended";
    storage_limit_gb?: number;
    max_events?: number;
    expires_at?: number | null;
  },
): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  await ensureStudioSchema();
  try {
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    if (updates.plan !== undefined) {
      fields.push(`plan = $${idx++}`);
      values.push(updates.plan);
    }
    if (updates.plan_status !== undefined) {
      fields.push(`plan_status = $${idx++}`);
      values.push(updates.plan_status);
    }
    if (updates.storage_limit_gb !== undefined) {
      fields.push(`storage_limit_gb = $${idx++}`);
      values.push(updates.storage_limit_gb);
    }
    if (updates.max_events !== undefined) {
      fields.push(`max_events = $${idx++}`);
      values.push(updates.max_events);
    }
    if (updates.expires_at !== undefined) {
      fields.push(`expires_at = $${idx++}`);
      values.push(updates.expires_at);
    }
    if (!fields.length) return true;
    values.push(email.trim().toLowerCase());
    await pool.query(
      `UPDATE public.users SET ${fields.join(", ")} WHERE LOWER(email) = LOWER($${idx})`,
      values,
    );
    return true;
  } catch (err) {
    console.warn("updateStudioPlanInDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function isStudioDeletedInDb(email: string): Promise<boolean> {
  const pool = getPool();
  if (!pool || !email) return false;
  const norm = email.trim().toLowerCase();
  if (norm === SUPERADMIN_EMAIL) return false;
  await ensureStudioSchema();
  try {
    const res = await pool.query(
      `SELECT 1 FROM public.deleted_studios WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [norm],
    );
    return (res.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function updateLastLoginInDb(email: string): Promise<void> {
  const pool = getPool();
  if (!pool || !email) return;
  try {
    await pool.query(
      `UPDATE public.users SET last_login_at = $2 WHERE LOWER(email) = LOWER($1)`,
      [email.trim().toLowerCase(), Date.now()],
    );
  } catch {
    /* ignore */
  }
}

export async function deleteStudioFromDb(email: string): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  const norm = email.trim().toLowerCase();
  if (norm === SUPERADMIN_EMAIL) return false;
  try {
    await ensureStudioSchema();
    await pool.query(`DELETE FROM public.users WHERE LOWER(email) = LOWER($1)`, [norm]);
    await pool.query(
      `INSERT INTO public.deleted_studios (email, deleted_at)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET deleted_at = EXCLUDED.deleted_at`,
      [norm, Date.now()],
    );
    return true;
  } catch (err) {
    console.warn("deleteStudioFromDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

export interface PlatformPlan {
  id: string;
  name: string;
  price_inr: number;
  billing_cycle: string;
  storage_limit_gb: number;
  max_events: number;
  validity_days: number;
}

const DEFAULT_PLANS: PlatformPlan[] = [
  { id: "trial", name: "Free Trial", price_inr: 0, billing_cycle: "1 day", storage_limit_gb: 10, max_events: 2, validity_days: 1 },
  { id: "per_event", name: "Pay-Per-Event", price_inr: 499, billing_cycle: "per event", storage_limit_gb: 25, max_events: 1, validity_days: 60 },
  { id: "starter", name: "Starter Studio", price_inr: 999, billing_cycle: "monthly", storage_limit_gb: 50, max_events: 5, validity_days: 30 },
  { id: "pro", name: "Pro Studio", price_inr: 2499, billing_cycle: "monthly", storage_limit_gb: 250, max_events: 999, validity_days: 30 },
  { id: "agency", name: "Agency / Team", price_inr: 4999, billing_cycle: "monthly", storage_limit_gb: 1000, max_events: 9999, validity_days: 30 },
];

let plansSchemaEnsured = false;
async function ensurePlansSchema(): Promise<void> {
  if (plansSchemaEnsured) return;
  const pool = getPool();
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.platform_plans (
        id text PRIMARY KEY,
        name text NOT NULL,
        price_inr integer NOT NULL DEFAULT 0,
        billing_cycle text NOT NULL DEFAULT 'monthly',
        storage_limit_gb integer NOT NULL DEFAULT 50,
        max_events integer NOT NULL DEFAULT 5,
        validity_days integer NOT NULL DEFAULT 30
      )
    `);
    for (const p of DEFAULT_PLANS) {
      await pool.query(
        `INSERT INTO public.platform_plans (id, name, price_inr, billing_cycle, storage_limit_gb, max_events, validity_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.name, p.price_inr, p.billing_cycle, p.storage_limit_gb, p.max_events, p.validity_days],
      );
    }
    await pool.query(
      `UPDATE public.platform_plans SET billing_cycle = '1 day', validity_days = 1 WHERE id = 'trial' AND validity_days = 14`,
    );
    plansSchemaEnsured = true;
  } catch (err) {
    console.warn("ensurePlansSchema failed:", err instanceof Error ? err.message : err);
  }
}

export async function listPlansFromDb(): Promise<PlatformPlan[]> {
  const pool = getPool();
  if (!pool) return DEFAULT_PLANS;
  await ensurePlansSchema();
  try {
    const res = await pool.query(
      `SELECT id, name, price_inr, billing_cycle, storage_limit_gb, max_events, validity_days
       FROM public.platform_plans ORDER BY price_inr ASC`,
    );
    if (!res.rows.length) return DEFAULT_PLANS;
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      price_inr: Number(r.price_inr) || 0,
      billing_cycle: String(r.billing_cycle || "monthly"),
      storage_limit_gb: Number(r.storage_limit_gb) || 50,
      max_events: Number(r.max_events) || 5,
      validity_days: Number(r.validity_days) || 30,
    }));
  } catch {
    return DEFAULT_PLANS;
  }
}

export async function updatePlanInDb(plan: PlatformPlan): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  await ensurePlansSchema();
  try {
    const vDays = Math.max(1, Math.round(plan.validity_days));
    const cycle =
      plan.id === "trial"
        ? `${vDays} day${vDays === 1 ? "" : "s"}`
        : plan.billing_cycle;
    await pool.query(
      `INSERT INTO public.platform_plans (id, name, price_inr, billing_cycle, storage_limit_gb, max_events, validity_days)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         price_inr = EXCLUDED.price_inr,
         billing_cycle = EXCLUDED.billing_cycle,
         storage_limit_gb = EXCLUDED.storage_limit_gb,
         max_events = EXCLUDED.max_events,
         validity_days = EXCLUDED.validity_days`,
      [
        plan.id,
        plan.name,
        Math.max(0, Math.round(plan.price_inr)),
        cycle,
        Math.max(1, Math.round(plan.storage_limit_gb)),
        Math.max(1, Math.round(plan.max_events)),
        vDays,
      ],
    );
    return true;
  } catch (err) {
    console.warn("updatePlanInDb failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
