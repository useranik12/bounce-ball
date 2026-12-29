import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { COMMENT_FAILED, commentProblem, commentsOf, isCommentId, readSentComment } from "./entries.js";
import { ask, facts, siteOf } from "./posts.js";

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


const MOST_SENT = 32000;
const STATUS = { sign_in_required: 401, comments_closed: 403, not_found: 404, repeated: 409, rate_limited: 429 };

// These limits live in this process only: with several copies of the site each keeps its own count.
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

/** Whether a page of this site sent the request. */
function own(request) {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();
  try {
    return new URL(request.headers.get("origin") ?? "").host === host;
  } catch {
    return false;
  }
}

let warned = false;

async function save(input, token) {
  const site_key = (process.env.COMMENTS_KEY ?? "").trim();
  if (!site_key) {
    if (!warned) console.error("Comments cannot be sent: COMMENTS_KEY is not set.");
    warned = true;
    throw new Error("no key");
  }
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  const base = new URL((process.env.SUPABASE_URL ?? "").trim());
  const { status, text } = await guardedFetch(
    new URL(base.pathname.replace(/\/+$/, "") + "/rest/v1/rpc/cms_site", base.origin),
    base.origin,
    {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      body: JSON.stringify({ site_key, op: "comment", input })
    },
    "content"
  );
  if (status !== 200) throw new Error("status " + status);
  return JSON.parse(text);
}

/** visitorFor (when the site has sign-in) gives the signed-in visitor; signIn is the page for it. */
async function handle(request, visitorFor, signIn) {
  let cookies = [];
  const reply = (status, body) => {
    const headers = new Headers({ "content-type": "application/json", "cache-control": "private, no-store" });
    for (const line of cookies) headers.append("set-cookie", line);
    return new Response(JSON.stringify(body), { status, headers });
  };
  const fail = (status, error) => reply(status, { error });
  const writes = request.method === "POST";
  const client = clientOf(request);
  if (writes ? (await limited("w:" + client, 6, 60000)) || (await limited("h:" + client, 40, 3600000)) : (await limited("r:" + client, 120, 60000)))
    return fail(429, commentProblem("rate_limited"));
  let comment = null;
  const asked = new URL(request.url).searchParams;
  const post = asked.get("post");
  const page = asked.get("page") ?? "1";
  if (writes) {
    if (!own(request)) return fail(403, "Cross-origin requests are not allowed.");
    if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return fail(415, "This request was not understood.");
    const text = await request.text();
    if (text.length > MOST_SENT) return fail(413, "This request is too large.");
    try {
      comment = readSentComment(JSON.parse(text));
    } catch {
      comment = null;
    }
    if (!comment) return fail(400, commentProblem("invalid"));
  } else if (!isCommentId(post) || !/^[1-9]\d{0,5}$/.test(page)) return fail(400, "This request was not understood.");
  try {
    let token = null;
    if (visitorFor) {
      const visitor = await visitorFor(request);
      cookies = visitor.setCookies ?? [];
      token = visitor.token ?? null;
    }
    if (!comment) {
      const [answer, known] = await Promise.all([ask({ op: "comments", post, page: Number(page) }), facts()]);
      if (!known.answer) throw new Error("no answer");
      if (!answer) return fail(404, commentProblem("not_found"));
      return reply(200, { ...commentsOf(answer, siteOf(known.answer)), signedIn: token !== null, signIn });
    }
    const { trap, ...input } = comment;
    // A machine is not told that it was noticed.
    if (trap) return reply(200, { status: "pending" });
    const saved = await save(input, token);
    if (!saved.error) return reply(200, { id: saved.id, status: saved.status });
    const said = commentProblem(saved.error);
    if (said) return fail(STATUS[saved.error] ?? 400, said);
    throw new Error(saved.error === "key_refused" ? "COMMENTS_KEY was refused" : "refused");
  } catch (error) {
    if (!(error instanceof Error && error.message === "no key"))
      console.error("Comments: " + (error instanceof Error ? error.message : "unknown"));
    return fail(503, COMMENT_FAILED);
  }
}

export const comments = (visitorFor, signIn) => (request) => handle(request, visitorFor, signIn);
