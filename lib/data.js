import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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
 * One request to a service whose address was fixed at export time: the address must keep its origin,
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


const warned = new Set();
function problem(message) {
  if (!warned.has(message)) {
    warned.add(message);
    console.error("Data is not set up: " + message);
  }
  return null;
}

/** The project's address and public (anon) key, from the environment. */
function settings() {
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

const BLOCKED = new Set(["__proto__", "prototype", "constructor", "__defineGetter__", "__lookupGetter__"]);

/** What a value of a row is as text: nothing for null, the value itself for text, JSON for the rest. */
function textOf(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/** One value of a row by name ("title" or "author.name") as the row holds it; undefined when it is not there. */
export function rowRaw(row, name) {
  let value = row;
  for (const part of name.split(".")) {
    if (BLOCKED.has(part) || value === null || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, part))
      return undefined;
    value = value[part];
  }
  return value;
}

/** One value of a row by name ("title" or "author.name"), as text. */
export function rowText(row, name) {
  return textOf(rowRaw(row, name));
}

// --- The request to the project's REST service -------------------------------------------------
const lower = (text) => text.trim().toLowerCase();

const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

/** A filter value as a number; blank or not a number is refused. */
function numberOf(text) {
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value)) throw new Error("A filter value is not a number.");
  return value;
}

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

function nodeText(node) {
  return "i" in node
    ? node.g + "(" + node.i.map(nodeText).join(",") + ")"
    : node.c + "." + filterValue(node, true);
}

/** The filters of a query as they are for this request: a filter whose tags are all empty is left out. */
function filtersFor(nodes, valueOf) {
  const out = [];
  for (const node of nodes) {
    if ("i" in node) {
      const items = filtersFor(node.i, valueOf);
      if (items.length > 0) out.push({ g: node.g, i: items });
      continue;
    }
    if (!("t" in node)) {
      out.push(node);
      continue;
    }
    const text = operandText(node.t, valueOf);
    const fixed = node.t.filter((part) => typeof part === "string").join("");
    if (text.trim() === fixed.trim()) continue;
    if (node.t.length === 1 && jsonItems(text)?.length === 0) continue;
    if (text.trim() === "") continue;
    const value = node.k === "n" ? numberOf(text) : node.k === "b" ? lower(text) === "true" : text;
    if (typeof value === "string" && value.length > 10000) throw new Error("A filter value is too long.");
    out.push({ c: node.c, o: node.o, v: value });
  }
  return out;
}

/** The project's address and public (anon) key for the browser, or null when they are not set. */
export function realtimeConfig() {
  const config = settings();
  return config ? { url: config.base, anonKey: config.key } : null;
}

const wholeBelow = (text, max) => {
  const t = text.trim();
  const n = Number(t);
  return t !== "" && Number.isInteger(n) && n >= 0 && n <= max ? n : null;
};

/**
 * The rows, offset and sort of a loop for this request, as the builder works them out
 * (withBoundSettings): a value the owner bound to them takes over when it is valid (an empty or
 * wrong value keeps the saved setting), then a page number in the address moves the offset.
 */
export function resolvePlan(plan, valueOf) {
  if (!plan.bd && !plan.pg) return plan;
  const bd = plan.bd ?? {};
  const text = (operand) => operandText(operand, valueOf).trim();
  let n = plan.n;
  let x = plan.x;
  let o = plan.o;
  let bad = false;
  if (bd.l && !plan.one) {
    const value = wholeBelow(text(bd.l), 1000);
    if (value !== null) n = value;
  }
  if (bd.x && !plan.one) {
    const value = wholeBelow(text(bd.x), 100000);
    if (value !== null) x = value;
  }
  if (!plan.r && !plan.cm) {
    if (bd.c) {
      const column = text(bd.c);
      if (/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(column)) {
        // A sort column that is not a column of the table fails the request, as it does in the builder.
        if (!plan.cols || !plan.cols.includes(column)) bad = true;
        o = o.length > 0 ? [[column, o[0][1]], ...o.slice(1)] : [[column, true]];
      }
    }
    if (bd.d && o.length > 0) {
      const direction = text(bd.d);
      if (/^(asc|desc)$/i.test(direction)) o = [[o[0][0], direction.toLowerCase() === "asc"], ...o.slice(1)];
    }
  }
  // The page in the address (?<name>_page=3) moves a loop that shows several rows at a time.
  if (plan.pg && !plan.one && n >= 1 && (!bd.x || plan.rf)) {
    const raw = new URLSearchParams(String(valueOf(["request", "query"]))).get(plan.pg);
    if (raw !== null && /^\d{1,6}$/.test(raw) && Number(raw) >= 1) x = Math.min(x + (Number(raw) - 1) * n, 100000);
  }
  return { ...plan, n, x, o, bd: undefined, pg: undefined, ...(bad ? { bad } : {}) };
}

/** The query string of the request for a loop, as the builder's connector writes it. */
export function loopQuery(plan, valueOf) {
  const params = new URLSearchParams();
  const filters = filtersFor(plan.f, valueOf);
  if (plan.lg === "or" && filters.length > 1) params.append("or", "(" + filters.map(nodeText).join(",") + ")");
  else
    for (const f of filters) {
      if ("i" in f) params.append(f.g, "(" + f.i.map(nodeText).join(",") + ")");
      else params.append(f.c, filterValue(f, false));
    }
  if (plan.o.length > 0) params.set("order", plan.o.map(([column, ascending]) => column + "." + (ascending ? "asc" : "desc")).join(","));
  if (plan.n > 0) params.set("limit", String(plan.n));
  if (plan.x > 0) params.set("offset", String(plan.x));
  return params.toString();
}

// --- REST loops: the call is fixed at export; a value from the request goes only into query values and headers

const partsText = (parts, texts) =>
  parts.map((part) => (typeof part === "string" ? part : (texts[part.v] ?? ""))).join("");

/** The text of each variable that reads the request: its value, or its default when blank. */
function restValues(rest, valueOf) {
  const out = {};
  for (const [name, read] of Object.entries(rest.v)) {
    const text = operandText(read.t, valueOf);
    // A Refresh Query's value is the filled text, plain by then: only an empty one keeps the default.
    if (read.t.length === 1 && Array.isArray(read.t[0]) && read.t[0][0] === "slot") {
      out[name] = text === "" ? read.d : text;
      continue;
    }
    const fixed = read.t.filter((part) => typeof part === "string").join("");
    const blank =
      text.trim() === fixed.trim() || (read.t.length === 1 && jsonItems(text)?.length === 0);
    out[name] = blank || text === "" ? read.d : text;
  }
  return out;
}

/** The value at the steps of a path in an answer: a list when a step spreads, null where nothing is found. */
function readSteps(value, steps) {
  let current = [value];
  let spread = false;
  for (const step of steps) {
    const next = [];
    for (const item of current) {
      if (step.kind === "all") {
        spread = true;
        if (Array.isArray(item)) next.push(...item);
      } else if (step.kind === "index") {
        if (Array.isArray(item) && step.index < item.length) next.push(item[step.index]);
      } else if (item !== null && typeof item === "object" && !Array.isArray(item) && Object.hasOwn(item, step.key)) {
        next.push(item[step.key]);
      }
    }
    current = next;
  }
  if (spread) return current;
  return current.length > 0 ? current[0] : null;
}

/** The rows of a loop over an API call. The secret is read from the environment, never from the page. */
async function restLoopRows(plan, valueOf) {
  const rest = plan.r;
  try {
    const texts = restValues(rest, valueOf);
    const url = new URL(rest.u);
    for (const [name, parts] of rest.q) url.searchParams.append(name, partsText(parts, texts));
    const headers = {};
    for (const [name, parts] of rest.h) headers[name] = partsText(parts, texts).replace(/[\r\n]/g, " ");
    if (rest.a) {
      const secret = process.env[rest.a.e];
      if (secret === undefined || (secret.trim() === "" && rest.a.k !== "basic")) {
        problem(rest.a.e + " is not set.");
        return { rows: [], failed: true };
      }
      const value =
        rest.a.k === "bearer"
          ? "Bearer " + secret.trim()
          : rest.a.k === "basic"
            ? "Basic " + Buffer.from(rest.a.user + ":" + secret.trim()).toString("base64")
            : secret.trim();
      if (rest.a.in === "query") url.searchParams.set(rest.a.name, value);
      else headers[rest.a.name] = value;
    }
    const { status, text, headers: answer } = await guardedFetch(url, url.origin, { method: "GET", headers }, "api");
    if (status < 200 || status >= 300) return { rows: [], failed: true };
    let json = [];
    if (text.trim() !== "") {
      json = null;
      if (/json/i.test(answer.get("content-type") ?? "") || /^\s*[[{]/.test(text)) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }
    }
    const value = rest.p ? readSteps(json, rest.p) : json;
    const all = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
    if (plan.one) return { rows: all.slice(0, 1), failed: false };
    return { rows: plan.n === 0 ? all.slice(plan.x) : all.slice(plan.x, plan.x + plan.n), failed: false, total: all.length, more: plan.n > 0 && plan.x + plan.n < all.length };
  } catch {
    console.error("An API call could not run.");
    return { rows: [], failed: true };
  }
}

/**
 * The rows of one query loop. A loop that cannot run gets no rows and is marked failed (it may show
 * its fallback text); the reason is never shown on the page. token: the signed-in visitor's access
 * token, so the database's row rules see them; without one the anon key is used. content: reads
 * the loops over the site's own content, on a page that has any.
 */
export async function loopRows(planned, valueOf, token, content) {
  const plan = resolvePlan(planned, valueOf);
  if (plan.bad) return { rows: [], failed: true };
  if (plan.r) return restLoopRows(plan, valueOf);
  if (plan.cm) return content ? content(plan, valueOf) : { rows: [], failed: true };
  const config = settings();
  if (!config) return { rows: [], failed: true };
  try {
    const query = loopQuery(plan, valueOf);
    const url = new URL(config.base + "/rest/v1/" + encodeURIComponent(plan.t) + (query ? "?" + query : ""));
    const { status, text, headers: answer } = await guardedFetch(
      url,
      config.origin,
      {
        method: "GET",
        headers: {
          apikey: config.key,
          authorization: "Bearer " + (token || config.key),
          accept: "application/json",
          ...(plan.ct ? { prefer: "count=exact" } : {}),
          ...(plan.s !== "public" ? { "accept-profile": plan.s } : {})
        }
      },
      "data"
    );
    if (status >= 400) return { rows: [], failed: true };
    let data = null;
    if (text.length > 0) data = JSON.parse(text);
    const rows = Array.isArray(data) ? data : data === null || data === undefined ? [] : [data];
    const counted = plan.ct ? /\/(\d+)$/.exec(answer.get("content-range") ?? "") : null;
    return { rows: plan.one ? rows.slice(0, 1) : rows, failed: false, ...(counted ? { total: Number(counted[1]) } : {}) };
  } catch {
    console.error("A query could not run.");
    return { rows: [], failed: true };
  }
}
/**
 * Every loop of a page with the loops inside its rows: the outer loops run together, then the loops
 * inside each row of each of them together. A loop that failed runs nothing inside it. The rows are
 * cut to the plan's limit before any inner request is made, so a service that ignores the limit
 * cannot make the page ask for more than the export counted on.
 */
export async function loadLoops(loops, valueOf, token, content) {
  const out = {};
  const gate = limiter(16);
  await Promise.all(
    Object.entries(loops).map(async ([id, loop]) => {
      out[id] = await oneLoop(loop, valueOf, token, gate, content);
    })
  );
  return out;
}

// At most this many requests to the data service are in flight for one page, however many the loops make.
function limiter(most) {
  let busy = 0;
  const waiting = [];
  return async (task) => {
    while (busy >= most) await new Promise((resume) => waiting.push(resume));
    busy += 1;
    try {
      return await task();
    } finally {
      busy -= 1;
      const next = waiting.shift();
      if (next) next();
    }
  };
}

/** A read of a row further out, by the name the cut gave it: "col" is the row around, "2:col" the one around that. One level in: the row around becomes "item". */
function upPath(name) {
  const cut = name.indexOf(":");
  if (cut < 0) return ["item", name];
  const level = Number(name.slice(0, cut)) - 1;
  const rest = name.slice(cut + 1);
  return ["outer", level === 1 ? rest : level + ":" + rest];
}

async function oneLoop(loop, valueOf, token, gate, content) {
  // A list of posts with no number of its own shows as many as the settings of the content say.
  const sized = loop.plan.cm?.ps && content ? { ...loop.plan, n: await content.size() } : loop.plan;
  const plan = resolvePlan(sized, valueOf);
  const got = await gate(() => loopRows(plan, valueOf, token, content));
  if (got.failed) return { rows: [], failed: true };
  const list = plan.n > 0 ? got.rows.slice(0, plan.n) : got.rows;
  const inner = loop.loops ?? {};
  const ids = Object.keys(inner);
  const rows = await Promise.all(
    list.map(async (row) => {
      const data = { read: (name) => rowText(row, name), raw: (name) => rowRaw(row, name) };
      if (ids.length > 0) {
        const own = (path) => {
          if (path[0] !== "outer") return valueOf(path);
          const up = upPath(path[1]);
          return up[0] === "item" ? rowText(row, up[1]) : valueOf(up);
        };
        data.loops = {};
        await Promise.all(
          ids.map(async (id) => {
            data.loops[id] = await oneLoop(inner[id], own, token, gate, content);
          })
        );
      }
      return data;
    })
  );
  // What the site's own content says about the page: no such post, its new name, the row itself.
  const about = plan.cm ? { missing: got.missing === true, movedTo: got.movedTo, first: list[0] } : {};
  const page = { n: plan.one ? 1 : plan.n, x: plan.x, total: got.total, more: !plan.one && (got.more ?? (plan.n > 0 && list.length >= plan.n)) };
  return { rows, failed: false, page, ...about };
}
