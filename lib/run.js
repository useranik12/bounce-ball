import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createHmac } from "node:crypto";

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


// A result may be up to 10 MB (the builder allows the same).
const MAX_RESULT = 10000000;
const MAX_REQUEST = 20000;
const MAX_TEXT = 2000;

const warned = new Set();
function problem(message) {
  if (!warned.has(message)) {
    warned.add(message);
    console.error("Actions are not set up: " + message);
  }
  return null;
}

/** The project's address and public (anon) key, from the environment. */
export function settings() {
  const raw = (process.env.SUPABASE_URL ?? "").trim();
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  if (!raw || !key) return problem("SUPABASE_URL and SUPABASE_ANON_KEY are required.");
  let url;
  try {
    url = new URL(raw);
  } catch {
    return problem("SUPABASE_URL is not a web address.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password)
    return problem("SUPABASE_URL must be a plain http or https address.");
  return { base: url.origin + url.pathname.replace(/\/+$/, ""), origin: url.origin, key };
}

// A refusal whose message is safe to show (what the builder's own checks say).
const refusal = (status, message) => Object.assign(new Error(message), { safe: true, status });

function jsonItems(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) return null;
    return parsed.every((v) => typeof v === "string" || typeof v === "number") ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

const quoteValue = (text) => '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

function listItem(value) {
  const text = String(value);
  return /[,()".:\s]/.test(text) ? '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"' : text;
}

function arrayItem(value) {
  const text = String(value);
  return /[,{}"\\\s]/.test(text) ? '"' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"' : text;
}

const CONTAINMENT = { contains: "cs", containedBy: "cd", overlaps: "ov" };

function filterValue(filter, inTree) {
  const scalar = (text) => (inTree ? quoteValue(text) : text);
  if (filter.o === "contains" || filter.o === "containedBy" || filter.o === "overlaps") {
    const code = CONTAINMENT[filter.o];
    return Array.isArray(filter.v)
      ? code + "." + scalar("{" + filter.v.map(arrayItem).join(",") + "}")
      : code + "." + scalar(JSON.stringify(filter.v));
  }
  if (filter.o === "in") return "in.(" + filter.v.map(listItem).join(",") + ")";
  if (filter.o === "is") return "is." + (filter.v === null ? "null" : String(filter.v));
  return filter.o + "." + scalar(String(filter.v));
}

function toNumber(text, column) {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) throw refusal(400, '"' + text + '" is not a number for ' + column + ".");
  return value;
}

/** A list value: comma-separated text or a JSON array, as the builder reads it. */
const listOf = (text, filter) =>
  (jsonItems(text) ?? text.split(","))
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .map((v) => (filter.y === "n" ? toNumber(v, filter.c) : v));

/** A filled filter value typed for its column and operator (the builder's filterInput). */
function typed(filter, text) {
  if (filter.o === "is") {
    const word = text.trim().toLowerCase();
    if (word === "null") return null;
    if (word === "true" || word === "false") return word === "true";
    throw refusal(400, '"Is" takes null, true or false (' + filter.c + ").");
  }
  if (filter.o === "in") return listOf(text, filter);
  if (filter.o === "contains" || filter.o === "containedBy" || filter.o === "overlaps") {
    if (filter.l) return listOf(text, filter);
    try {
      const parsed = JSON.parse(text);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // Reported below.
    }
    throw refusal(400, filter.c + " needs a JSON object to compare with.");
  }
  if (filter.y === "n") return toNumber(text, filter.c);
  if (filter.y === "b") return text.trim().toLowerCase() === "true";
  return text;
}

/** The filters of a step with their values: fixed ones as saved, the others from the browser's texts. */
function filtersOf(node, values) {
  return node.f.map((f) => ("i" in f ? { c: f.c, o: f.o, v: typed(f, values[f.i] ?? "") } : f));
}

/** A filled value typed for its column (the builder's columnInput): "" is null, lists, numbers, booleans and JSON are read. */
function valueOf(spec, text) {
  if (spec.k === "raw") return text;
  if (text.trim() === "") return null;
  if (spec.l)
    return text
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v !== "");
  switch (spec.k) {
    case "int":
    case "float": {
      const n = Number(text);
      if (!Number.isFinite(n)) throw refusal(400, '"' + text + '" is not a number for ' + spec.c + ".");
      return spec.k === "int" ? Math.trunc(n) : n;
    }
    case "boolean":
      if (text !== "true" && text !== "false") throw refusal(400, spec.c + " takes true or false.");
      return text === "true";
    case "json":
      try {
        return JSON.parse(text);
      } catch {
        throw refusal(400, spec.c + " is not valid JSON.");
      }
    default:
      return text;
  }
}

const METHODS = { select: "GET", insert: "POST", upsert: "POST", update: "PATCH", delete: "DELETE", rpc: "POST" };

/** The request of a step: the same text and headers the builder's connector writes. */
export function requestOf(node, values) {
  const params = new URLSearchParams();
  const write = node.op !== "select" && node.op !== "rpc";
  for (const f of filtersOf(node, values)) params.append(f.c, filterValue(f, false));
  if (node.op === "select") {
    if (node.sel.trim()) params.set("select", node.sel.replace(/\s+/g, ""));
    if (node.o.length > 0) params.set("order", node.o.map(([column, ascending]) => column + "." + (ascending ? "asc" : "desc")).join(","));
    params.set("limit", String(node.n));
  }
  if (node.op === "upsert" && node.oc) params.set("on_conflict", node.oc);
  // A change asks the service to send back the rows it changed.
  if (write) params.set("select", "*");
  const query = params.toString();
  let body;
  if (node.op === "insert" || node.op === "upsert" || node.op === "update" || node.op === "rpc") {
    body = {};
    for (const v of node.v) body[v.c] = "i" in v ? valueOf(v, values[v.i] ?? "") : v.v;
    body = JSON.stringify(body);
  }
  return {
    method: METHODS[node.op],
    path: (node.op === "rpc" ? "/rest/v1/rpc/" : "/rest/v1/") + encodeURIComponent(node.t) + (query ? "?" + query : ""),
    body,
    prefer: !write ? "" : node.op === "upsert" ? "resolution=merge-duplicates,return=representation" : "return=representation"
  };
}

/** What the service says when it refuses, as short text; never a body dump. */
function upstreamMessage(status, text, fallback) {
  let message = fallback;
  try {
    const body = JSON.parse(text);
    const given = body.message ?? body.error ?? body.msg;
    if (typeof given === "string" && given.length > 0) message = given.slice(0, 300);
  } catch {
    // Not JSON: keep the fallback.
  }
  if (status === 401 || status === 403) message += " Check the anon key and the table's or bucket's grants and RLS policies.";
  return message;
}

// --- API calls: the call is fixed at build; a value from the browser goes only into query values, headers and the body

const partsText = (parts, texts) =>
  parts.map((part) => (typeof part === "string" ? part : (texts[part.v] ?? ""))).join("");

/** The text of each variable the browser fills: its value, or its default when blank. */
function restTexts(plan, values) {
  const out = {};
  for (const [name, read] of Object.entries(plan.v)) {
    const text = values[read.i] ?? "";
    out[name] = text === "" ? read.d : text;
  }
  return out;
}

function restBody(plan, texts) {
  const body = plan.b;
  if (!body) return undefined;
  if (body.k === "form") return new URLSearchParams(body.f.map(([key, parts]) => [key, partsText(parts, texts)])).toString();
  return body.p
    .map((part) => {
      if (typeof part === "string") return part;
      const text = texts[part.v] ?? "";
      if (body.k === "text") return text;
      return part.q ? JSON.stringify(text).slice(1, -1) : JSON.stringify(text);
    })
    .join("");
}

async function restExecute(plan, values) {
  const texts = restTexts(plan, values);
  const url = new URL(plan.u);
  for (const [name, parts] of plan.q) url.searchParams.append(name, partsText(parts, texts));
  const headers = {};
  for (const [name, parts] of plan.h) headers[name] = partsText(parts, texts).replace(/[\r\n]/g, " ");
  if (plan.a) {
    const secret = process.env[plan.a.e];
    if (secret === undefined || (secret.trim() === "" && plan.a.k !== "basic")) {
      problem(plan.a.e + " is not set.");
      throw refusal(503, "The API is not set up on this site.");
    }
    const value =
      plan.a.k === "bearer"
        ? "Bearer " + secret.trim()
        : plan.a.k === "basic"
          ? "Basic " + Buffer.from(plan.a.user + ":" + secret.trim()).toString("base64")
          : secret.trim();
    if (plan.a.in === "query") url.searchParams.set(plan.a.name, value);
    else headers[plan.a.name] = value;
  }
  const body = restBody(plan, texts);
  const { status, text, headers: answer } = await guardedFetch(url, url.origin, { method: plan.m, headers, ...(body !== undefined ? { body } : {}) }, "api", MAX_RESULT);
  if (status < 200 || status >= 300) throw refusal(502, "The API answered " + status + ".");
  if (text.trim() === "") return null;
  if (/json/i.test(answer.get("content-type") ?? "") || /^\s*[[{]/.test(text)) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  return null;
}

// --- webhooks: the address, secret and header values come from the environment

function hookEnv(name) {
  const value = (process.env[name] ?? "").trim();
  if (value === "") {
    problem(name + " is not set.");
    throw refusal(503, "The webhook is not set up on this site.");
  }
  return value;
}

async function hookExecute(plan, values) {
  const read = (part) => ("i" in part ? (values[part.i] ?? "") : part.v);
  let base, url;
  try {
    base = new URL(hookEnv(plan.url));
    const extra = read(plan.path).trim();
    url = extra === "" ? base : new URL(extra.startsWith("?") ? base.href + extra : base.href.replace(/\/$/, "") + "/" + extra.replace(/^\//, ""));
  } catch (error) {
    if (error.safe) throw error;
    throw refusal(503, "The webhook is not set up on this site.");
  }
  if (base.protocol !== "https:" || url.origin !== base.origin) throw refusal(400, "The webhook address is not allowed.");
  let body;
  if (plan.send === "chat") body = JSON.stringify({ text: read(plan.message), content: read(plan.message) });
  else if (plan.send === "json") {
    try {
      body = JSON.stringify(JSON.parse(read(plan.data)));
    } catch {
      throw refusal(400, "The data is not valid JSON.");
    }
  } else body = JSON.stringify(Object.fromEntries(plan.fields.map(([name, part]) => [name, read(part)])));
  const headers = {};
  for (const [name, env] of plan.headers) headers[name] = hookEnv(env).replace(/[\r\n]/g, " ");
  headers["content-type"] = "application/json";
  headers["x-webhook-id"] = crypto.randomUUID();
  const secret = plan.secret ? hookEnv(plan.secret) : "";
  const deadline = Date.now() + plan.ms * plan.tries;
  for (let n = 1; ; n++) {
    if (secret) {
      const at = Math.floor(Date.now() / 1000);
      headers["x-webhook-signature"] = "t=" + at + ",v1=" + createHmac("sha256", secret).update(at + "." + body).digest("hex");
    }
    const last = n >= plan.tries || Date.now() >= deadline;
    try {
      const answer = await guardedFetch(url, base.origin, { method: plan.m, headers, body }, "webhook", MAX_RESULT);
      if (last || (answer.status !== 429 && answer.status < 500)) {
        let data = answer.text;
        try {
          data = JSON.parse(answer.text);
        } catch {
          // Not JSON: keep the text.
        }
        return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, body: data };
      }
    } catch {
      if (last) throw refusal(502, "The webhook could not be reached.");
    }
    await new Promise((done) => setTimeout(done, 500 * 2 ** (n - 1)));
  }
}

// --- files of a bucket: the bucket is fixed; the path text comes from the browser

const BAD_PART = /[\u0000-\u001f\\]/;
function cleanPath(path) {
  const parts = path.trim().split("/");
  if (parts[0] === "") parts.shift();
  if (parts.length === 0 || parts.some((part) => part === "" || part === "." || part === ".." || BAD_PART.test(part)))
    throw refusal(400, '"' + path + '" is not a valid file path.');
  return parts.join("/");
}
function pathsOf(text) {
  const trimmed = text.trim();
  let list;
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      list = Array.isArray(parsed) ? parsed.map((p) => String(p)) : [];
    } catch {
      throw refusal(400, "The file paths are not a valid list.");
    }
  } else list = trimmed.split("\n");
  const paths = list.map((p) => p.trim()).filter((p) => p !== "");
  if (paths.length === 0) throw refusal(400, "Give at least one file path.");
  if (paths.length > 100) throw refusal(400, "At most 100 files at a time.");
  return paths.map(cleanPath);
}
const objectPath = (path) => path.split("/").map(encodeURIComponent).join("/");

// A file name that is safe to store: no folders, no control characters, bounded, extension kept.
function storedName(name) {
  const base = name.split(/[/\\]/).pop() ?? "";
  const clean = base.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/^\.+/, "").trim();
  if (clean === "") return "file";
  if (clean.length <= 150) return clean;
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 ? clean.slice(dot).slice(0, 20) : "";
  return clean.slice(0, 150 - ext.length) + ext;
}

async function storageExecute(config, node, values, token) {
  if (node.op === "upsign") {
    // Only the signed address is made here; the browser sends the file to it directly.
    const folder = (values[0] ?? "").trim().replace(/^\/+|\/+$/g, "");
    const name = storedName(values[1] ?? "");
    const path = cleanPath(folder === "" ? name : cleanPath(folder) + "/" + name);
    const { status, text } = await guardedFetch(
      new URL(config.base + "/storage/v1/object/upload/sign/" + encodeURIComponent(node.t) + "/" + objectPath(path)),
      config.origin,
      {
        method: "POST",
        headers: {
          apikey: config.key,
          authorization: "Bearer " + (token || config.key),
          accept: "application/json",
          "content-type": "application/json",
          "x-upsert": node.one ? "true" : "false"
        },
        body: "{}"
      },
      "data",
      MAX_RESULT
    );
    if (status >= 400) throw refusal(status === 401 || status === 403 ? 403 : 502, upstreamMessage(status, text, "Could not start the upload."));
    let signed = "";
    try {
      signed = JSON.parse(text).url;
    } catch {
      signed = "";
    }
    if (typeof signed !== "string" || !signed.startsWith("/")) throw refusal(502, "Supabase sent an unexpected upload address.");
    return { url: config.base + "/storage/v1" + signed, path };
  }
  const headers = {
    apikey: config.key,
    authorization: "Bearer " + (token || config.key),
    accept: "application/json",
    "content-type": "application/json"
  };
  const bucket = encodeURIComponent(node.t);
  if (node.op === "remove") {
    const { status, text } = await guardedFetch(
      new URL(config.base + "/storage/v1/object/" + bucket),
      config.origin,
      { method: "DELETE", headers, body: JSON.stringify({ prefixes: pathsOf(values[0] ?? "") }) },
      "data",
      MAX_RESULT
    );
    if (status >= 400) throw refusal(502, upstreamMessage(status, text, "Could not delete the files."));
    let removed = 0;
    try {
      const parsed = JSON.parse(text);
      removed = Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      removed = 0;
    }
    return { removed };
  }
  const path = cleanPath(values[0] ?? "");
  const { status, text } = await guardedFetch(
    new URL(config.base + "/storage/v1/object/sign/" + bucket + "/" + objectPath(path)),
    config.origin,
    { method: "POST", headers, body: JSON.stringify({ expiresIn: 60 }) },
    "data",
    MAX_RESULT
  );
  if (status !== 200) throw refusal(502, upstreamMessage(status, text, "Could not sign the file URL."));
  let signed = "";
  try {
    signed = JSON.parse(text).signedURL;
  } catch {
    signed = "";
  }
  if (typeof signed !== "string" || !signed.startsWith("/"))
    throw refusal(502, "Supabase sent an unexpected signed URL.");
  return { url: config.base + "/storage/v1" + signed };
}

const BUCKET_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}$/;
// What a tag chose (the bucket, the single-row flag, the row limit) is checked here, as the builder's own server checks it.
function withChosen(node, values) {
  let out = node;
  if (node.tb !== undefined) {
    const bucket = (values[node.tb] ?? "").trim();
    if (!BUCKET_NAME.test(bucket)) throw refusal(400, "The bucket name is not valid.");
    out = { ...out, t: bucket };
  }
  if (node.on !== undefined) out = { ...out, one: values[node.on] === "true" };
  if (node.ln !== undefined) out = { ...out, n: out.one ? 1 : Math.min(1000, Math.max(1, Number(values[node.ln]) || 100)) };
  return out;
}

async function execute(config, node, values, token) {
  node = withChosen(node, values);
  if (node.op === "rest") return restExecute(node.r, values);
  if (node.op === "hook") return hookExecute(node.h, values);
  if (node.op === "remove" || node.op === "sign" || node.op === "upsign") return storageExecute(config, node, values, token);
  const request = requestOf(node, values);
  const { status, text } = await guardedFetch(
    new URL(config.base + request.path),
    config.origin,
    {
      method: request.method,
      headers: {
        apikey: config.key,
        authorization: "Bearer " + (token || config.key),
        accept: "application/json",
        ...(request.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(request.prefer ? { prefer: request.prefer } : {}),
        ...(node.s !== "public" ? { "accept-profile": node.s } : {}),
        ...(node.s !== "public" && request.method !== "GET" ? { "content-profile": node.s } : {})
      },
      ...(request.body !== undefined ? { body: request.body } : {})
    },
    "data",
    MAX_RESULT
  );
  if (status >= 400) throw refusal(502, upstreamMessage(status, text, "Supabase refused the request."));
  let data = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      throw refusal(502, "Supabase sent a reply that is not JSON.");
    }
  }
  // A single-row query gives that row (or nothing); the others give the list.
  if (node.op === "select" && node.one) return Array.isArray(data) ? (data[0] ?? null) : data;
  return data ?? null;
}

// Rate limits live in this process only: with several copies of the site each keeps its own count.
const hits = new Map();
export async function limited(key, max, windowMs) {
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

export const clientOf = (request) =>
  (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";

export const objectOf = (value) => (value !== null && typeof value === "object" && !Array.isArray(value) ? value : {});

/**
 * Answers one step. visitorFor (when the site has sign-in) gives the signed-in visitor's access
 * token and the cookie lines of a renewed session; without it every request uses the public key.
 */
const filled = (plan, values) =>
  Object.fromEntries(plan.p.map(([key, part]) => [key, "i" in part ? (values[part.i] ?? "") : part.v]));

/** One file for the project's own storage: the body is its bytes, the rest comes from the built step. */
export async function handleUpload(request, nodes, visitorFor, files) {
  let cookies = [];
  const reply = (status, body) => {
    const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
    for (const line of cookies) headers.append("set-cookie", line);
    return new Response(JSON.stringify(body), { status, headers });
  };
  const fail = (status, message) => reply(status, { error: { code: "server-action", message } });
  try {
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();
    let from = "";
    try {
      from = new URL(request.headers.get("origin") ?? "").host;
    } catch {
      from = "";
    }
    if (!from || from !== host) return fail(403, "Cross-origin requests are not allowed.");
    if ((await limited("file:" + clientOf(request), 30, 60000))) return fail(429, "Too many requests. Try again shortly.");
    const query = new URL(request.url).searchParams;
    const node = query.get("node") ?? "";
    if (!Object.hasOwn(nodes, node) || nodes[node].c?.type !== "storage.upload") return fail(404, "That action is not part of this page.");
    let values = [];
    let proofs;
    try {
      values = JSON.parse(decodeURIComponent(request.headers.get("x-nx-values") ?? "%5B%5D"));
      const raw = request.headers.get("x-nx-captcha");
      proofs = raw ? JSON.parse(decodeURIComponent(raw)) : undefined;
    } catch {
      return fail(400, "This request was not understood.");
    }
    if (!Array.isArray(values) || values.length > 20 || values.some((v) => typeof v !== "string" || v.length > MAX_TEXT))
      return fail(400, "This request was not understood.");
    const gate = await captchaGate(nodes[node].guard, { captcha: proofs }, clientOf(request));
    if (!gate.ok) return reply(403, { error: { code: "captcha", message: gate.message } });
    let user = null;
    if (visitorFor) {
      const visitor = await visitorFor(request);
      cookies = visitor.setCookies ?? [];
      user = visitor.user ?? null;
    }
    const params = filled(nodes[node].c, ownValues(nodes[node], values, user));
    const limit = files.uploadLimit(params);
    if (Number(request.headers.get("content-length")) > limit) return fail(413, "The file is too large.");
    const parts = [];
    let size = 0;
    for await (const chunk of request.body ?? []) {
      size += chunk.length;
      if (size > limit) return fail(413, "The file is too large.");
      parts.push(chunk);
    }
    if (size === 0) return fail(400, "The file is empty.");
    const name = storedName((params.fileName ?? "").trim() || (query.get("name") ?? ""));
    return reply(200, { data: await files.filesStore(params, user?.id ?? null, name, (request.headers.get("content-type") ?? "").split(";")[0].trim(), Buffer.concat(parts)) });
  } catch (error) {
    if (error instanceof Error && error.safe) return fail(error.status ?? 400, error.message);
    console.error("A file could not be stored.");
    return fail(500, "The upload failed.");
  }
}

/** The values that are the signed-in visitor's own, filled here so the browser cannot choose them. */
function ownValues(node, values, user) {
  if (!node.uv) return values;
  const out = values.slice();
  for (const [slot, field] of node.uv)
    out[slot] = field === "loggedIn" ? String(user !== null) : field === "emailVerified" ? String(user?.emailVerified ?? false) : String(user?.[field] ?? "");
  return out;
}

/** Whether a step sends or changes something, so it must not happen twice. */
const writes = (node) =>
  ["insert", "upsert", "update", "delete", "rpc", "remove", "mail", "hook"].includes(node.op) ||
  (node.op === "rest" && node.r.m !== "GET") ||
  (node.op === "files" && node.c.type === "storage.delete");

/** Runs one step: claimed first when it changes something, so a repeat does nothing. */
export async function perform(node, values, context) {
  const { config, token, user, client, content, files, mail, once, key } = context;
  const own = ownValues(node, values, user);
  if (once && writes(node)) {
    const claimed = await once(key);
    if (claimed === "down") throw refusal(503, "The server cannot process this right now. Please try again later.");
    if (claimed === "seen") throw refusal(409, "This was already done.");
  }
  if (node.op === "files") return files.filesRun(node.c.type, filled(node.c, own), user?.id ?? null);
  if (node.op === "mail") return mail(filled(node.c, own), client);
  if (node.op === "cms") {
    const read = await content(node.c.type, filled(node.c, own), client);
    if (read.refused) throw refusal(read.status, read.refused);
    return read.data ?? null;
  }
  return execute(config, node, own, token);
}

export async function handleRun(request, nodes, visitorFor, content = null, files = null, mail = null, once = null) {
  let cookies = [];
  let passed = null;
  const reply = (status, body) => {
    if (passed && status === 200) body = { ...body, captcha: passed };
    const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
    for (const line of cookies) headers.append("set-cookie", line);
    return new Response(JSON.stringify(body), { status, headers });
  };
  const fail = (status, message) => reply(status, { error: { code: "server-action", message } });
  try {
    const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();
    let from = "";
    try {
      from = new URL(request.headers.get("origin") ?? "").host;
    } catch {
      from = "";
    }
    if (!from || from !== host) return fail(403, "Cross-origin requests are not allowed.");
    if ((request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "application/json")
      return fail(415, "This request was not understood.");
    if ((await limited("run:" + clientOf(request), 120, 60000))) return fail(429, "Too many requests. Try again shortly.");
    const text = await request.text();
    if (text.length > MAX_REQUEST) return fail(413, "This request is too large.");
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return fail(400, "This request was not understood.");
    }
    const { node, values: sent, run } = objectOf(body);
    if (typeof node !== "string" || !Object.hasOwn(nodes, node)) return fail(404, "That action is not part of this page.");
    if (!Array.isArray(sent) || sent.length > 300 || sent.some((v) => typeof v !== "string" || v.length > MAX_TEXT))
      return fail(400, "This request was not understood.");
    // A step that sits in a Form with a Captcha only runs after the server has checked the visitor's proof.
    const gate = await captchaGate(nodes[node].guard, objectOf(body), clientOf(request));
    if (!gate.ok) return reply(403, { error: { code: "captcha", message: gate.message } });
    passed = gate.passed ?? null;
    // A step that changes rows is held to a much lower rate than one that reads.
    if (nodes[node].op !== "select" && (await limited("runw:" + clientOf(request), 30, 60000)))
      return fail(429, "Too many requests. Try again shortly.");
    const own = ["rest", "hook", "cms", "files", "mail"].includes(nodes[node].op);
    const config = own ? null : settings();
    if (!config && !own) return fail(503, "Actions are not set up on this site.");
    let token = "";
    let user = null;
    if (visitorFor && (config || nodes[node].op === "files" || nodes[node].uv)) {
      const visitor = await visitorFor(request);
      cookies = visitor.setCookies ?? [];
      token = visitor.token ?? "";
      user = visitor.user ?? null;
    }
    const values = ownValues(nodes[node], sent, user);
    if (once && writes(nodes[node]) && (typeof run !== "string" || !/^[a-z0-9]{16,40}:\d{1,4}$/.test(run)))
      return fail(400, "This request was not understood.");
    if (nodes[node].op === "cms") {
      const plan = nodes[node].c;
      const read = await content(plan.type, filled(plan, values), clientOf(request));
      if (read.refused) return fail(read.status, read.refused);
      return reply(200, read);
    }
    const data = await perform(nodes[node], values, { config, token, user, client: clientOf(request), content, files, mail, once, key: node + ":" + run });
    return reply(200, { data });
  } catch (error) {
    if (error instanceof Error && error.safe) return fail(error.status ?? 400, error.message);
    console.error("An action could not run.");
    return fail(500, "The action failed.");
  }
}
