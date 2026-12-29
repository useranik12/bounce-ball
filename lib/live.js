const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };

/** Text for a text node or attribute value. */
export function escapeValue(text) {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const UNSAFE_CSS = /[{};<>\\]|\/\*|\*\/|@import|expression\(|javascript:/i;

/** A value written into an inline style: empty when it could end the declaration or open another. */
export function cssValue(raw) {
  return UNSAFE_CSS.test(raw) ? "" : escapeValue(raw);
}

const SAFE_ADDRESS = /^(https?:|mailto:|tel:|\/|#|\.\/|\.\.\/)/i;

/** A link address: web, mail, phone or relative only, otherwise empty. */
export function safeAddress(raw) {
  // A browser skips control characters: "java<tab>script:" runs there.
  const url = raw.replace(/\p{Cc}/gu, "").trim();
  if (url === "") return "";
  return SAFE_ADDRESS.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : "";
}

const lower = (text) => text.trim().toLowerCase();
/** A number or a date as a number to compare; null when it is neither (the builder's rule, on text). */
const measure = (text) => {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (Number.isFinite(n)) return n;
  // Only a written-out ISO date: other date texts are read differently by each engine.
  const d = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(t) ? Date.parse(t) : NaN;
  return Number.isFinite(d) ? d : null;
};
const truthy = (text) => ["true", "1", "yes", "on"].includes(lower(text));
const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

const TEXT_OPS = ["equals", "notEquals", "contains", "notContains", "startsWith", "endsWith", "isEmpty", "isNotEmpty", "isTrue", "isFalse"];
const isTyped = (operand) => operand.length === 1 && typeof operand[0] !== "string" && (operand[0][0] === "val" || operand[0][0] === "rv" || operand[0][0] === "orv");
const operandValue = (operand, valueOf) => (isTyped(operand) ? valueOf(operand[0]) : operandText(operand, valueOf));

/** Whether the element a flow condition names has the class, ID or attribute (the browser only). */
function elementHolds(test, valueOf) {
  const name = operandText(test.l, valueOf);
  let found = false;
  const el = typeof document === "undefined" ? null : document.querySelector('[data-nid="' + test.e.t.replace(/[^A-Za-z0-9_-]/g, "") + '"]');
  if (el && name !== "") {
    if (test.e.k === "class") found = el.classList.contains(name);
    else if (test.e.k === "id") found = el.id === name;
    else if (!["class", "id", "data-nid"].includes(name.toLowerCase())) {
      const value = el.getAttribute(name);
      const wanted = operandText(test.r, valueOf);
      found = value !== null && (wanted === "" || lower(value) === lower(wanted));
    }
  }
  return test.o === "notHas" ? !found : found;
}

function testHolds(test, valueOf, judge) {
  if (test.e) return elementHolds(test, valueOf);
  if (judge && (!TEXT_OPS.includes(test.o) || isTyped(test.l) || isTyped(test.r)))
    return judge(test.o, operandValue(test.l, valueOf), operandValue(test.r, valueOf));
  const left = operandText(test.l, valueOf);
  const right = operandText(test.r, valueOf);
  switch (test.o) {
    case "isEmpty":
      return left.trim() === "";
    case "isNotEmpty":
      return left.trim() !== "";
    case "isTrue":
      return truthy(left);
    case "isFalse":
      return !truthy(left);
    case "equals":
      return lower(left) === lower(right);
    case "notEquals":
      return lower(left) !== lower(right);
    case "contains":
      return lower(left).includes(lower(right));
    case "notContains":
      return !lower(left).includes(lower(right));
    case "startsWith":
      return lower(left).startsWith(lower(right));
    case "endsWith":
      return lower(left).endsWith(lower(right));
    case "greaterThan":
    case "lessThan": {
      const a = measure(left);
      const b = measure(right);
      if (a === null || b === null) return false;
      return test.o === "greaterThan" ? a > b : a < b;
    }
    default:
      return false;
  }
}

/** Whether a condition group holds (an empty group holds). */
export function groupHolds(group, valueOf, judge) {
  if (group.i.length === 0) return true;
  const test = (item) => ("m" in item ? groupHolds(item, valueOf, judge) : testHolds(item, valueOf, judge));
  const held = group.m === "all" ? group.i.every(test) : group.i.some(test);
  return group.n ? !held : held;
}

/** Writes a page program out: its text, values and the parts whose conditions hold. */
/** A read of a row further out, by the name the cut gave it: "col" is the row around, "2:col" the one around that. One level in: the row around becomes "item". */
function upPath(name) {
  const cut = name.indexOf(":");
  if (cut < 0) return ["item", name];
  const level = Number(name.slice(0, cut)) - 1;
  const rest = name.slice(cut + 1);
  return ["outer", level === 1 ? rest : level + ":" + rest];
}

/** The same one level in for a typed (raw) read: the row around becomes "rv". */
function upTyped(name) {
  const cut = name.indexOf(":");
  if (cut < 0) return ["rv", name];
  const level = Number(name.slice(0, cut)) - 1;
  const rest = name.slice(cut + 1);
  return ["orv", level === 1 ? rest : level + ":" + rest];
}

export function fillProgram(program, valueOf, holds, rowsOf, judge) {
  const check = holds ?? ((group) => groupHolds(group, valueOf, judge));
  let out = "";
  const stack = [];
  let hidden = 0;
  for (const op of program.ops) {
    if (typeof op === "string") {
      if (hidden === 0) out += op;
    } else if (op === null) {
      if (stack.pop()) hidden -= 1;
    } else if ("w" in op) {
      const hides = hidden > 0 || !check(op.w);
      stack.push(hides);
      if (hides) hidden += 1;
    } else if ("r" in op) {
      const loop = program.loops?.[op.r];
      const got = hidden === 0 && loop ? rowsOf?.(op.r) : undefined;
      if (loop && got) {
        if (got.failed) out += loop.fb;
        else
          for (const row of got.rows)
            out += fillProgram(
              { ops: loop.body, loops: loop.loops },
              (path) => (path[0] === "item" ? row.read(path[1]) : path[0] === "rv" ? (row.raw ? row.raw(path[1]) : row.read(path[1])) : path[0] === "outer" ? valueOf(upPath(path[1])) : path[0] === "orv" ? valueOf(upTyped(path[1])) : valueOf(path)),
              holds,
              (id) => row.loops?.[id],
              judge
            );
      }
    } else if (hidden === 0) {
      const value = valueOf(op.s);
      if (op.k === "url") {
        const url = safeAddress(value);
        if (url === "") out = out.replace(/ [A-Za-z_:][A-Za-z0-9_:.-]*="$/, "");
        else out += escapeValue(url) + '"';
      } else if (op.k === "raw") out += value;
      else if (op.k === "css") out += cssValue(value);
      else out += escapeValue(value);
    }
  }
  return out;
}

/** The address of the request, as a page shows it: its route and the query as it was sent. */
export function requestFacts(request, route) {
  const query = new URL(request.url).search.replace(/^\?/, "");
  return { url: route + (query ? "?" + query : ""), path: route, query };
}

/** The values only the browser knows (page state, app state, kept results); the rest the server fills. */
const BROWSER = ["state", "app", "results", "item", "rv", "outer", "orv", "count", "lit"];
const isRequestPath = (path) => !BROWSER.includes(path[0]);

/** A group with its request-only tests decided now (a fixed true or false test) and request values inside the rest written as text. */
function settleGroup(group, valueOf, judge) {
  return {
    m: group.m,
    ...(group.n ? { n: true } : {}),
    i: group.i.map((item) => {
      if ("m" in item) return settleGroup(item, valueOf, judge);
      const paths = [...item.l, ...item.r].filter((part) => typeof part !== "string");
      if (paths.every(isRequestPath))
        return { o: testHolds(item, valueOf, judge) ? "isTrue" : "isFalse", l: ["true"], r: [] };
      const text = (operand) => operand.map((part) => (typeof part === "string" || !isRequestPath(part) ? part : String(valueOf(part))));
      return { o: item.o, l: text(item.l), r: text(item.r) };
    })
  };
}

/** Ops the browser fills again, with the request values of this request written in (a part on request values alone is decided here). */
function settleOps(ops, valueOf, judge) {
  const out = [];
  const frames = [];
  let skipping = 0;
  for (const op of ops) {
    if (skipping > 0) {
      if (op === null) skipping -= 1;
      else if (typeof op === "object" && "w" in op) skipping += 1;
      continue;
    }
    if (op === null) {
      if (!frames.pop()) out.push(null);
    } else if (typeof op === "string") out.push(op);
    else if ("w" in op) {
      const paths = [];
      const walk = (group) => group.i.forEach((item) => ("m" in item ? walk(item) : paths.push(...item.l, ...item.r)));
      walk(op.w);
      if (paths.every((part) => typeof part === "string" || isRequestPath(part))) {
        if (groupHolds(op.w, valueOf, judge)) frames.push(true);
        else skipping = 1;
      } else {
        frames.push(false);
        out.push({ w: settleGroup(op.w, valueOf, judge) });
      }
    } else if ("s" in op && isRequestPath(op.s)) out.push({ s: ["lit", String(valueOf(op.s))], k: op.k });
    else out.push(op);
  }
  return out;
}

/** The page's saved state data with this request's values written in. */
function settleData(data, valueOf, judge) {
  const attrs = {};
  for (const [key, list] of Object.entries(data.attrs ?? {}))
    attrs[key] = list.map((binding) => ({ n: binding.n, o: settleOps(binding.o, valueOf, judge) }));
  const loops = {};
  for (const [id, loop] of Object.entries(data.loops ?? {}))
    loops[id] = { ...loop, body: settleOps(loop.body, valueOf, judge) };
  return {
    ...data,
    attrs,
    loops,
    regions: (data.regions ?? []).map((region) => ({
      c: settleGroup(region.c, valueOf, judge),
      o: settleOps(region.o, valueOf, judge),
      p: region.p
    }))
  };
}

/** The data as one script tag: nothing in it can close the tag or break a line of script. */
export function stateTag(data) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028").replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  return '<script type="application/json" id="nx-state">' + json + "</script>";
}

/** A text parameter: text with only blanks counts as empty, anything else is kept as it is. */
export const paramText = (text) => (text.trim() === "" ? "" : text);

/** Page parameters: what the address itself gives, else a query value given once, else the page's default. */
export function paramValues(request, defaults, address = {}) {
  const search = new URL(request.url).searchParams;
  const values = Object.create(null);
  for (const name of Object.keys(defaults)) {
    const given = search.getAll(name);
    values[name] = Object.hasOwn(address, name) ? address[name] : paramText(given.length === 1 ? given[0] : defaults[name]);
  }
  return values;
}

/** The page's own address with its single-valued query, for sending a visitor back after sign-in. */
export function hereOf(request, route) {
  const search = new URL(request.url).searchParams;
  const kept = new URLSearchParams();
  for (const key of new Set(search.keys())) {
    const given = search.getAll(key);
    if (given.length === 1) kept.append(key, given[0]);
  }
  const query = kept.toString();
  return route + (query ? "?" + query : "");
}

/**
 * What the time tags show: the builder's own text of the moment, in UTC (the live site shows no
 * other zone). iso is the instant, date is YYYY-MM-DD, time is HH:MM:SS (24 hours), year is the year.
 */
export function nowValues(at) {
  const pad = (n, width = 2) => String(n).padStart(width, "0");
  const date = pad(at.getUTCFullYear(), 4) + "-" + pad(at.getUTCMonth() + 1) + "-" + pad(at.getUTCDate());
  const time = pad(at.getUTCHours()) + ":" + pad(at.getUTCMinutes()) + ":" + pad(at.getUTCSeconds());
  return { iso: at.toISOString(), date, time, year: date.slice(0, 4) };
}

/** What a signed-in visitor's tags show; empty fields while nobody is signed in. */
export function userValues(user) {
  return {
    id: user?.id ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    emailVerified: String(user?.emailVerified ?? false),
    name: user?.name ?? "",
    avatarUrl: user?.avatarUrl ?? "",
    role: user?.role ?? "",
    loggedIn: String(user !== null && user !== undefined)
  };
}

const NO_STORE = "private, no-store";

/** What the page's actions read of it, for its script. */
function withScope(html, reads, valueOf) {
  const scope = {};
  for (const [path, slot] of reads) {
    const keys = path.split(".");
    const last = keys.pop();
    let at = scope;
    for (const key of keys) at = at[key] ??= {};
    at[last] = valueOf(slot);
  }
  const tag = '<script type="application/json" id="nx-scope">' + JSON.stringify(scope).replace(/</g, "\\u003c") + "</script>";
  const end = html.lastIndexOf("</body>");
  return end < 0 ? html + tag : html.slice(0, end) + tag + html.slice(end);
}

/** queries.LOOP.FIELD as the loop ran for this request. */
function queryValue(program, loops, name) {
  const [loop, field] = name.split(".");
  const found = Object.entries(program.loops ?? {}).find(([, one]) => one.plan.nm === loop);
  const got = found ? loops[found[0]] : undefined;
  const count = got?.rows.length ?? 0;
  const limit = got?.page?.n ?? 0;
  const offset = got?.page?.x ?? 0;
  const total = Math.max(got?.page?.total ?? 0, count);
  const values = {
    count, total, limit, offset,
    page: limit ? Math.floor(offset / limit) + 1 : 1,
    pages: limit ? Math.max(1, Math.ceil(total / limit)) : 1,
    hasMore: Boolean(got?.page?.more)
  };
  return values[field];
}

/** The page with the project's address and public key for its live loops, and the script that reads them. */
function withRealtime(html, config) {
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  const tags = '<script type="application/json" id="nx-realtime">' + json + '</script><script type="module" src="/js/realtime.js"></script>';
  const end = html.lastIndexOf("</body>");
  return end < 0 ? html + tags : html.slice(0, end) + tags + html.slice(end);
}

/**
 * The answer for one request to a page that shows per-request values or needs a session.
 * options: session (async request to { user, setCookies, token }), requires (sign-in needed), login
 * (the login page's address), entry (this is the login page), after (where a signed-in visitor goes),
 * data (the data code, for a page with query loops), content (the code of the site's own content, for a page
 * that shows some) and page (its name, and whether that is its title), address (the parameters its address gives), calc (works out a tag that is an expression).
 */
export async function respond(request, program, defaults, route, options = {}) {
  const facts = requestFacts(request, route);
  const params = paramValues(request, defaults, options.address);
  const seen = options.session ? await options.session(request) : { user: null, setCookies: [] };
  const reply = (response) => {
    for (const line of seen.setCookies) response.headers.append("set-cookie", line);
    return response;
  };
  const go = (location) =>
    reply(new Response(null, { status: 307, headers: { location, "cache-control": NO_STORE } }));
  if (options.requires && !seen.user)
    return go(options.login + "?next=" + encodeURIComponent(hereOf(request, route)));
  if (options.entry && seen.user && options.after) return go(options.after);
  const user = userValues(seen.user);
  // The moment is read here, for this request: never when the module loads or the site is built.
  const at = options.now ? options.now() : new Date();
  const clock = nowValues(at);
  const state = options.state;
  const valueOf = ([group, name]) => {
    if (state && (group === "state" || group === "app" || group === "results"))
      return Object.hasOwn(state.values, group + "." + name) ? state.values[group + "." + name] : "";
    if (group === "data")
      return state ? (state.tag ?? stateTag(settleData(state.data, valueOf, options.calc?.holds))) : "";
    if (group === "calc") return options.calc ? options.calc(name, at, facts, params, seen.user) : "";
    if (group === "val") return options.calc ? options.calc.value(name, at, facts, params, seen.user) : undefined;
    const source = group === "request" ? facts : group === "user" ? user : group === "now" ? clock : params;
    return Object.hasOwn(source, name) ? String(source[name]) : "";
  };
  const content = options.content?.contentLoops(request);
  const wanted = request.headers.get("x-nx-loop");
  if (wanted !== null) {
    // The browser asks for the rows of one live loop again: the same page, so the same guards, visitor and values.
    const headers = { "cache-control": NO_STORE, vary: "x-nx-loop, x-nx-refresh, x-nx-values" };
    const own = Object.hasOwn(program.loops ?? {}, wanted) ? program.loops[wanted] : undefined;
    const asked = request.headers.get("x-nx-refresh");
    // A Refresh Query action of the page: the loop runs with the query that action saved.
    const refresh = asked !== null && own?.rf && Object.hasOwn(own.rf, asked) ? own.rf[asked] : undefined;
    if (asked !== null && !refresh) return reply(new Response(null, { status: 404, headers }));
    if (!own || !(own.plan.rt || refresh || program.rb) || !options.data) return reply(new Response(null, { status: 404, headers }));
    let given = [];
    if (refresh) {
      const text = request.headers.get("x-nx-values");
      if (text !== null && text.length > 8000) return reply(new Response(null, { status: 400, headers }));
      if (text !== null) {
        try {
          given = JSON.parse(decodeURIComponent(text));
        } catch {
          given = null;
        }
        const fine =
          Array.isArray(given) && given.length <= 200 &&
          given.every((v) => typeof v === "string" && v.length <= 5000 && !v.includes("{{"));
        // Bad values are refused whole, as the builder's server does.
        if (!fine) return reply(new Response(null, { status: 400, headers }));
      }
    }
    const slotted = refresh
      ? ([group, name]) =>
          group === "slot"
            ? refresh.sends.includes(Number(name))
              ? given[Number(name)] ?? ""
              : refresh.fixed[Number(name)] ?? ""
            : valueOf([group, name])
      : valueOf;
    const target = refresh ? { ...own, plan: refresh.plan } : own;
    const only = await options.data.loadLoops({ [wanted]: target }, slotted, seen.token ?? "", content);
    // A failed live reload is no answer: the browser keeps the rows it has. A refresh draws the loop's fallback.
    if (only[wanted].failed && !refresh) return reply(new Response(null, { status: 503, headers }));
    const rows = fillProgram({ ops: [{ r: wanted }], loops: program.loops }, valueOf, undefined, (id) => only[id], options.calc?.holds);
    return reply(new Response(rows, { headers: { ...headers, "content-type": "text/html; charset=utf-8" } }));
  }
  // Every loop asks for its rows at once (and the loops inside their rows next), as the signed-in visitor when there is one.
  const loops = program.loops ? await options.data.loadLoops(program.loops, valueOf, seen.token ?? "", content) : {};
  const about = options.content?.pageState(program, loops, request);
  const elsewhere = about ? await options.content.leave(about, route, options.address ?? {}) : null;
  if (elsewhere) return reply(elsewhere);
  // The count of a loop (queries.NAME.count): the rows the loop loaded (none when it failed).
  const withCounts = (path) => {
    if (path[0] === "pager") {
      const pager = program.pagers[path[1]];
      return options.pager(pager, loops[pager.l], facts.query);
    }
    if (path[0] !== "count") return valueOf(path);
    const found = Object.entries(program.loops ?? {}).find(([, loop]) => loop.plan.nm === path[1]);
    return String(found ? (loops[found[0]]?.rows.length ?? 0) : 0);
  };
  const filled = fillProgram(program, withCounts, undefined, (id) => loops[id], options.calc?.holds);
  const headed = about ? options.content.headed(filled, options.page, about) : filled;
  // Counts stay numbers and the visitor's flags stay true or false, so an expression tests them right.
  const read = (path) => {
    if (path[0] === "queries") return queryValue(program, loops, path[1]);
    const value = withCounts(path);
    return path[0] === "user" && (path[1] === "loggedIn" || path[1] === "emailVerified") ? value === "true" : value;
  };
  const html = program.scope ? withScope(headed, program.scope, read) : headed;
  const live = Object.values(program.loops ?? {}).some((loop) => loop.plan.rt);
  const config = live ? options.data.realtimeConfig() : null;
  return reply(
    new Response(config ? withRealtime(html, config) : html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": NO_STORE, vary: "x-nx-loop" }
    })
  );
}
