import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const COOKIE = "nxs";
// The sign-in that waits for an email link: the PKCE verifier, kept only for the callback address.
const PENDING = "nxv";
const PENDING_PATH = "/api/auth/callback";
const PENDING_SECONDS = 600;
const SESSION_SECONDS = 30 * 86400;
const MAX_COOKIE_VALUE = 3800;
const REFRESH_WINDOW = 30;
const CHECK_MS = 30000;

const TIMEOUT_MS = 5000;
const MAX_BODY = 1000000;

// --- Which addresses the server may connect to -----------------------------------------------
const v4ToInt = (ip) => ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
const RANGES_V4 = [
  ["0.0.0.0", 8, "forbidden"],
  ["10.0.0.0", 8, "private"],
  ["100.100.100.200", 32, "forbidden"],
  ["100.64.0.0", 10, "private"],
  ["127.0.0.0", 8, "private"],
  ["169.254.0.0", 16, "forbidden"],
  ["172.16.0.0", 12, "private"],
  ["192.0.0.0", 24, "forbidden"],
  ["192.0.2.0", 24, "forbidden"],
  ["192.88.99.0", 24, "forbidden"],
  ["192.168.0.0", 16, "private"],
  ["198.18.0.0", 15, "forbidden"],
  ["198.51.100.0", 24, "forbidden"],
  ["203.0.113.0", 24, "forbidden"],
  ["224.0.0.0", 4, "forbidden"],
  ["240.0.0.0", 4, "forbidden"]
].map(([ip, bits, verdict]) => [v4ToInt(ip), bits, verdict]);

function classifyV4(ip) {
  const value = v4ToInt(ip);
  for (const [base, bits, verdict] of RANGES_V4) {
    const size = 2 ** (32 - bits);
    if (value >= base && value < base + size) return verdict;
  }
  return "public";
}

function v6Groups(ip) {
  let text = ip.toLowerCase().split("%")[0] ?? "";
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1]) {
    const v4 = v4ToInt(dotted[1]);
    text = text.slice(0, -dotted[1].length) + (v4 >>> 16).toString(16) + ":" + (v4 & 0xffff).toString(16);
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const fill = tail === undefined ? [] : new Array(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].map((g) => parseInt(g, 16));
}

const v4FromGroups = (hi, lo) => (hi >> 8) + "." + (hi & 0xff) + "." + (lo >> 8) + "." + (lo & 0xff);

function classifyV6(ip) {
  const g = v6Groups(ip);
  const [a = 0, b = 0] = g;
  const zeroUntil = (n) => g.slice(0, n).every((x) => x === 0);
  if (zeroUntil(8)) return "forbidden";
  if (zeroUntil(7) && g[7] === 1) return "private";
  if (zeroUntil(5) && (g[5] === 0xffff || g[5] === 0)) return classifyV4(v4FromGroups(g[6] ?? 0, g[7] ?? 0));
  if (a === 0x64 && b === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return classifyV4(v4FromGroups(g[6] ?? 0, g[7] ?? 0));
  if (a === 0x2002) return classifyV4(v4FromGroups(b, g[2] ?? 0));
  if (a === 0xfd00 && b === 0x0ec2 && g[7] === 0x254) return "forbidden";
  if ((a & 0xfe00) === 0xfc00) return "private";
  if ((a & 0xffc0) === 0xfe80) return "forbidden";
  if ((a & 0xff00) === 0xff00) return "forbidden";
  if (a === 0x2001 && b === 0x0db8) return "forbidden";
  if (a === 0x0100 && g.slice(1, 4).every((x) => x === 0)) return "forbidden";
  return "public";
}

/** Classifies an IP address. Anything that is not a valid IP is forbidden. */
export function classifyAddress(ip) {
  const family = isIP(ip.split("%")[0] ?? "");
  if (family === 4) return classifyV4(ip);
  if (family === 6) return classifyV6(ip);
  return "forbidden";
}

const privateAllowed = () => process.env.ALLOW_PRIVATE_CONNECTOR_HOSTS === "true";

async function readCapped(response, what, max = MAX_BODY) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("The " + what + " service sent too much data.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * One request to a service whose address was fixed at build time: the address must keep its origin,
 * every address it resolves to must be allowed, and there are no redirects, a time limit and a size cap.
 */
export async function guardedFetch(url, origin, init, what, max = MAX_BODY) {
  if (url.origin !== origin) throw new Error("The " + what + " address changed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);
  if (addresses.length === 0) throw new Error("The " + what + " host has no address.");
  for (const address of addresses) {
    const verdict = classifyAddress(address);
    if (verdict !== "public" && !(verdict === "private" && privateAllowed()))
      throw new Error("The " + what + " host is not allowed.");
  }
  const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  return { status: response.status, text: await readCapped(response, what, max), headers: response.headers };
}


import { createHmac as captchaHmac, randomBytes as captchaRandom, timingSafeEqual as captchaEqual } from "node:crypto";
import { readFileSync as captchaRead } from "node:fs";

// --- Captcha ---------------------------------------------------------------------------------
const CAPTCHA_PASS_SECONDS = 300;
const CAPTCHA_VERIFY = {
  turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
  recaptcha: "https://www.google.com/recaptcha/api/siteverify"
};
const CAPTCHA_SECRET_ENV = { turnstile: "TURNSTILE_SECRET_KEY", recaptcha: "RECAPTCHA_SECRET_KEY" };
const captchaFresh = captchaRandom(32);

// The key passes are signed with: derived from the session secret, else one made when the server starts.
let captchaKeyCache = null;
function captchaKey() {
  if (captchaKeyCache) return captchaKeyCache;
  let secret = (process.env.SESSION_SECRET ?? "").trim();
  if (!secret) {
    try {
      secret = captchaRead(".session-secret", "utf8").trim();
    } catch {
      secret = "";
    }
  }
  captchaKeyCache = captchaHmac("sha256", secret.length >= 32 ? secret : captchaFresh).update("captcha-pass").digest();
  return captchaKeyCache;
}
const captchaSign = (id, visitor, exp) => captchaHmac("sha256", captchaKey()).update(id + "|" + visitor + "|" + exp).digest("base64url");
function captchaPass(id, visitor) {
  const exp = Math.floor(Date.now() / 1000) + CAPTCHA_PASS_SECONDS;
  return exp + "." + captchaSign(id, visitor, exp);
}
function captchaPassGood(pass, id, visitor) {
  const [expText = "", signature = ""] = String(pass).split(".");
  const exp = Number(expText);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = Buffer.from(captchaSign(id, visitor, exp));
  const given = Buffer.from(signature);
  return given.length === expected.length && captchaEqual(given, expected);
}

async function captchaAsk(provider, secret, token, remoteIp) {
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);
  try {
    const response = await fetch(CAPTCHA_VERIFY[provider], { method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > 20000) return null;
    const parsed = JSON.parse(text);
    return parsed !== null && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

const captchaText = (value, max) => (typeof value === "string" && value.length <= max ? value : undefined);
/** The proofs a request carries, cut down to what the check reads (an odd shape reads as no proof). */
function captchaProofs(value) {
  if (!Array.isArray(value) || value.length > 20) return [];
  const out = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) continue;
    const id = captchaText(raw.id, 64);
    if (!id) continue;
    out.push({
      id,
      token: captchaText(raw.token, 4096),
      pass: captchaText(raw.pass, 600),
      trap: captchaText(raw.trap, 2000),
      elapsedMs: Number.isInteger(raw.elapsedMs) && raw.elapsedMs >= 0 ? raw.elapsedMs : undefined
    });
  }
  return out;
}

/**
 * Decides whether a step with this guard may run. Every refusal is a fixed sentence (never the reason a token was bad).
 * Returns { ok: true, passed? } or { ok: false, message }.
 */
async function captchaGate(guard, body, visitor) {
  if (!guard) return { ok: true };
  const refuse = (message) => ({ ok: false, message });
  if (guard.required) return refuse("This site asks for a Captcha here. Put the Captcha in the same Form as the button.");
  const proof = captchaProofs(body.captcha).find((p) => p.id === guard.id);
  if (!proof) return refuse("Complete the captcha first.");
  if (guard.provider === "honeypot") {
    if (proof.trap === undefined || proof.trap !== "") return refuse("This request was refused.");
    const needed = (guard.minSeconds ?? 0) * 1000;
    if (needed > 0 && (proof.elapsedMs === undefined || proof.elapsedMs < needed)) return refuse("This request was refused. Please try again.");
    return { ok: true };
  }
  if (proof.pass && captchaPassGood(proof.pass, guard.id, visitor)) return { ok: true };
  if (!proof.token) return refuse("Complete the captcha first.");
  const secret = (process.env[CAPTCHA_SECRET_ENV[guard.provider]] ?? "").trim();
  if (!secret) return refuse("The captcha is not set up for this site yet.");
  const answer = await captchaAsk(guard.provider, secret, proof.token, visitor);
  if (!answer) return refuse("The captcha could not be checked. Try again in a moment.");
  if (answer.success !== true) return refuse("The captcha was not passed. Try again.");
  if (guard.provider === "recaptcha" && guard.version === "v3") {
    if (typeof answer.score !== "number" || answer.score < (guard.threshold ?? 0.5)) return refuse("The captcha was not passed. Try again.");
    if (answer.action !== (guard.action || "submit")) return refuse("The captcha was not passed. Try again.");
  }
  return { ok: true, passed: { id: guard.id, pass: captchaPass(guard.id, visitor) } };
}


// --- Settings --------------------------------------------------------------------------------
const warned = new Set();
let lastProblem = "";
function problem(message) {
  lastProblem = message;
  if (!warned.has(message)) {
    warned.add(message);
    console.error("Sign-in is not set up: " + message);
  }
  return null;
}

// The session secret: the environment's, else the one the image made when it was built.
function secretOf() {
  const given = process.env.SESSION_SECRET ?? "";
  if (given) return given;
  try {
    return readFileSync(".session-secret", "utf8").trim();
  } catch {
    return "";
  }
}

function settings() {
  const raw = (process.env.SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  const secret = secretOf();
  if (!raw) return problem("SUPABASE_URL is not set.");
  if (!key) return problem("SUPABASE_ANON_KEY is not set.");
  if (secret.length < 32) return problem("SESSION_SECRET is not set or is shorter than 32 characters.");
  let url;
  try {
    url = new URL(raw);
  } catch {
    return problem("SUPABASE_URL is not a web address.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password)
    return problem("SUPABASE_URL must be a plain http or https address.");
  return { base: url.origin + url.pathname.replace(/\/+$/, ""), origin: url.origin, key, secret };
}

/**
 * The one address the service sends visitors back to. It comes from SITE_URL, never from a request
 * header, so a forged Host header cannot point a reset email at another site. Origin only.
 */
function callbackUrl() {
  const raw = (process.env.SITE_URL ?? "").trim();
  if (!raw) return problem("SITE_URL is required for sign-in steps that send an email link.");
  let url;
  try {
    url = new URL(raw);
  } catch {
    return problem("SITE_URL is not a web address.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password)
    return problem("SITE_URL must be a plain http or https address.");
  return url.origin + PENDING_PATH;
}

// --- The sealed session cookie ---------------------------------------------------------------
const keyOf = (secret) => createHash("sha256").update("session:" + secret).digest();
const bytes = (text) => Buffer.from(text, "base64url");

// A sealed value is bound to its purpose (the cookie name), so one cookie cannot stand in for another.
function seal(secret, purpose, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function unseal(secret, purpose, value) {
  try {
    const all = bytes(value);
    if (all.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), all.subarray(0, 12));
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(all.subarray(12, 28));
    const text = Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString("utf8");
    const raw = JSON.parse(text);
    return typeof raw === "object" && raw !== null ? raw : null;
  } catch {
    return null;
  }
}

export const sealSession = (secret, session) => seal(secret, COOKIE, session);

export function openSession(secret, value) {
  const raw = unseal(secret, COOKIE, value);
  if (!raw) return null;
  const { a, r, e } = raw;
  return typeof a === "string" && typeof r === "string" && typeof e === "number" && a && r
    ? { a, r, e }
    : null;
}

function cookiesOf(headers) {
  const out = Object.create(null);
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at <= 0) continue;
    const name = part.slice(0, at).trim();
    if (!(name in out)) out[name] = part.slice(at + 1).trim();
  }
  return out;
}

const secureRequest = (request) =>
  request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
  new URL(request.url).protocol === "https:";

function cookieLine(value, maxAge, secure) {
  return [COOKIE + "=" + value, "Path=/", "Max-Age=" + maxAge, "HttpOnly", "SameSite=Lax", ...(secure ? ["Secure"] : [])].join("; ");
}

// Lax, not Strict: the visitor arrives from their email program, which the browser treats as another site.
const pendingLine = (value, maxAge, secure) =>
  [PENDING + "=" + value, "Path=" + PENDING_PATH, "Max-Age=" + maxAge, "HttpOnly", "SameSite=Lax", ...(secure ? ["Secure"] : [])].join("; ");

// --- Requests to the project's own sign-in service -------------------------------------------
async function askAuth(config, method, path, token, body) {
  // The address is fixed at build time; nothing a visitor sends reaches it.
  const { status, text } = await guardedFetch(
    new URL(config.base + "/auth/v1" + path),
    config.origin,
    {
      method,
      headers: {
        apikey: config.key,
        authorization: "Bearer " + (token ?? config.key),
        accept: "application/json",
        ...(body !== undefined ? { "content-type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    },
    "sign-in"
  );
  let json = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      console.error("Sign-in service answered " + status + " without JSON.");
      throw refusal(
        "unknown",
        status === 401 || status === 403
          ? "The sign-in service refused this site's key. Check SUPABASE_ANON_KEY."
          : "The sign-in service sent a reply this site could not read.",
        503
      );
    }
  }
  return { status, json };
}

const objectOf = (value) => (typeof value === "object" && value !== null && !Array.isArray(value) ? value : {});
const str = (value) => (typeof value === "string" ? value : "");

export function userOf(value) {
  const raw = objectOf(value);
  const id = str(raw.id);
  if (!id) return null;
  const meta = objectOf(raw.user_metadata);
  return {
    id,
    email: str(raw.email),
    phone: str(raw.phone),
    emailVerified: typeof raw.email_confirmed_at === "string" && raw.email_confirmed_at !== "",
    name: str(meta.name) || str(meta.full_name),
    avatarUrl: str(meta.avatar_url) || str(meta.picture),
    role: str(objectOf(raw.app_metadata).role) || str(raw.role)
  };
}

export function sessionOf(value, now = Date.now()) {
  const raw = objectOf(value);
  const a = str(raw.access_token);
  const r = str(raw.refresh_token);
  if (!a || !r) return null;
  const e =
    typeof raw.expires_at === "number"
      ? raw.expires_at
      : Math.floor(now / 1000) + (typeof raw.expires_in === "number" ? raw.expires_in : 3600);
  return { a, r, e };
}

const tokenKey = (token) => createHash("sha256").update(token).digest("hex");

// A checked user is remembered briefly so each page does not ask the service again.
const checked = new Map();
async function validate(config, token) {
  const key = tokenKey(token);
  const hit = checked.get(key);
  if (hit && hit.until > Date.now()) return hit.user;
  try {
    const { status, json } = await askAuth(config, "GET", "/user", token);
    const user = status < 400 ? userOf(json) : null;
    if (!user) return null;
    if (checked.size > 5000) checked.clear();
    checked.set(key, { user, until: Date.now() + CHECK_MS });
    return user;
  } catch {
    return null;
  }
}

// Refresh tokens work once, so parallel requests share one answer.
const refreshing = new Map();
function refresh(config, refreshToken) {
  const key = tokenKey(refreshToken);
  const pending = refreshing.get(key);
  if (pending) return pending;
  const task = (async () => {
    try {
      const { status, json } = await askAuth(config, "POST", "/token?grant_type=refresh_token", undefined, {
        refresh_token: refreshToken
      });
      const session = status < 400 ? sessionOf(json) : null;
      return session ? { session, user: userOf(objectOf(json).user) } : null;
    } catch {
      return null;
    } finally {
      setTimeout(() => refreshing.delete(key), 10000).unref?.();
    }
  })();
  refreshing.set(key, task);
  return task;
}

/**
 * The checked visitor of a request (or null) and the cookie lines to send: a renewed session, or
 * one that is cleared because it can no longer be used.
 */
export async function visitorFor(request) {
  const raw = cookiesOf(request.headers)[COOKIE];
  if (!raw) return { user: null, setCookies: [] };
  const config = settings();
  const secure = secureRequest(request);
  const clear = [cookieLine("", 0, secure)];
  if (!config) return { user: null, setCookies: [] };
  const session = openSession(config.secret, raw);
  if (!session) return { user: null, setCookies: clear };
  if (session.e - Math.floor(Date.now() / 1000) >= REFRESH_WINDOW) {
    const user = await validate(config, session.a);
    if (user) return { user, setCookies: [], token: session.a };
  }
  const renewed = await refresh(config, session.r);
  if (!renewed) return { user: null, setCookies: clear };
  const value = sealSession(config.secret, renewed.session);
  if (value.length > MAX_COOKIE_VALUE) return { user: null, setCookies: clear };
  const user = renewed.user ?? (await validate(config, renewed.session.a));
  return user
    ? { user, setCookies: [cookieLine(value, SESSION_SECONDS, secure)], token: renewed.session.a }
    : { user: null, setCookies: clear };
}

// --- The sign-in endpoint --------------------------------------------------------------------
// The browser names a saved step (by id) and sends the values of its {{ }} texts. Everything else
// (the method, the fields that stay as saved, where to go next) comes from lib/nodes.js.
const MAX_REQUEST = 20000;
const ERROR_CODES = {
  invalid_credentials: "invalid_credentials",
  user_already_exists: "user_exists",
  email_exists: "user_exists",
  phone_exists: "user_exists",
  weak_password: "weak_password",
  email_not_confirmed: "email_not_verified",
  phone_not_confirmed: "email_not_verified",
  otp_expired: "otp_expired",
  bad_code_verifier: "otp_invalid",
  validation_failed: "otp_invalid",
  over_request_rate_limit: "rate_limited",
  over_email_send_rate_limit: "rate_limited",
  over_sms_send_rate_limit: "rate_limited",
  session_not_found: "not_signed_in",
  session_expired: "not_signed_in",
  refresh_token_not_found: "not_signed_in",
  refresh_token_already_used: "not_signed_in",
  bad_jwt: "not_signed_in"
};

const refusal = (code, message, status) => Object.assign(new Error(message), { safe: true, code, status });

/** Maps an error answer of the sign-in service to a standard code and a message safe to show. */
function failureOf(status, json) {
  const body = objectOf(json);
  const raw = str(body.error_code);
  const message =
    [body.msg, body.message, body.error_description, body.error].find((v) => typeof v === "string" && v.length > 0) ??
    "The sign-in service refused the request.";
  const known = Object.hasOwn(ERROR_CODES, raw) ? ERROR_CODES[raw] : undefined;
  const code =
    known ??
    (status === 429
      ? "rate_limited"
      : /expired/i.test(message)
        ? "otp_expired"
        : /invalid login/i.test(message)
          ? "invalid_credentials"
          : "unknown");
  return refusal(code, message.slice(0, 300), status);
}

async function send(config, method, path, body, token) {
  const { status, json } = await askAuth(config, method, path, token, body);
  if (status >= 400) throw failureOf(status, json);
  return json;
}

// Rate limits live in this process only: with several copies of the site each keeps its own count.
// The address comes from forwarding headers, which a client can set when nothing in front of the
// site replaces them.
const hits = new Map();
async function limited(key, max, windowMs) {
  // With Redis every copy of the site shares one count; without it this process keeps its own.
  const over = await globalThis[Symbol.for("site.limit")]?.(key, max, windowMs);
  if (typeof over === "boolean") return over;
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.until <= now) {
    if (hits.size >= 10000) {
      for (const [name, value] of hits) if (value.until <= now) hits.delete(name);
      if (hits.size >= 10000) hits.clear();
    }
    hits.set(key, { count: 1, until: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

const clientOf = (request) =>
  (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";

/** A same-site path (no scheme, no host, no protocol-relative address), or "". */
function safePath(value) {
  if (!value || value.length > 2000) return "";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "";
  if (/[\u0000-\u001f]/.test(value)) return "";
  return value;
}

// What a sign-in step answers with: the same fields, in the same order, as the builder's runtime.
const publicUser = (user, raw) =>
  user ? { id: user.id, email: user.email, phone: user.phone, emailVerified: user.emailVerified, name: user.name, role: user.role, metadata: objectOf(objectOf(raw).user_metadata) } : null;

/** Seals a session the service gave into the cookie; null when there is none (or it is too big). */
function sessionCookieFor(config, json, secure) {
  const session = sessionOf(json);
  if (!session) return null;
  const value = sealSession(config.secret, session);
  if (value.length > MAX_COOKIE_VALUE) throw refusal("unknown", "The session is too large to keep.", 400);
  return cookieLine(value, SESSION_SECONDS, secure);
}

// Steps that need the visitor's session, and the steps that send an email or a text message.
const NEEDS_SESSION = new Set(["auth.updatePassword", "auth.updatePhone", "auth.updateUser", "auth.updateEmail"]);
const within = (value, max) => value.length >= 1 && value.length <= max;

export async function handleAuth(request, nodes) {
  let passed = null;
  const reply = (status, body, cookies = []) => {
    if (passed && status === 200) body = { ...body, captcha: passed };
    const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
    for (const line of cookies) headers.append("set-cookie", line);
    return new Response(JSON.stringify(body), { status, headers });
  };
  const fail = (status, code, message, cookies) => reply(status, { error: { code, message } }, cookies);
  const invalid = () => fail(400, "unknown", "The request is not valid.");
  try {
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();
    let from = "";
    try {
      from = new URL(request.headers.get("origin") ?? "").host;
    } catch {
      from = "";
    }
    if (!from || from !== host) return fail(403, "unknown", "This request was not allowed.");
    if ((request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "application/json")
      return fail(415, "unknown", "This request was not understood.");
    if ((await limited("ip:" + clientOf(request), 40, 60000))) return fail(429, "rate_limited", "Too many attempts. Try again later.");
    const text = await request.text();
    if (text.length > MAX_REQUEST) return fail(413, "unknown", "This request is too large.");
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return fail(400, "unknown", "This request was not understood.");
    }
    const { node, values, search } = objectOf(body);
    if (typeof node !== "string" || !Object.hasOwn(nodes, node)) return fail(404, "unknown", "This step is not available.");
    if (!Array.isArray(values) || values.length > 300 || values.some((v) => typeof v !== "string" || v.length > 2000))
      return fail(400, "unknown", "This request was not understood.");
    const def = nodes[node];
    // A step that sits in a Form with a Captcha only runs after the server has checked the visitor's proof.
    const gate = await captchaGate(def.guard, objectOf(body), clientOf(request));
    if (!gate.ok) return fail(403, "captcha", gate.message);
    passed = gate.passed ?? null;
    const config = settings();
    if (!config) return fail(503, "unknown", "Sign-in is not set up on this site" + (lastProblem ? ": " + lastProblem : "."));
    const secure = secureRequest(request);
    const params = { ...def.params };
    def.slots.forEach((key, index) => {
      params[key] = typeof values[index] === "string" ? values[index] : "";
    });
    const field = (key) => (typeof params[key] === "string" ? params[key].trim() : "");
    const where = () => {
      const next = safePath(new URLSearchParams(typeof search === "string" ? search : "").get("next"));
      return next || def.after;
    };
    /** With "prevent user enumeration" on, a refusal that shows whether an account exists reads as success. */
    const quietly = async (run) => {
      try {
        await run();
      } catch (error) {
        const hide = def.mask && error instanceof Error && error.safe && error.code !== "rate_limited";
        if (!hide) throw error;
      }
    };
    /** Limits for steps that send an email or a text message: much stricter than sign-in. */
    const guardSend = async (who) => {
      if ((await limited("send:" + who, 5, 600000)) || (await limited("sendip:" + clientOf(request), 20, 3600000)))
        throw refusal("rate_limited", "Too many attempts. Try again later.", 429);
    };

    /** The address the service sends the visitor back to (SITE_URL), or a clear refusal. */
    const callback = () => {
      const url = callbackUrl();
      if (!url) throw refusal("unknown", "This site's address is not set up for email links.", 503);
      return url;
    };
    const pkce = () => {
      const verifier = randomBytes(48).toString("base64url");
      return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
    };
    const pkceFields = (flow) => ({ code_challenge: flow.challenge, code_challenge_method: "s256" });
    const redirectQuery = (url) => "?redirect_to=" + encodeURIComponent(url);
    /** The cookie that holds the verifier until the link comes back (and the page to open then). */
    const pending = (flow, next) => pendingLine(seal(config.secret, PENDING, { v: flow.verifier, n: next }), PENDING_SECONDS, secure);
    const rowsData = (rows) => {
      const data = {};
      for (const row of Array.isArray(rows) ? rows : [])
        if (row && typeof row.name === "string" && row.name) data[row.name] = typeof row.value === "string" ? row.value : "";
      return data;
    };

    if (def.type === "auth.login") {
      const method = field("method") || "password";
      const email = field("email");
      const phone = field("phone");
      if (method === "password") {
        const who = (email || phone).toLowerCase();
        if (!who) return fail(400, "unknown", "Give an email or a phone.");
        const password = field("password");
        if (!within(email || phone, email ? 320 : 40) || !within(password, 1000)) return invalid();
        if ((await limited("who:" + who, 10, 600000))) return fail(429, "rate_limited", "Too many attempts. Try again later.");
        const json = await send(config, "POST", "/token?grant_type=password", {
          ...(email ? { email } : { phone }),
          password
        });
        const user = publicUser(userOf(objectOf(json).user), objectOf(json).user);
        const cookie = sessionCookieFor(config, json, secure);
        if (!cookie) return reply(200, { data: user });
        return reply(200, { data: user, after: { redirect: where() } }, [cookie]);
      }
      if (method === "emailOtp" || method === "phoneOtp") {
        const target = method === "emailOtp" ? email : phone;
        if (!within(target, method === "emailOtp" ? 320 : 40)) return invalid();
        await guardSend(target.toLowerCase());
        await quietly(() =>
          send(config, "POST", "/otp", { ...(method === "emailOtp" ? { email } : { phone }), create_user: false })
        );
        return reply(200, { data: null });
      }
      if (method === "oauth") {
        const provider = field("provider");
        if (!/^[a-z_]{2,40}$/.test(provider)) return invalid();
        const back = callback();
        const flow = pkce();
        // The address is built here from the project's own service address; nothing from the browser decides it.
        const url = new URL(config.base + "/auth/v1/authorize");
        url.searchParams.set("provider", provider);
        url.searchParams.set("redirect_to", back);
        url.searchParams.set("code_challenge", flow.challenge);
        url.searchParams.set("code_challenge_method", "s256");
        return reply(200, { data: null, go: url.toString() }, [pending(flow, safePath(field("redirect")))]);
      }
      if (method === "magicLink") {
        if (!within(email, 320)) return invalid();
        const back = callback();
        await guardSend(email.toLowerCase());
        const flow = pkce();
        await quietly(() =>
          send(config, "POST", "/otp" + redirectQuery(back), { email, create_user: false, ...pkceFields(flow) })
        );
        return reply(200, { data: null }, [pending(flow, safePath(field("redirect")))]);
      }
      return fail(404, "unknown", "This step is not available.");
    }
    if (def.type === "auth.verifyOtp") {
      const channel = field("channel") === "phone" ? "phone" : "email";
      const target = field(channel);
      const code = field("code");
      if (!within(target, channel === "email" ? 320 : 40) || !within(code, 32)) return invalid();
      if ((await limited("verify:" + target.toLowerCase(), 10, 600000))) return fail(429, "rate_limited", "Too many attempts. Try again later.");
      const json = await send(config, "POST", "/verify", {
        ...(channel === "email" ? { email: target, type: "email" } : { phone: target, type: "sms" }),
        token: code
      });
      const user = publicUser(userOf(objectOf(json).user), objectOf(json).user);
      const cookie = sessionCookieFor(config, json, secure);
      if (!cookie) return reply(200, { data: user });
      return reply(200, { data: user, after: { redirect: where() } }, [cookie]);
    }
    if (def.type === "auth.register") {
      const email = field("email");
      const password = field("password");
      if (!within(email, 320) || !within(password, 1000)) return invalid();
      const back = callback();
      await guardSend(email.toLowerCase());
      const flow = pkce();
      let json;
      try {
        json = await send(config, "POST", "/signup" + redirectQuery(back), {
          email,
          password,
          data: rowsData(params.metadata),
          ...pkceFields(flow)
        });
      } catch (error) {
        // An existing account reads exactly like a new one waiting for its confirmation email.
        if (def.mask && error instanceof Error && error.safe && error.code === "user_exists")
          return reply(200, { data: null }, [pending(flow, "")]);
        throw error;
      }
      const cookie = sessionCookieFor(config, json, secure);
      if (!cookie) return reply(200, { data: null }, [pending(flow, "")]);
      const created = objectOf(json).user ?? json;
      return reply(200, { data: publicUser(userOf(created), created), after: { redirect: where() } }, [cookie]);
    }
    if (def.type === "auth.sendPasswordReset") {
      const email = field("email");
      if (!within(email, 320)) return invalid();
      const back = callback();
      await guardSend(email.toLowerCase());
      const flow = pkce();
      await quietly(() =>
        send(config, "POST", "/recover" + redirectQuery(back), { email, ...pkceFields(flow) })
      );
      return reply(200, { data: null }, [pending(flow, safePath(field("redirect")))]);
    }
    if (def.type === "auth.resendVerification") {
      const email = field("email");
      if (!within(email, 320)) return invalid();
      const back = callback();
      await guardSend(email.toLowerCase());
      await quietly(() =>
        send(config, "POST", "/resend" + redirectQuery(back), { type: "signup", email })
      );
      return reply(200, { data: null });
    }
    if (NEEDS_SESSION.has(def.type)) {
      const visitor = await visitorFor(request);
      if (!visitor.token) return fail(401, "not_signed_in", "Sign in first.", visitor.setCookies);
      let change = {};
      let path = "/user";
      if (def.type === "auth.updatePassword") {
        if (!within(field("password"), 1000)) return invalid();
        change = { password: field("password") };
      } else if (def.type === "auth.updatePhone") {
        if (!within(field("phone"), 40)) return invalid();
        change = { phone: field("phone") };
      } else if (def.type === "auth.updateEmail") {
        if (!within(field("email"), 320)) return invalid();
        const back = callback();
        await guardSend(field("email").toLowerCase());
        path += redirectQuery(back);
        change = { email: field("email") };
      } else {
        change = { data: rowsData(params.metadata) };
      }
      const json = await send(config, "PUT", path, change, visitor.token);
      return reply(200, { data: publicUser(userOf(json), json) }, visitor.setCookies);
    }
    if (def.type === "auth.logout") {
      const stored = openSession(config.secret, cookiesOf(request.headers)[COOKIE] ?? "");
      if (stored) {
        try {
          await send(config, "POST", "/logout", undefined, stored.a);
        } catch (error) {
          // The session is dropped here whatever the service answers.
          if (!(error instanceof Error && error.safe)) console.error("Sign-out request failed.");
        }
      }
      return reply(200, { data: null, after: { redirect: safePath(field("redirect")) || null } }, [cookieLine("", 0, secure)]);
    }
    return fail(404, "unknown", "This step is not available.");
  } catch (error) {
    if (error instanceof Error && error.safe) return fail(error.status === 429 || error.status === 503 ? error.status : 400, error.code, error.message);
    console.error("Sign-in request failed: " + (error instanceof Error ? error.message : "unknown error"));
    return fail(502, "unknown", "The sign-in service could not be reached.");
  }
}
/**
 * Where the service sends a visitor back from an email link (magic link, password reset, sign-up
 * confirmation). The visitor must come back in the browser that started the flow: only that
 * browser holds the verifier cookie, which is what turns the link's code into a session.
 */
export async function handleCallback(request, routes) {
  const secure = secureRequest(request);
  const done = (location, cookies) => {
    const headers = new Headers({ location, "cache-control": "no-store" });
    for (const line of cookies) headers.append("set-cookie", line);
    return new Response(null, { status: 303, headers });
  };
  if ((await limited("cb:" + clientOf(request), 30, 60000)))
    return new Response(null, { status: 429, headers: { "cache-control": "no-store" } });
  const config = settings();
  const raw = cookiesOf(request.headers)[PENDING];
  const stored = config && raw ? unseal(config.secret, PENDING, raw) : null;
  const pending = stored && typeof stored.v === "string" && stored.v
    ? { v: stored.v, n: typeof stored.n === "string" ? safePath(stored.n) : "" }
    : null;
  const cookies = raw ? [pendingLine("", 0, secure)] : [];
  const failTo = (code) => routes.entry + (routes.entry.includes("?") ? "&" : "?") + "auth_error=" + code;
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  if (!config || !pending || !code) {
    const provider = url.searchParams.get("error_code") ?? "unknown";
    return done(failTo(pending && !code ? provider.slice(0, 40).replace(/[^a-zA-Z0-9_]/g, "") : "unknown"), cookies);
  }
  try {
    if (code.length > 500) throw refusal("unknown", "The link is not valid.", 400);
    const json = await send(config, "POST", "/token?grant_type=pkce", { auth_code: code, code_verifier: pending.v });
    const line = sessionCookieFor(config, json, secure);
    if (!line) return done(failTo("unknown"), cookies);
    return done(pending.n || routes.loggedIn, [...cookies, line]);
  } catch (error) {
    return done(failTo(error instanceof Error && error.safe ? error.code : "unknown"), cookies);
  }
}
