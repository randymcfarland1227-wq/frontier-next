import handler from "vinext/server/app-router-entry";
import { mergeState, normalizeState, stateCounts } from "../lib/syncState";
import { mergeMoneyMail, recentMoneyMail, type MoneyMail } from "../lib/moneyMail";
import { isPkgStatus, normTracking, statusMovesForward } from "../lib/packageStatus";
import { trackDirect, type CarrierEnv, type TrackItem } from "./carriers";

interface Env extends CarrierEnv {
  ASSETS: Fetcher;
  // USPS_CLIENT_ID/SECRET, FEDEX_CLIENT_ID/SECRET, UPS_CLIENT_ID/SECRET (wrangler secrets) come from CarrierEnv.
  /** Track123 API key (free Starter plan: 50 new numbers/month, queries free) — `wrangler secret put TRACK123_KEY` */
  TRACK123_KEY?: string;
  /** TickTick Open API bearer token — set via `wrangler secret put TICKTICK_ACCESS_TOKEN` */
  TICKTICK_ACCESS_TOKEN?: string;
  /** Cloud backup for Life Hub state (completions, ideas, Self, goal links) */
  LIFEHUB_STATE: KVNamespace;
  /** Shared with Role Hub (Apps Script) so it can push its snapshot */
  ROLE_PUSH_KEY?: string;
  /** Shared with the "Life Hub Mail Sync" Apps Script (starred Gmail) */
  MAIL_PUSH_KEY?: string;
  /** Read key for GET /api/brief (Queen Bee's morning digest) — `wrangler secret put BRIEF_READ_KEY` */
  BRIEF_READ_KEY?: string;
  /** Mail Sync's web app URL (/exec) — Refresh asks it to sync Gmail, Radall and Schedule now */
  SYNC_NOW_URL?: string;
  /** Where the retired Worker copy of the hub sends people (and their saved data) */
  PAGES_URL?: string;
}

const DEFAULT_PAGES_URL = "https://randymcfarland1227-wq.github.io/frontier/";

const publicAppAssets = new Set([
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
]);

const CORS_ALLOW_ORIGINS = new Set([
  "https://randymcfarland1227-wq.github.io",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3000",
  "http://localhost:4173",
  "http://localhost:8952",
  "http://localhost:8987",
]);

function corsHeaders(origin: string | null): HeadersInit {
  const allow =
    origin && CORS_ALLOW_ORIGINS.has(origin) ? origin : "https://randymcfarland1227-wq.github.io";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Sync-Key, X-File-Name",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin),
    },
  });
}

// A path whose last segment has an extension (e.g. /assets/index-abc.css).
function isFilePath(pathname: string): boolean {
  return pathname.slice(pathname.lastIndexOf("/") + 1).includes(".");
}

async function handleTickTickComplete(
  request: Request,
  env: Env,
): Promise<Response> {
  const origin = request.headers.get("Origin");

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) {
    return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  }

  // Completing a real TickTick task needs the backup key once the backup has been claimed.
  if (!(await syncKeyAllowed(request, env))) {
    return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  }

  let body: { taskId?: unknown; projectId?: unknown };
  try {
    body = (await request.json()) as { taskId?: unknown; projectId?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }

  const taskId = typeof body.taskId === "string" ? body.taskId.trim() : "";
  const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";

  if (!taskId || !projectId) {
    return jsonResponse({ ok: false, error: "missing_ids" }, 400, origin);
  }

  if (taskId.startsWith("habit-")) {
    return jsonResponse({ ok: false, reason: "habit" }, 400, origin);
  }

  const token = env.TICKTICK_ACCESS_TOKEN;
  if (!token) {
    return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  }

  const url = `https://api.ticktick.com/open/v1/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/complete`;
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });
  } catch {
    return jsonResponse({ ok: false, error: "upstream_network" }, 502, origin);
  }

  if (!upstream.ok) {
    // Never echo token or upstream body that might leak auth details.
    return jsonResponse(
      { ok: false, error: "upstream_failed", status: upstream.status },
      upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502,
      origin,
    );
  }

  return jsonResponse({ ok: true }, 200, origin);
}

// ---------------------------------------------------------------------------
// Cloud backup: GET/PUT /api/state
// The first device to save claims the store with its sync key (only a SHA-256 hash
// is kept). Every later request must send the same key. PUT merges, never replaces.
// ---------------------------------------------------------------------------

const STATE_KEY = "state";
const AUTH_KEY = "auth-sha256";
const MAX_BODY_BYTES = 4_000_000;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function handleState(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) {
    return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  }
  if (request.method !== "GET" && request.method !== "PUT") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  }

  const key = (request.headers.get("X-Sync-Key") || "").trim();
  if (key.length < 24) {
    return jsonResponse({ ok: false, error: "missing_key" }, 401, origin);
  }
  const hash = await sha256(key);
  const claimed = await env.LIFEHUB_STATE.get(AUTH_KEY);
  if (claimed && claimed !== hash) {
    return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  }

  const stored = normalizeState(await env.LIFEHUB_STATE.get(STATE_KEY, "json"));
  // Shipping-email findings ride into the packages section on every read and write.
  const mailPkgs = await loadMailPackages(env);

  if (request.method === "GET") {
    if (!claimed) return jsonResponse({ ok: false, error: "not_set_up" }, 404, origin);
    if (applyMailPackages(stored.packages as Record<string, PkgRow>, mailPkgs)) {
      await env.LIFEHUB_STATE.put(STATE_KEY, JSON.stringify(stored));
    }
    return jsonResponse({ ok: true, state: stored, counts: stateCounts(stored) }, 200, origin);
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
  }
  let incoming: unknown;
  try {
    incoming = JSON.parse(text);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  const merged = mergeState(stored, (incoming as { state?: unknown })?.state);
  applyMailPackages(merged.packages as Record<string, PkgRow>, mailPkgs);
  // Safety net: a merge only ever adds, so a result smaller than what is stored means a bug — refuse it.
  // Counted after the same cleanup the merge applies (retired Self items are dropped by it), so cleanup alone never reads as shrinking.
  const before = stateCounts(mergeState(stored, null));
  const after = stateCounts(merged);
  if (after.completions < before.completions || after.captures < before.captures || after.self < before.self) {
    return jsonResponse({ ok: false, error: "would_shrink" }, 409, origin);
  }
  // Rolling daily snapshots (7 slots) of the stored copy, so a bad write can always be rolled back.
  if (claimed && (before.completions || before.captures || before.self)) {
    const day = new Date().toISOString().slice(0, 10);
    const slot = `state-snap-${new Date().getUTCDay()}`;
    const prev = (await env.LIFEHUB_STATE.get(slot, "json")) as { date?: string } | null;
    if (!prev || prev.date !== day) {
      await env.LIFEHUB_STATE.put(slot, JSON.stringify({ date: day, state: stored }));
    }
  }
  if (!claimed) await env.LIFEHUB_STATE.put(AUTH_KEY, hash);
  await env.LIFEHUB_STATE.put(STATE_KEY, JSON.stringify(merged));
  return jsonResponse({ ok: true, state: merged, counts: stateCounts(merged) }, 200, origin);
}

// ---------------------------------------------------------------------------
// Retired copy: this origin used to host the hub, so its browser storage may hold
// completions the GitHub Pages copy never saw. Hand them over once, then redirect.
// ---------------------------------------------------------------------------

function handoffPage(pagesUrl: string): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Randy's Life Hub</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif;background:#0f1218;color:#e8ebf2}
main{max-width:420px;padding:24px;text-align:center}a{color:#9aa8ff}</style></head>
<body><main><h1 style="font-size:20px">Life Hub has moved</h1>
<p id="msg">Bringing your saved history along…</p>
<p><a id="go" href="${pagesUrl}">Open Life Hub</a></p></main>
<script>
(function () {
  var target = ${JSON.stringify(pagesUrl)};
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  var payload = { from: location.host, completions: read('lifehub-completions'), self: read('lifehub-self-inbox') };
  var n = payload.completions && payload.completions.entries ? Object.keys(payload.completions.entries).length : 0;
  var s = Array.isArray(payload.self) ? payload.self.length : 0;
  var url = target;
  if (n || s) {
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    url = target + '#import=' + encodeURIComponent(b64);
    document.getElementById('msg').textContent = 'Bringing ' + n + ' completions and ' + s + ' Self items to the new Life Hub…';
  }
  document.getElementById('go').href = url;
  setTimeout(function () { location.replace(url); }, 600);
})();
</script></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---------------------------------------------------------------------------
// TickTick completions feed: GET /api/ticktick/done?from=YYYYMMDD&to=YYYYMMDD&start=ISO&end=ISO
// Tasks completed in TickTick (Open API /task/completed) + habit check-ins, so Life Hub can
// count work finished in the TickTick app. Postponed tasks never appear — TickTick only lists
// tasks it marked complete. POST /api/ticktick/habit-checkin checks a habit in from the hub.
// ---------------------------------------------------------------------------

const TT = "https://api.ticktick.com/open/v1";

function ttTime(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  // TickTick uses "+0000"; make it ISO-8601 with a colon so every parser agrees.
  const t = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

async function ttFetch(env: Env, path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${TT}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.TICKTICK_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`ticktick_${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ---------------------------------------------------------------------------
// Focus references: /api/files (PUT upload) and /api/files/<id> (GET / DELETE)
// Documents and images attached to a short-term focus card. Stored in KV as
// `file:<id>` (bytes) with the name and type in metadata; backup key required.
// ---------------------------------------------------------------------------

const MAX_FILE_BYTES = 10_000_000;

async function handleFiles(request: Request, env: Env, pathname: string): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  const claimed = await env.LIFEHUB_STATE.get(AUTH_KEY);
  const key = (request.headers.get("X-Sync-Key") || "").trim();
  if (!claimed || key.length < 24 || (await sha256(key)) !== claimed) {
    return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  }
  const id = pathname.slice("/api/files".length).replace(/^\//, "");
  if (pathname === "/api/files" && request.method === "PUT") {
    const body = await request.arrayBuffer();
    if (!body.byteLength) return jsonResponse({ ok: false, error: "empty" }, 400, origin);
    if (body.byteLength > MAX_FILE_BYTES) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    const fileId = crypto.randomUUID();
    const type = (request.headers.get("Content-Type") || "application/octet-stream").slice(0, 120);
    let name = "file";
    try { name = decodeURIComponent(request.headers.get("X-File-Name") || "file").slice(0, 200); } catch { /* keep default */ }
    await env.LIFEHUB_STATE.put(`file:${fileId}`, body, { metadata: { name, type, size: body.byteLength, at: new Date().toISOString() } });
    return jsonResponse({ ok: true, id: fileId, size: body.byteLength }, 200, origin);
  }
  if (!/^[0-9a-f-]{36}$/.test(id)) return jsonResponse({ ok: false, error: "bad_id" }, 400, origin);
  if (request.method === "GET") {
    const hit = await env.LIFEHUB_STATE.getWithMetadata<{ name?: string; type?: string }>(`file:${id}`, "arrayBuffer");
    if (!hit.value) return jsonResponse({ ok: false, error: "not_found" }, 404, origin);
    const name = hit.metadata?.name || "file";
    return new Response(hit.value, {
      status: 200,
      headers: {
        ...corsHeaders(origin),
        "Content-Type": hit.metadata?.type || "application/octet-stream",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (request.method === "DELETE") {
    await env.LIFEHUB_STATE.delete(`file:${id}`);
    return jsonResponse({ ok: true }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

// ---------------------------------------------------------------------------
// Venture lists: the lists and tasks of each Venture Lab pursuit, shared by Life Hub (its pursuit
// projects) and the Venture Lab pop-out. One flat map rowId → row; every row carries `at` and the
// newest change per row wins; deletes stay as `gone` rows so they reach the other site.
// GET → {ok, rows}; POST {rows} → merges them and answers with the merged map.
// ---------------------------------------------------------------------------
const VENTURE_LISTS_KEY = "venture-lists";
type VentureRow = { at: string; gone?: boolean } & Record<string, unknown>;

async function handleVentureLists(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(request.headers.get("X-Sync-Key") || "").trim() || !(await syncKeyAllowed(request, env))) {
    return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  }
  const stored = ((await env.LIFEHUB_STATE.get(VENTURE_LISTS_KEY, "json")) || {}) as Record<string, VentureRow>;
  if (request.method === "GET") return jsonResponse({ ok: true, rows: stored }, 200, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  let body: { rows?: Record<string, VentureRow> };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "bad_json" }, 400, origin);
  }
  let changed = false;
  for (const [id, row] of Object.entries(body.rows || {})) {
    if (!id || id.length > 200 || !row || typeof row.at !== "string") continue;
    const have = stored[id];
    if (have && have.at >= row.at) continue;
    stored[id] = row;
    changed = true;
  }
  if (changed) await env.LIFEHUB_STATE.put(VENTURE_LISTS_KEY, JSON.stringify(stored));
  return jsonResponse({ ok: true, rows: stored }, 200, origin);
}

/** Gate private TickTick data behind the backup key once the backup has been claimed. */
async function syncKeyAllowed(request: Request, env: Env): Promise<boolean> {
  const claimed = await env.LIFEHUB_STATE.get(AUTH_KEY);
  if (!claimed) return true;
  const key = (request.headers.get("X-Sync-Key") || "").trim();
  return key.length >= 24 && (await sha256(key)) === claimed;
}

// ---------------------------------------------------------------------------
// Sign in with a username + password (wipe-proof relink). A linked device sets the password; the
// Worker keeps only a PBKDF2 verifier and the sync key encrypted with a password-derived AES key,
// so the key is never stored readable. POST /api/login {user, password} → {ok, key}.
// Wrong guesses lock the sign-in for 15 minutes after 8 tries.
// ---------------------------------------------------------------------------

const LOGIN_KEY = "login-account";
const LOGIN_FAILS_KEY = "login-fails";
const LOGIN_ITER = 100_000;
const LOGIN_MAX_FAILS = 8;
const LOGIN_LOCK_MS = 15 * 60_000;

type LoginRecord = { user: string; salt: string; iter: number; verifier: string; iv: string; ct: string; at: string };

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const normUser = (user: unknown) => String(user || "").trim().toLowerCase();

async function loginDerive(password: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, 512));
  const verifier = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", bits.slice(0, 32))));
  const aes = await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { verifier, aes };
}

async function handleLogin(request: Request, env: Env, pathname: string): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  const claimed = await env.LIFEHUB_STATE.get(AUTH_KEY);
  if (!claimed) return jsonResponse({ ok: false, error: "not_set_up" }, 404, origin);

  // Set / check the password from a linked device (needs the sync key).
  if (pathname === "/api/login/set") {
    const key = (request.headers.get("X-Sync-Key") || "").trim();
    if (key.length < 24 || (await sha256(key)) !== claimed) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    if (request.method === "GET") {
      const rec = (await env.LIFEHUB_STATE.get(LOGIN_KEY, "json")) as LoginRecord | null;
      return jsonResponse({ ok: true, set: Boolean(rec), user: rec?.user || null, at: rec?.at || null }, 200, origin);
    }
    if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
    const body = (await request.json().catch(() => ({}))) as { user?: string; password?: string };
    const user = normUser(body.user);
    const password = String(body.password || "");
    if (!user || user.length > 80) return jsonResponse({ ok: false, error: "bad_user" }, 400, origin);
    if (password.length < 8 || password.length > 200) return jsonResponse({ ok: false, error: "short_password" }, 400, origin);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const { verifier, aes } = await loginDerive(password, salt, LOGIN_ITER);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new TextEncoder().encode(key)));
    const rec: LoginRecord = { user, salt: b64(salt), iter: LOGIN_ITER, verifier, iv: b64(iv), ct: b64(ct), at: new Date().toISOString() };
    await env.LIFEHUB_STATE.put(LOGIN_KEY, JSON.stringify(rec));
    await env.LIFEHUB_STATE.delete(LOGIN_FAILS_KEY);
    return jsonResponse({ ok: true, set: true, user, at: rec.at }, 200, origin);
  }

  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  const fails = ((await env.LIFEHUB_STATE.get(LOGIN_FAILS_KEY, "json")) as { n: number; until?: number } | null) || { n: 0 };
  if (fails.until && fails.until > Date.now()) {
    return jsonResponse({ ok: false, error: "locked", retryAt: new Date(fails.until).toISOString() }, 429, origin);
  }
  const rec = (await env.LIFEHUB_STATE.get(LOGIN_KEY, "json")) as LoginRecord | null;
  if (!rec) return jsonResponse({ ok: false, error: "no_password" }, 404, origin);
  const body = (await request.json().catch(() => ({}))) as { user?: string; password?: string };
  const user = normUser(body.user);
  const password = String(body.password || "");
  const { verifier, aes } = await loginDerive(password, unb64(rec.salt), rec.iter);
  if (user !== rec.user || verifier !== rec.verifier) {
    const n = (fails.until ? 0 : fails.n) + 1;
    const next = n >= LOGIN_MAX_FAILS ? { n, until: Date.now() + LOGIN_LOCK_MS } : { n };
    await env.LIFEHUB_STATE.put(LOGIN_FAILS_KEY, JSON.stringify(next), { expirationTtl: 86400 });
    return jsonResponse({ ok: false, error: "wrong_login", left: Math.max(0, LOGIN_MAX_FAILS - n) }, 401, origin);
  }
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(rec.iv) }, aes, unb64(rec.ct));
    const key = new TextDecoder().decode(plain);
    // A key that no longer matches the store (key was changed) can't sign anyone in.
    if ((await sha256(key)) !== claimed) return jsonResponse({ ok: false, error: "stale_password" }, 409, origin);
    if (fails.n) await env.LIFEHUB_STATE.delete(LOGIN_FAILS_KEY);
    return jsonResponse({ ok: true, key }, 200, origin);
  } catch {
    return jsonResponse({ ok: false, error: "wrong_login" }, 401, origin);
  }
}

// ---------------------------------------------------------------------------
// Daily brief: Life Hub (browser, backup key) PUTs today's list; a reader with BRIEF_READ_KEY
// (X-Brief-Key) GETs it. Only as fresh as the last time Life Hub was open — generatedAt says when.
// ---------------------------------------------------------------------------

const BRIEF_KEY = "daily-brief";

async function handleBrief(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method === "GET" && env.BRIEF_READ_KEY && request.headers.get("X-Brief-Key") === env.BRIEF_READ_KEY) {
    const brief = await env.LIFEHUB_STATE.get(BRIEF_KEY, "json");
    return jsonResponse({ ok: true, brief }, 200, origin);
  }
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env)) || !(request.headers.get("X-Sync-Key") || "").trim()) {
    return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  }
  if (request.method === "GET") return jsonResponse({ ok: true, brief: await env.LIFEHUB_STATE.get(BRIEF_KEY, "json") }, 200, origin);
  if (request.method !== "PUT") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  const text = await request.text();
  if (text.length > 200_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
  let brief: { generatedAt?: unknown };
  try {
    brief = JSON.parse(text);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  if (typeof brief.generatedAt !== "string") return jsonResponse({ ok: false, error: "bad_brief" }, 400, origin);
  await env.LIFEHUB_STATE.put(BRIEF_KEY, text);
  return jsonResponse({ ok: true }, 200, origin);
}

const stampRe = /^\d{8}$/;

async function handleTickTickDone(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "GET") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);

  const q = new URL(request.url).searchParams;
  const from = q.get("from") || "";
  const to = q.get("to") || "";
  const start = ttTime(q.get("start") || "");
  const end = ttTime(q.get("end") || "");
  if (!stampRe.test(from) || !stampRe.test(to) || !start || !end) {
    return jsonResponse({ ok: false, error: "bad_range" }, 400, origin);
  }
  const fmt = (iso: string) => iso.replace(/\.\d{3}Z$/, ".000+0000");

  const errors: string[] = [];
  let tasks: Array<Record<string, unknown>> = [];
  // Tasks closed as "won't do" (status -1): never a completion, but logged for the day.
  let wontDo: Array<Record<string, unknown>> = [];
  try {
    const raw = (await ttFetch(env, "/task/completed", {
      method: "POST",
      body: JSON.stringify({ startDate: fmt(start), endDate: fmt(end) }),
    })) as Array<Record<string, unknown>> | null;
    wontDo = (raw || [])
      .filter(t => t && t.status === -1 && typeof t.id === "string")
      .map(t => ({ id: t.id, title: t.title, closedAt: ttTime(t.completedTime) || ttTime(t.modifiedTime) }));
    tasks = (raw || [])
      .filter(t => t && t.status === 2 && typeof t.id === "string")
      .map(t => ({
        id: t.id,
        projectId: t.projectId,
        title: t.title,
        completedAt: ttTime(t.completedTime),
        // When it was due, so Life Hub can count a late-logged task on its own day.
        dueAt: ttTime(t.dueDate) || ttTime(t.startDate),
        allDay: Boolean(t.isAllDay),
        repeat: Boolean(t.repeatFlag),
      }));
  } catch (e) {
    errors.push(`tasks:${(e as Error).message}`);
  }

  const habits: Array<Record<string, unknown>> = [];
  // TickTick keeps two different marks: Skip (the day goes into the habit's exDates) and
  // Uncompleted (check-in status 1). Both take the habit off that day's to-do list.
  const skipped: Array<{ id: string; stamp: string }> = [];
  const notDone: Array<{ id: string; stamp: string }> = [];
  // Each habit's schedule, so Life Hub knows which habits are due on a given day.
  let schedule: Array<Record<string, unknown>> = [];
  try {
    const list = ((await ttFetch(env, "/habit")) as Array<Record<string, unknown>> | null) || [];
    const byId = new Map(list.filter(h => typeof h.id === "string").map(h => [h.id as string, h]));
    schedule = list
      .filter(h => typeof h.id === "string" && h.status === 0)
      .map(h => ({
        id: `habit-${h.id}`,
        title: h.name,
        repeatRule: h.repeatRule,
        targetStartDate: h.targetStartDate,
        exDates: Array.isArray(h.exDates) ? h.exDates : [],
        // Reminder times ("23:00"), so Life Hub's heads-up can show when a habit is meant to happen.
        reminders: Array.isArray(h.reminders) ? h.reminders : [],
      }));
    for (const h of schedule) for (const d of h.exDates as unknown[]) {
      const s = String(d);
      if (stampRe.test(s) && s >= from && s <= to) skipped.push({ id: h.id as string, stamp: s });
    }
    if (byId.size) {
      const checkins = ((await ttFetch(
        env,
        `/habit/checkins?habitIds=${encodeURIComponent([...byId.keys()].join(","))}&from=${from}&to=${to}`,
      )) as Array<{ habitId: string; checkins?: Array<Record<string, unknown>> }> | null) || [];
      for (const doc of checkins) {
        const habit = byId.get(doc.habitId);
        for (const c of doc.checkins || []) {
          const value = Number(c.value) || 0;
          const goal = Number(c.goal) || Number(habit?.goal) || 1;
          const done = c.status === 2 || (c.status == null && value >= goal && value > 0);
          if (!stampRe.test(String(c.stamp))) continue;
          if (c.status === 1) notDone.push({ id: `habit-${doc.habitId}`, stamp: String(c.stamp) });
          if (!done) continue;
          habits.push({
            id: `habit-${doc.habitId}`,
            title: habit?.name,
            stamp: String(c.stamp),
            completedAt: ttTime(c.time) || ttTime(c.opTime),
          });
        }
      }
    }
  } catch (e) {
    errors.push(`habits:${(e as Error).message}`);
  }

  return jsonResponse({ ok: errors.length < 2, tasks, habits, schedule, skipped, notDone, wontDo, errors }, 200, origin);
}

/**
 * GET /api/ticktick/open — every open (not completed) TickTick task with a date, across all lists
 * and the inbox. Life Hub keeps the ones due today or overdue (it knows the local day).
 */
async function handleTickTickOpen(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "GET") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);

  try {
    const projects = ((await ttFetch(env, "/project")) as Array<{ id: string; name?: string; closed?: boolean }> | null) || [];
    const lists = [{ id: "inbox", name: "Inbox" }, ...projects.filter(p => p && p.id && !p.closed && p.id !== "inbox")];
    const results = await Promise.all(
      lists.map(async list => {
        try {
          const data = (await ttFetch(env, `/project/${encodeURIComponent(list.id)}/data`)) as {
            tasks?: Array<Record<string, unknown>>;
          } | null;
          return (data?.tasks || [])
            .filter(t => t && t.status === 0 && typeof t.id === "string" && (t.dueDate || t.startDate))
            .map(t => ({
              id: t.id,
              projectId: t.projectId || list.id,
              list: list.name,
              title: t.title,
              detail: String(t.desc || t.content || "").replace(/\s+/g, " ").slice(0, 180),
              dueAt: ttTime(t.dueDate) || ttTime(t.startDate),
              allDay: Boolean(t.isAllDay),
              priority: Number(t.priority) || 0,
              tags: Array.isArray(t.tags) ? t.tags : [],
            }));
        } catch {
          return [];
        }
      }),
    );
    return jsonResponse({ ok: true, tasks: results.flat() }, 200, origin);
  } catch (e) {
    return jsonResponse({ ok: false, error: (e as Error).message }, 502, origin);
  }
}

/** Full definition inventory for Flow parity review. Read-only; partial failures stay explicit. */
async function handleFlowCatalog(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "GET") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  // Unlike legacy feeds, the new private catalog is never available before backup is claimed.
  if (!(await env.LIFEHUB_STATE.get(AUTH_KEY)) || !(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "backup_connection_required" }, 401, origin);
  const errors: string[] = [];
  const records: Array<Record<string, unknown>> = [];
  try {
    const raw = await ttFetch(env, "/project");
    if (!Array.isArray(raw)) throw new Error("invalid_project_catalog");
    const lists = [{ id: "inbox", name: "Inbox" }, ...raw.filter(p => p && typeof p.id === "string" && p.id !== "inbox" && !p.closed)];
    const results = await Promise.all(lists.map(async list => {
      try {
        const data = await ttFetch(env, `/project/${encodeURIComponent(list.id)}/data`) as { tasks?: Array<Record<string, unknown>> };
        if (!Array.isArray(data?.tasks)) throw new Error("invalid_task_catalog");
        return data.tasks.filter(t => t && typeof t.id === "string" && t.status === 0).map(t => ({
          id: t.id, title: t.title, executionType: "Task", projectId: t.projectId || list.id,
          group: list.name, status: t.status, content: t.content || "", description: t.desc || "", items: t.items || [],
          repeatRule: t.repeatFlag || "", reminders: t.reminders || [], timeZone: t.timeZone,
          startDate: t.startDate, dueDate: t.dueDate, isAllDay: t.isAllDay, tags: t.tags || [], columnId: t.columnId,
        }));
      } catch { errors.push(`Could not read task list: ${list.name || list.id}`); return []; }
    }));
    records.push(...results.flat());
  } catch { errors.push("Could not read TickTick projects"); }
  try {
    const habits = await ttFetch(env, "/habit");
    if (!Array.isArray(habits)) throw new Error("invalid_habit_catalog");
    records.push(...habits.filter(h => h && typeof h.id === "string").map(h => ({
      id: h.id, title: h.name, executionType: "Habit", status: h.status, sectionId: h.sectionId,
      repeatRule: h.repeatRule || "", reminders: h.reminders || [], goal: h.goal,
      targetStartDate: h.targetStartDate, exDates: h.exDates || [],
    })));
  } catch { errors.push("Could not read TickTick habits"); }
  return new Response(JSON.stringify({ ok: true, version: 1, asOf: new Date().toISOString(), complete: errors.length === 0, errors, records }), {
    status: 200, headers: { ...corsHeaders(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * POST /api/flow/ticktick/apply — write reviewed Flow changes to TickTick **tasks** only.
 * Only title, content (instructions) and repeatFlag can change; checklists, status, sections and
 * deletions are never written. Each change carries the values the plan saw ("expect"): the task is
 * re-read first and skipped if TickTick changed since, so a stale plan can't overwrite newer edits.
 * Returns the before-values of every write so the page can offer an exact undo.
 */
const FLOW_WRITABLE = ["title", "content", "repeatFlag"] as const;
type FlowField = (typeof FLOW_WRITABLE)[number];

async function handleFlowApply(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await env.LIFEHUB_STATE.get(AUTH_KEY)) || !(await syncKeyAllowed(request, env))) {
    return jsonResponse({ ok: false, error: "backup_connection_required" }, 401, origin);
  }
  let body: { changes?: unknown };
  try {
    body = (await request.json()) as { changes?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "bad_json" }, 400, origin);
  }
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (!changes.length || changes.length > 40) return jsonResponse({ ok: false, error: "bad_changes" }, 400, origin);

  const norm = (v: unknown) => (v == null ? "" : String(v));
  const results: Array<Record<string, unknown>> = [];
  for (const raw of changes as Array<Record<string, unknown>>) {
    const id = typeof raw?.id === "string" ? raw.id : "";
    const projectId = typeof raw?.projectId === "string" ? raw.projectId : "";
    const set = (raw?.set && typeof raw.set === "object" ? raw.set : {}) as Record<string, unknown>;
    const expect = (raw?.expect && typeof raw.expect === "object" ? raw.expect : {}) as Record<string, unknown>;
    const fields = Object.keys(set).filter((k): k is FlowField => (FLOW_WRITABLE as readonly string[]).includes(k));
    if (!id || !projectId || !fields.length || Object.keys(set).length !== fields.length) {
      results.push({ id, ok: false, error: "invalid_change" });
      continue;
    }
    try {
      const current = (await ttFetch(env, `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(id)}`)) as Record<string, unknown> | null;
      if (!current || current.id !== id) {
        results.push({ id, ok: false, error: "not_found" });
        continue;
      }
      if (current.status !== 0) {
        results.push({ id, ok: false, error: "not_open" });
        continue;
      }
      const stale = fields.filter(f => Object.hasOwn(expect, f) && norm(current[f]) !== norm(expect[f]));
      if (stale.length) {
        results.push({ id, ok: false, error: "changed_in_ticktick", fields: stale, current: Object.fromEntries(fields.map(f => [f, current[f] ?? ""])) });
        continue;
      }
      const before = Object.fromEntries(fields.map(f => [f, current[f] ?? ""]));
      // Send the whole task back with only the reviewed fields changed, so checklist items,
      // reminders, dates and tags are kept exactly as they are.
      await ttFetch(env, `/task/${encodeURIComponent(id)}`, {
        method: "POST",
        body: JSON.stringify({ ...current, ...Object.fromEntries(fields.map(f => [f, set[f]])), id, projectId }),
      });
      results.push({ id, ok: true, fields, before });
    } catch (e) {
      results.push({ id, ok: false, error: (e as Error).message || "ticktick_error" });
    }
  }
  return jsonResponse({ ok: true, results }, 200, origin);
}

async function handleHabitCheckin(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);

  let body: { habitId?: unknown; stamp?: unknown; status?: unknown };
  try {
    body = (await request.json()) as { habitId?: unknown; stamp?: unknown; status?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  const habitId = typeof body.habitId === "string" ? body.habitId.replace(/^habit-/, "").trim() : "";
  const stamp = String(body.stamp || "");
  if (!/^[0-9a-f]{12,40}$/i.test(habitId) || !stampRe.test(stamp)) {
    return jsonResponse({ ok: false, error: "bad_input" }, 400, origin);
  }
  try {
    // Count habits ("Drink 5 bottles") need value = goal to register as complete.
    const habit = (await ttFetch(env, `/habit/${habitId}`)) as { goal?: number } | null;
    const goal = Number(habit?.goal) || 1;
    // status: 2 done (default), 1 not completed / skipped, 0 unmarked (undo)
    const status = body.status === 1 || body.status === 0 ? body.status : 2;
    await ttFetch(env, `/habit/${habitId}/checkin`, {
      method: "POST",
      body: JSON.stringify({ stamp: Number(stamp), value: status === 2 ? goal : 0, goal, status }),
    });
    return jsonResponse({ ok: true }, 200, origin);
  } catch (e) {
    return jsonResponse({ ok: false, error: (e as Error).message }, 502, origin);
  }
}

/**
 * GET /api/ticktick/habit-count?habitId=…&from=YYYYMMDD — how many days the habit was checked in
 * (completed) from `from` through today, for "done after 5 sessions" goals and task locks.
 */
async function handleHabitCount(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  const q = new URL(request.url).searchParams;
  const habitId = (q.get("habitId") || "").replace(/^habit-/, "").trim();
  const from = q.get("from") || "";
  if (!/^[0-9a-f]{12,40}$/i.test(habitId) || !stampRe.test(from)) return jsonResponse({ ok: false, error: "bad_input" }, 400, origin);
  const d = new Date(Date.now() + 86400000);
  const to = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  try {
    const habit = (await ttFetch(env, `/habit/${habitId}`)) as { goal?: number; name?: string; status?: number } | null;
    const goal = Number(habit?.goal) || 1;
    const docs = ((await ttFetch(env, `/habit/checkins?habitIds=${habitId}&from=${from}&to=${to}`)) as Array<{ checkins?: Array<Record<string, unknown>> }> | null) || [];
    const days = new Set<string>();
    for (const doc of docs) for (const c of doc.checkins || []) {
      const value = Number(c.value) || 0;
      if (c.status === 2 || (c.status == null && value >= goal && value > 0)) days.add(String(c.stamp));
    }
    return jsonResponse({ ok: true, count: days.size, days: [...days].sort(), title: habit?.name, archived: habit?.status === 1 }, 200, origin);
  } catch (e) {
    return jsonResponse({ ok: false, error: (e as Error).message }, 502, origin);
  }
}

/**
 * POST /api/ticktick/habit-skip {habitId, stamp, skip} — TickTick's own Skip: adds the day to the
 * habit's exDates (skip: false takes it back out). Different from Uncompleted (check-in status 1).
 */
async function handleHabitSkip(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  let body: { habitId?: unknown; stamp?: unknown; skip?: unknown };
  try {
    body = (await request.json()) as { habitId?: unknown; stamp?: unknown; skip?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  const habitId = typeof body.habitId === "string" ? body.habitId.replace(/^habit-/, "").trim() : "";
  const stamp = String(body.stamp || "");
  if (!/^[0-9a-f]{12,40}$/i.test(habitId) || !stampRe.test(stamp)) return jsonResponse({ ok: false, error: "bad_input" }, 400, origin);
  try {
    const habit = (await ttFetch(env, `/habit/${habitId}`)) as { exDates?: unknown } | null;
    const cur = Array.isArray(habit?.exDates) ? (habit!.exDates as unknown[]).map(String) : [];
    const next = body.skip === false ? cur.filter(d => d !== stamp) : [...new Set([...cur, stamp])];
    if (next.length !== cur.length) await ttFetch(env, `/habit/${habitId}`, { method: "POST", body: JSON.stringify({ exDates: next }) });
    // A skip replaces any "uncompleted" mark for that day, like the app.
    if (body.skip !== false) {
      await ttFetch(env, `/habit/${habitId}/checkin`, { method: "POST", body: JSON.stringify({ stamp: Number(stamp), value: 0, goal: 1, status: 0 }) }).catch(() => undefined);
    }
    return jsonResponse({ ok: true, exDates: next }, 200, origin);
  } catch (e) {
    return jsonResponse({ ok: false, error: (e as Error).message }, 502, origin);
  }
}

/** POST /api/ticktick/wontdo — close a task as "won't do" (status -1). Backup key required. */
async function handleTaskWontDo(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!env.TICKTICK_ACCESS_TOKEN) return jsonResponse({ ok: false, error: "token_not_configured" }, 503, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  let body: { taskId?: unknown; projectId?: unknown };
  try {
    body = (await request.json()) as { taskId?: unknown; projectId?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  const taskId = typeof body.taskId === "string" ? body.taskId.trim() : "";
  const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
  if (!/^[0-9a-f]{12,40}$/i.test(taskId) || !projectId) return jsonResponse({ ok: false, error: "bad_input" }, 400, origin);
  try {
    // A repeating task is one record per series: setting it to won't do would close the whole series.
    // TickTick's own Won't Do closes just this occurrence and moves the series to its next date, so:
    // complete it (TickTick advances the series and files this occurrence as a done copy), then turn
    // that copy into won't do. A one-off task is simply set to won't do.
    const task = (await ttFetch(env, `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`)) as Record<string, unknown> | null;
    if (!task || !task.repeatFlag) {
      await ttFetch(env, `/task/${encodeURIComponent(taskId)}`, {
        method: "POST",
        body: JSON.stringify({ id: taskId, projectId, status: -1 }),
      });
      return jsonResponse({ ok: true, repeat: false }, 200, origin);
    }
    const before = Date.now();
    await ttFetch(env, `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/complete`, { method: "POST" });
    const fmt = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, ".000+0000");
    const done = ((await ttFetch(env, "/task/completed", {
      method: "POST",
      body: JSON.stringify({ projectIds: [projectId], startDate: fmt(before - 5 * 60_000), endDate: fmt(Date.now() + 60_000) }),
    })) as Array<Record<string, unknown>> | null) || [];
    // The copy of this occurrence: same title in the same list, completed just now (newest first).
    const copy = done
      .filter(t => t && t.status === 2 && t.title === task.title && t.projectId === projectId)
      .sort((a, b) => Date.parse(ttTime(b.completedTime) || "") - Date.parse(ttTime(a.completedTime) || ""))[0];
    if (!copy || typeof copy.id !== "string") return jsonResponse({ ok: true, repeat: true, marked: false }, 200, origin);
    await ttFetch(env, `/task/${encodeURIComponent(copy.id)}`, {
      method: "POST",
      body: JSON.stringify({ id: copy.id, projectId, status: -1 }),
    });
    return jsonResponse({ ok: true, repeat: true, marked: true, copyId: copy.id }, 200, origin);
  } catch (e) {
    return jsonResponse({ ok: false, error: (e as Error).message }, 502, origin);
  }
}

// ---------------------------------------------------------------------------
// Role Hub snapshot: Role Hub (Apps Script, signed-in only) POSTs its Life Hub snapshot
// here whenever it loads; Life Hub GETs it with the backup key.
// ---------------------------------------------------------------------------

const ROLE_KEY = "role-snapshot";
/** Role Hub tasks marked Done on Life Hub, waiting for Role Hub's next check-in */
const ROLE_PENDING_KEY = "role-pending-complete";

async function handleRoleSnapshot(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (request.method === "POST") {
    // Server-to-server from Apps Script (no Origin header); authenticated by the shared key.
    const key = request.headers.get("X-Role-Key") || "";
    if (!env.ROLE_PUSH_KEY || key !== env.ROLE_PUSH_KEY) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    const text = await request.text();
    if (text.length > 500_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    let snap: { source?: unknown; refreshedAt?: unknown; tasks?: unknown };
    try {
      snap = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (snap.source !== "role" || typeof snap.refreshedAt !== "string" || !Array.isArray(snap.tasks)) {
      return jsonResponse({ ok: false, error: "bad_snapshot" }, 400, origin);
    }
    await env.LIFEHUB_STATE.put(ROLE_KEY, text);
    // Hand over tasks finished on Life Hub; Role Hub marks them Done in its sheet.
    const pending = ((await env.LIFEHUB_STATE.get(ROLE_PENDING_KEY, "json")) as unknown[] | null) || [];
    if (pending.length) await env.LIFEHUB_STATE.delete(ROLE_PENDING_KEY);
    return jsonResponse({ ok: true, complete: pending }, 200, origin);
  }

  if (request.method === "GET") {
    if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
    if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    const snap = await env.LIFEHUB_STATE.get(ROLE_KEY, "json");
    return jsonResponse({ ok: true, snapshot: snap }, 200, origin);
  }

  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

async function handleRoleComplete(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  let body: { id?: unknown; action?: unknown };
  try {
    body = (await request.json()) as { id?: unknown; action?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const action = body.action === "star" || body.action === "unstar" ? body.action : "complete";
  if (!/^[\w .|:@&'-]{3,200}$/.test(id)) return jsonResponse({ ok: false, error: "bad_id" }, 400, origin);
  if (action === "complete" && !/^(hubtask|cert|portfolio):/.test(id)) {
    return jsonResponse({ ok: false, error: "not_completable" }, 400, origin);
  }
  // Completions stay plain strings (what Role Hub v38 understands); stars are objects.
  type Pending = string | { id: string; action: string };
  const pending = ((await env.LIFEHUB_STATE.get(ROLE_PENDING_KEY, "json")) as Pending[] | null) || [];
  const entry: Pending = action === "complete" ? id : { id, action };
  // A newer star/unstar for the same item replaces the older one.
  const kept = pending.filter(p => (typeof p === "string" ? p !== id : !(p.id === id && action !== "complete")));
  kept.push(entry);
  pending.length = 0;
  pending.push(...kept);
  await env.LIFEHUB_STATE.put(ROLE_PENDING_KEY, JSON.stringify(pending.slice(-200)));
  return jsonResponse({ ok: true, queued: pending.length }, 200, origin);
}

// ---------------------------------------------------------------------------
// Gmail starred: the "Life Hub Mail Sync" Apps Script POSTs its snapshot every ~10 min
// (X-Mail-Key); Life Hub GETs it with the backup key. Done on Life Hub queues an unstar the
// script applies on its next run (returned in the POST reply) or on the next quick check.
// ---------------------------------------------------------------------------

const GMAIL_KEY = "gmail-snapshot";
const GMAIL_PENDING_KEY = "gmail-pending-unstar";
const GMAIL_CHECK_OFF_KEY = "gmail-check-off";

async function handleGmail(request: Request, env: Env, pathname: string): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (pathname.endsWith("/snapshot") && request.method === "POST") {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    const text = await request.text();
    if (text.length > 500_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    let snap: { source?: unknown; refreshedAt?: unknown; tasks?: unknown };
    try {
      snap = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (snap.source !== "gmail" || typeof snap.refreshedAt !== "string" || !Array.isArray(snap.tasks)) {
      return jsonResponse({ ok: false, error: "bad_snapshot" }, 400, origin);
    }
    await env.LIFEHUB_STATE.put(GMAIL_KEY, text);
    const pending = ((await env.LIFEHUB_STATE.get(GMAIL_PENDING_KEY, "json")) as string[] | null) || [];
    if (pending.length) await env.LIFEHUB_STATE.delete(GMAIL_PENDING_KEY);
    return jsonResponse({ ok: true, unstar: pending }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);

  if (pathname.endsWith("/snapshot") && request.method === "GET") {
    return jsonResponse({ ok: true, snapshot: await env.LIFEHUB_STATE.get(GMAIL_KEY, "json") }, 200, origin);
  }
  // Quick star check: Life Hub asks when it opens or comes back into view. The Mail Sync web app
  // does one Gmail search (and applies any Done-on-Life-Hub unstars first); a changed starred list
  // comes back here, is saved, and goes straight to the browser, so it never waits on a cached read.
  if (pathname.endsWith("/check") && request.method === "POST") {
    if (!env.SYNC_NOW_URL || !env.MAIL_PUSH_KEY) return jsonResponse({ ok: false, error: "not_configured" }, 503, origin);
    if (await env.LIFEHUB_STATE.get(GMAIL_CHECK_OFF_KEY)) return jsonResponse({ ok: false, error: "script_not_updated" }, 501, origin);
    const pending = ((await env.LIFEHUB_STATE.get(GMAIL_PENDING_KEY, "json")) as string[] | null) || [];
    let reply: { ok?: boolean; changed?: boolean; unstarred?: unknown; snapshot?: unknown; error?: string };
    try {
      reply = (await callMailSync(env, { action: "starCheck", unstar: pending })) as typeof reply;
    } catch (err) {
      return jsonResponse({ ok: false, error: `check_failed: ${String(err).slice(0, 120)}` }, 502, origin);
    }
    if (reply.ok !== true) return jsonResponse({ ok: false, error: reply.error || "check_failed" }, 502, origin);
    if (typeof reply.changed !== "boolean") {
      // An older Mail Sync without starCheck ran its full sync instead: stop asking for an hour.
      await env.LIFEHUB_STATE.put(GMAIL_CHECK_OFF_KEY, "1", { expirationTtl: 3600 });
      return jsonResponse({ ok: false, error: "script_not_updated" }, 501, origin);
    }
    const handled = Array.isArray(reply.unstarred) ? reply.unstarred.filter((id): id is string => typeof id === "string") : [];
    if (handled.length) {
      // Re-read so an unstar queued during the check isn't lost.
      const now = ((await env.LIFEHUB_STATE.get(GMAIL_PENDING_KEY, "json")) as string[] | null) || [];
      const left = now.filter(id => !handled.includes(id));
      if (left.length) await env.LIFEHUB_STATE.put(GMAIL_PENDING_KEY, JSON.stringify(left));
      else await env.LIFEHUB_STATE.delete(GMAIL_PENDING_KEY);
    }
    const snap = reply.snapshot as { source?: unknown; refreshedAt?: unknown; tasks?: unknown } | undefined;
    if (reply.changed && snap && snap.source === "gmail" && typeof snap.refreshedAt === "string" && Array.isArray(snap.tasks)) {
      await env.LIFEHUB_STATE.put(GMAIL_KEY, JSON.stringify(snap));
      return jsonResponse({ ok: true, changed: true, snapshot: snap }, 200, origin);
    }
    return jsonResponse({ ok: true, changed: false }, 200, origin);
  }
  if (pathname.endsWith("/unstar") && request.method === "POST") {
    let body: { id?: unknown };
    try {
      body = (await request.json()) as { id?: unknown };
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!/^[0-9a-f]{8,32}$/i.test(id)) return jsonResponse({ ok: false, error: "bad_id" }, 400, origin);
    const pending = ((await env.LIFEHUB_STATE.get(GMAIL_PENDING_KEY, "json")) as string[] | null) || [];
    if (!pending.includes(id)) pending.push(id);
    await env.LIFEHUB_STATE.put(GMAIL_PENDING_KEY, JSON.stringify(pending.slice(-200)));
    return jsonResponse({ ok: true }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "not_found" }, 404, origin);
}

// ---------------------------------------------------------------------------
// Radall Finances "Task List": the same Mail Sync Apps Script reads the Sheet and POSTs a
// snapshot (X-Mail-Key) on each 10-minute run; Life Hub GETs it with the backup key.
// ---------------------------------------------------------------------------

const RADALL_KEY = "radall-snapshot";

async function handleRadall(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (request.method === "POST") {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    const text = await request.text();
    if (text.length > 200_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    let snap: { source?: unknown; refreshedAt?: unknown; tasks?: unknown };
    try {
      snap = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (snap.source !== "radall" || typeof snap.refreshedAt !== "string" || !Array.isArray(snap.tasks)) {
      return jsonResponse({ ok: false, error: "bad_snapshot" }, 400, origin);
    }
    await env.LIFEHUB_STATE.put(RADALL_KEY, text);
    return jsonResponse({ ok: true }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (request.method === "GET") {
    return jsonResponse({ ok: true, snapshot: await env.LIFEHUB_STATE.get(RADALL_KEY, "json") }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

// ---------------------------------------------------------------------------
// Schedule: the "Life Hub Schedule" Apps Script reads Google Calendar (next ~6 weeks) and the
// Finances sheet's "Bills" tab every 10 min and POSTs one snapshot (X-Mail-Key). Life Hub GETs it
// with the backup key, so calendar and bill details never sit in the public Pages files.
// ---------------------------------------------------------------------------

const SCHEDULE_KEY = "schedule-snapshot";

async function handleSchedule(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (request.method === "POST") {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    const text = await request.text();
    if (text.length > 1_500_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    let snap: { source?: unknown; refreshedAt?: unknown; events?: unknown; bills?: unknown };
    try {
      snap = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (snap.source !== "schedule" || typeof snap.refreshedAt !== "string" || !Array.isArray(snap.events) || !Array.isArray(snap.bills)) {
      return jsonResponse({ ok: false, error: "bad_snapshot" }, 400, origin);
    }
    await env.LIFEHUB_STATE.put(SCHEDULE_KEY, text);
    return jsonResponse({ ok: true, events: snap.events.length, bills: snap.bills.length }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (request.method === "GET") {
    return jsonResponse({ ok: true, snapshot: await env.LIFEHUB_STATE.get(SCHEDULE_KEY, "json") }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

// ---------------------------------------------------------------------------
// Money: the Mail Sync Apps Script (LifeHubMoney.gs) pushes the Radall sheet's money tabs as shown
// (values, crossed-out cells, formulas, merges) every 10 min. Life Hub reads them with the backup
// key and parses them itself. Edits from the Money page go back through the script (same key
// check), which writes the sheet and returns a fresh snapshot.
// ---------------------------------------------------------------------------

const MONEY_KEY = "money-snapshot";

async function handleMoney(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (request.method === "POST" && request.headers.get("X-Mail-Key") !== null) {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    const text = await request.text();
    if (text.length > 2_000_000) return jsonResponse({ ok: false, error: "too_large" }, 413, origin);
    let snap: { source?: unknown; refreshedAt?: unknown; tabs?: unknown };
    try {
      snap = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (snap.source !== "money" || typeof snap.refreshedAt !== "string" || !snap.tabs || typeof snap.tabs !== "object") {
      return jsonResponse({ ok: false, error: "bad_snapshot" }, 400, origin);
    }
    await env.LIFEHUB_STATE.put(MONEY_KEY, text);
    return jsonResponse({ ok: true }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (request.method === "GET") {
    return jsonResponse({ ok: true, snapshot: await env.LIFEHUB_STATE.get(MONEY_KEY, "json") }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

// ---------------------------------------------------------------------------
// Debt file: credit collections, liabilities and tickets, each with its own story. The file itself
// (amounts, letters, owners) lives only in KV (written with wrangler, never in this public repo);
// Randy's marks (paid / disputed / gone + a note) are written from the page.
// ---------------------------------------------------------------------------

const DEBT_FILE_KEY = "debt-file";
const DEBT_MARKS_KEY = "debt-marks";


/** GET /api/track?nums=a,b → live package status from Track123 (carrier auto-detected).
 *  A number is registered once (that's what uses quota); the registered set lives in KV so later refreshes only query. */
const TRACK_STATUS: Record<string, string> = {
  /* INIT / NO_RECORD = Track123 has no carrier data yet: leave the status alone */ INFO_RECEIVED: "shipped", IN_TRANSIT: "transit", WAITING_DELIVERY: "out",
  DELIVERY_FAILED: "problem", ABNORMAL: "problem", DELIVERED: "delivered", EXPIRED: "problem",
};
const TRACK123_REGISTERED_KEY = "track123-registered-v2";
type T123Event = { address?: string; eventTime?: string; eventDetail?: string };
type T123Item = {
  trackNo?: string; transitStatus?: string; transitSubStatus?: string; expectedDelivery?: string; deliveredTime?: string;
  localLogisticsInfo?: { courierNameEN?: string; courierCode?: string; trackingDetails?: T123Event[] };
};
const isoDay = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined);
async function handleTrack(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  const params = new URL(request.url).searchParams;
  const allNums = [...new Set((params.get("nums") || "").split(",").map((n) => n.replace(/\s+/g, "")).filter(Boolean))].slice(0, 40);
  if (!allNums.length) return jsonResponse({ ok: true, items: [] }, 200, origin);
  // USPS / FedEx / UPS APIs first (only carriers whose secrets are set); Track123 gets what's left.
  const direct = await trackDirect(env, allNums, params.get("force") === "1");
  const debugOn = params.get("debug") === "1";
  if (!direct.rest.length || !env.TRACK123_KEY) {
    if (!direct.used.length && !env.TRACK123_KEY) return jsonResponse({ ok: false, error: "no_tracking_key" }, 200, origin);
    return jsonResponse({ ok: true, items: direct.items, ...(debugOn ? { debug: { carriers: direct.raw, untracked: direct.rest } } : {}) }, 200, origin);
  }
  const nums = direct.rest;
  const lastRaw: Record<string, string> = {};
  const call = async (path: string, body: unknown) => {
    const r = await fetch(`https://api.track123.com/gateway/open-api/tk/v2.1/track/${path}`, {
      method: "POST",
      headers: { "Track123-Api-Secret": env.TRACK123_KEY!, accept: "application/json", "Content-Type": "application/json", "User-Agent": "frontier-life-hub/1.0" },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    lastRaw[path] = `${r.status} ${text.slice(0, 900)}`;
    if (!r.ok) return {};
    return (JSON.parse(text || "{}") as unknown) as { code?: string; msg?: string; data?: { accepted?: unknown; rejected?: Array<{ trackNo?: string; error?: { code?: string; msg?: string } }> } };
  };
  // Register only numbers we haven't registered before (each new number = 1 quota).
  const registered = new Set(((await env.LIFEHUB_STATE.get(TRACK123_REGISTERED_KEY, "json")) || []) as string[]);
  const fresh = nums.filter((n) => !registered.has(n));
  let quotaOut = false;
  if (fresh.length) {
    const reg = await call("import", fresh.map((trackNo) => ({ trackNo })));
    const regOk = !!reg.data; // whole call failed (bad key, wrong URL): register nothing, retry next time
    const rejected = new Map((reg.data?.rejected || []).map((x) => [String(x.trackNo || ""), `${x.error?.code || ""} ${x.error?.msg || ""}`]));
    for (const n of fresh) {
      const why = rejected.get(n);
      if (!regOk) continue;
      if (!why || /exist|duplicate|repeat/i.test(why)) registered.add(n);
      else if (/quota|balance|insufficient/i.test(why)) quotaOut = true;
    }
    await env.LIFEHUB_STATE.put(TRACK123_REGISTERED_KEY, JSON.stringify([...registered].slice(-500)));
  }
  const regNums = nums.filter((n) => registered.has(n));
  let q = await call("query", { trackNos: regNums });
  let content = ((q.data?.accepted as { content?: T123Item[] } | undefined)?.content || []) as T123Item[];
  // Retrack: ask Track123 to re-pull from the carrier now (free; once per number per 6 h — extra calls are just rejected).
  const stale = content.filter((t) => t.trackNo && t.transitStatus !== "DELIVERED");
  if (stale.length) {
    await Promise.all(stale.map((t) => call("refresh", { trackNo: t.trackNo, courierCode: t.localLogisticsInfo?.courierCode || "usps" }).catch(() => ({}))));
    q = await call("query", { trackNos: regNums });
    content = ((q.data?.accepted as { content?: T123Item[] } | undefined)?.content || content) as T123Item[];
  }
  const items = content.map((t) => {
    const ev = t.localLogisticsInfo?.trackingDetails?.[0]; // newest first
    const day = isoDay(ev?.eventTime);
    let status = TRACK_STATUS[t.transitStatus || ""] || undefined;
    if (t.transitStatus === "WAITING_DELIVERY" && /pick/i.test(`${t.transitSubStatus || ""} ${ev?.eventDetail || ""}`)) status = "pickup";
    return {
      number: String(t.trackNo || ""),
      status,
      eta: status === "delivered" ? isoDay(t.deliveredTime) || day : isoDay(t.expectedDelivery),
      last: ev ? [ev.eventDetail, ev.address, day].filter(Boolean).join(" · ") : undefined,
      carrier: t.localLogisticsInfo?.courierNameEN || undefined,
    };
  });
  const debug = debugOn ? { debug: { raw: lastRaw, carriers: direct.raw, registered: nums.map((n) => registered.has(n)) } } : {};
  const all: TrackItem[] = [...direct.items, ...items.map((i) => ({ ...i, via: "Track123" }))];
  return jsonResponse({ ok: true, items: all, ...(quotaOut ? { note: "quota_used_up" } : {}), ...debug }, 200, origin);
}

async function handleDebts(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  const marks = ((await env.LIFEHUB_STATE.get(DEBT_MARKS_KEY, "json")) || {}) as Record<string, unknown>;
  if (request.method === "GET") {
    return jsonResponse({ ok: true, file: await env.LIFEHUB_STATE.get(DEBT_FILE_KEY, "json"), marks }, 200, origin);
  }
  if (request.method === "POST") {
    let body: { id?: unknown; mark?: unknown };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    if (typeof body.id !== "string" || body.id.length > 80) return jsonResponse({ ok: false, error: "bad_id" }, 400, origin);
    const m = body.mark as { status?: unknown; note?: unknown } | null;
    if (m === null) delete marks[body.id];
    else if (m && typeof m === "object" && typeof m.status === "string" && m.status.length <= 20 && (m.note === undefined || (typeof m.note === "string" && m.note.length <= 2000))) {
      marks[body.id] = { status: m.status, note: m.note || "", at: new Date().toISOString() };
    } else return jsonResponse({ ok: false, error: "bad_mark" }, 400, origin);
    await env.LIFEHUB_STATE.put(DEBT_MARKS_KEY, JSON.stringify(marks));
    return jsonResponse({ ok: true, marks }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

async function handleMoneyEdit(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (!env.SYNC_NOW_URL || !env.MAIL_PUSH_KEY) return jsonResponse({ ok: false, error: "not_configured" }, 503, origin);
  let edits: unknown;
  try {
    edits = ((await request.json()) as { edits?: unknown }).edits;
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
  }
  if (!Array.isArray(edits) || !edits.length || edits.length > 20) return jsonResponse({ ok: false, error: "bad_edits" }, 400, origin);
  try {
    const reply = await callMailSync(env, { action: "moneyEdit", edits });
    const snapshot = reply.snapshot as { source?: string } | undefined;
    if (snapshot && snapshot.source === "money") await env.LIFEHUB_STATE.put(MONEY_KEY, JSON.stringify(snapshot));
    return jsonResponse({ ok: reply.ok === true, results: reply.results, error: reply.error, snapshot }, reply.ok ? 200 : 502, origin);
  } catch (err) {
    return jsonResponse({ ok: false, error: `edit_failed: ${String(err).slice(0, 120)}` }, 502, origin);
  }
}

/** POST to the Mail Sync web app (key in the body) and read its 302'd reply. */
async function callMailSync(env: Env, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  let res = await fetch(env.SYNC_NOW_URL as string, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: env.MAIL_PUSH_KEY, ...body }),
    redirect: "manual",
  });
  const next = res.headers.get("Location");
  if (res.status >= 300 && res.status < 400 && next) res = await fetch(next);
  return (await res.json()) as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Packages from shipping email: the Mail Sync Apps Script (LifeHubPackages.gs) reads carrier/store
// mail every 10 minutes and POSTs what it found (X-Mail-Key). The findings are kept in their own KV
// entry (only this route writes it) and folded into the synced packages whenever /api/state is read
// or written — so a device saving a slightly stale copy can never wipe an email update.
// A package matches by tracking number, or by order number for one logged before it had tracking.
// Status only moves forward. GET (backup key) lists findings that match no package, for the routine.
// ---------------------------------------------------------------------------

const PKG_MAIL_KEY = "packages-mail";
type MailPkg = { tracking?: string; order?: string; carrier?: string; status?: string; eta?: string; last?: string; eventAt?: string; subject?: string; seenAt: string };
type PkgRow = Record<string, unknown> & { at: string };
const str = (v: unknown, max = 160) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const mailKeyOf = (u: MailPkg) => u.tracking || `order:${u.order}`;

function mailHits(pkgs: Record<string, PkgRow>, u: MailPkg): PkgRow[] {
  const live = Object.values(pkgs).filter((p) => p && !p.gone);
  if (u.tracking) {
    const byNum = live.filter((p) => normTracking(p.tracking) === u.tracking);
    if (byNum.length) return byNum;
  }
  const order = u.order;
  if (!order) return [];
  return live.filter((p) => !p.tracking && [p.name, p.note, p.from].some((f) => typeof f === "string" && f.includes(order)));
}

/** Fold email findings into the packages section in place; true when anything changed. */
function applyMailPackages(packages: Record<string, PkgRow>, mail: Record<string, MailPkg> | null): boolean {
  if (!mail) return false;
  const now = new Date().toISOString();
  let changed = false;
  for (const u of Object.values(mail)) {
    const sig = `${mailKeyOf(u)}|${u.status || ""}|${u.eventAt || u.seenAt}`;
    for (const p of mailHits(packages, u)) {
      if (p.mailSig === sig) continue;
      const next: Record<string, unknown> = { ...p };
      const forward = u.status ? statusMovesForward(p.status as string | undefined, u.status) : false;
      if (forward) {
        next.status = u.status;
        if (u.last) next.last = u.last;
        if (u.eta) next.eta = u.eta;
      } else if (!u.status && u.eta && !p.eta) next.eta = u.eta;
      if (u.tracking && !p.tracking) next.tracking = u.tracking;
      if (u.carrier && !p.carrier) next.carrier = u.carrier;
      if (!["status", "last", "eta", "tracking", "carrier"].some((k) => next[k] !== p[k])) continue;
      next.mailSig = sig;
      next.checkedAt = now;
      next.at = now;
      packages[p.id as string] = next as PkgRow;
      changed = true;
    }
  }
  return changed;
}

const loadMailPackages = async (env: Env) => (await env.LIFEHUB_STATE.get(PKG_MAIL_KEY, "json")) as Record<string, MailPkg> | null;

async function handlePackagesMail(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

  if (request.method === "POST") {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    let raw: Array<Record<string, unknown>>;
    try {
      const body = (await request.json()) as { updates?: unknown };
      raw = Array.isArray(body.updates) ? (body.updates as Array<Record<string, unknown>>).slice(0, 100) : [];
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    const now = new Date().toISOString();
    const mail = (await loadMailPackages(env)) || {};
    let stored = 0;
    for (const r of raw) {
      const eta = typeof r.eta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.eta) ? r.eta : undefined;
      const u: MailPkg = { tracking: normTracking(r.tracking) || undefined, order: str(r.order, 40), carrier: str(r.carrier, 30), status: isPkgStatus(r.status) ? r.status : undefined, eta, last: str(r.last), eventAt: str(r.eventAt, 40), subject: str(r.subject), seenAt: now };
      if (!u.tracking && !u.order) continue;
      const k = mailKeyOf(u);
      const prev = mail[k];
      if (prev && prev.status && u.status && !statusMovesForward(prev.status, u.status)) continue;
      mail[k] = Object.fromEntries(Object.entries({ ...prev, ...u, eta: u.eta || prev?.eta }).filter(([, v]) => v)) as MailPkg;
      stored++;
    }
    // Keep three weeks of findings (max 120).
    const cutoff = new Date(Date.now() - 21 * 864e5).toISOString();
    const kept = Object.entries(mail).filter(([, u]) => (u.eventAt || u.seenAt) >= cutoff).slice(-120);
    await env.LIFEHUB_STATE.put(PKG_MAIL_KEY, JSON.stringify(Object.fromEntries(kept)));
    return jsonResponse({ ok: true, stored, kept: kept.length }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (request.method === "GET") {
    const mail = (await loadMailPackages(env)) || {};
    const state = normalizeState(await env.LIFEHUB_STATE.get(STATE_KEY, "json"));
    const pkgs = state.packages as Record<string, PkgRow>;
    const unmatched = Object.values(mail).filter((u) => !mailHits(pkgs, u).length);
    return jsonResponse({ ok: true, unmatched, all: Object.values(mail) }, 200, origin);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
}

// ---------------------------------------------------------------------------
// Money emails: the Mail Sync Apps Script (LifeHubMoneyMail.gs) POSTs bill, payment and debt emails as
// they arrive (X-Mail-Key): id, thread, sender, subject and time only. Money Watch's watcher on the Mac
// GETs them with the backup key. Kept 7 days in their own KV entry; written only when an email is new.
// ---------------------------------------------------------------------------

const MONEY_MAIL_KEY = "money-mail";

async function handleMoneyMail(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  const load = async () => ((await env.LIFEHUB_STATE.get(MONEY_MAIL_KEY, "json")) as MoneyMail[] | null) || [];

  if (request.method === "POST") {
    if (!env.MAIL_PUSH_KEY || request.headers.get("X-Mail-Key") !== env.MAIL_PUSH_KEY) {
      return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
    }
    let raw: unknown[];
    try {
      const body = (await request.json()) as { messages?: unknown } | null;
      if (!Array.isArray(body?.messages)) return jsonResponse({ ok: false, error: "bad_messages" }, 400, origin);
      raw = body.messages.slice(0, 500);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400, origin);
    }
    const { list, added } = mergeMoneyMail(await load(), raw, new Date());
    if (added) await env.LIFEHUB_STATE.put(MONEY_MAIL_KEY, JSON.stringify(list));
    return jsonResponse({ ok: true, added, kept: list.length }, 200, origin);
  }

  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (request.method !== "GET") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  return jsonResponse({ ok: true, messages: recentMoneyMail(await load(), new Date()) }, 200, origin);
}

// ---------------------------------------------------------------------------
// Sync now: Life Hub's Refresh button asks the Mail Sync Apps Script (web app, runs as Randy)
// to push Gmail, Radall and Schedule right away instead of waiting for its 10-minute trigger.
// The script answers POST with a 302 to its output, which is read with a GET.
// ---------------------------------------------------------------------------

async function handleSyncNow(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (origin && !CORS_ALLOW_ORIGINS.has(origin)) return jsonResponse({ ok: false, error: "cors_denied" }, 403, origin);
  if (request.method !== "POST") return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (!(await syncKeyAllowed(request, env))) return jsonResponse({ ok: false, error: "wrong_key" }, 401, origin);
  if (!env.SYNC_NOW_URL || !env.MAIL_PUSH_KEY) return jsonResponse({ ok: false, error: "not_configured" }, 503, origin);
  try {
    const reply = (await callMailSync(env, {})) as { ok?: boolean; result?: string; error?: string };
    return jsonResponse({ ok: reply.ok === true, result: reply.result, error: reply.error }, reply.ok ? 200 : 502, origin);
  } catch (err) {
    return jsonResponse({ ok: false, error: `sync_failed: ${String(err).slice(0, 120)}` }, 502, origin);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/ticktick/complete") {
      return handleTickTickComplete(request, env);
    }

    if (pathname === "/api/ticktick/done") {
      return handleTickTickDone(request, env);
    }

    if (pathname === "/api/flow/ticktick/catalog") return handleFlowCatalog(request, env);
    if (pathname === "/api/flow/ticktick/apply") return handleFlowApply(request, env);

    if (pathname === "/api/ticktick/open") {
      return handleTickTickOpen(request, env);
    }

    if (pathname === "/api/ticktick/wontdo") return handleTaskWontDo(request, env);

    if (pathname === "/api/ticktick/habit-skip") return handleHabitSkip(request, env);
    if (pathname === "/api/ticktick/habit-count") return handleHabitCount(request, env);

    if (pathname === "/api/ticktick/habit-checkin") {
      return handleHabitCheckin(request, env);
    }

    if (pathname === "/api/gmail/snapshot" || pathname === "/api/gmail/unstar" || pathname === "/api/gmail/check") {
      return handleGmail(request, env, pathname);
    }

    if (pathname === "/api/radall/snapshot") {
      return handleRadall(request, env);
    }

    if (pathname === "/api/schedule/snapshot") {
      return handleSchedule(request, env);
    }

    if (pathname === "/api/money/snapshot") {
      return handleMoney(request, env);
    }

    if (pathname === "/api/money/edit") {
      return handleMoneyEdit(request, env);
    }

    if (pathname === "/api/debts") {
      return handleDebts(request, env);
    }

    if (pathname === "/api/track") return handleTrack(request, env);
    if (pathname === "/api/packages/mail") return handlePackagesMail(request, env);
    if (pathname === "/api/money-mail") return handleMoneyMail(request, env);

    if (pathname === "/api/sync/now") {
      return handleSyncNow(request, env);
    }

    if (pathname === "/api/role/complete") {
      return handleRoleComplete(request, env);
    }

    if (pathname === "/api/role/snapshot") {
      return handleRoleSnapshot(request, env);
    }

    if (pathname === "/api/brief") {
      return handleBrief(request, env);
    }

    if (pathname === "/api/files" || pathname.startsWith("/api/files/")) {
      return handleFiles(request, env, pathname);
    }

    if (pathname === "/api/login" || pathname === "/api/login/set") return handleLogin(request, env, pathname);

    if (pathname === "/api/state") {
      return handleState(request, env);
    }

    if (pathname === "/api/venture-lists") return handleVentureLists(request, env);

    if (
      publicAppAssets.has(pathname) &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return env.ASSETS.fetch(request);
    }

    // run_worker_first routes CSS, JS, fonts and images through this worker;
    // serve those files directly from the static assets store.
    if (isFilePath(pathname) && (request.method === "GET" || request.method === "HEAD")) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
    }

    // Page loads on the retired copy hand their saved data to GitHub Pages.
    if (request.method === "GET" && (request.headers.get("Accept") || "").includes("text/html")) {
      return handoffPage(env.PAGES_URL || DEFAULT_PAGES_URL);
    }

    return handler.fetch(request, env, ctx);
  },
};
