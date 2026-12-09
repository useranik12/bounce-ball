const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };

/** Text for a text node or attribute value. */
export function escapeValue(text) {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const SAFE_ADDRESS = /^(https?:|mailto:|tel:|\/|#|\.\/|\.\.\/)/i;

/** A link address: web, mail, phone or relative only, otherwise empty. */
export function safeAddress(raw) {
  const url = raw.trim();
  if (url === "") return "";
  return SAFE_ADDRESS.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : "";
}

const lower = (text) => text.trim().toLowerCase();
const truthy = (text) => ["true", "1", "yes", "on"].includes(lower(text));
const operandText = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

function testHolds(test, valueOf) {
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
    default:
      return false;
  }
}

/** Whether a condition group holds (an empty group holds). */
export function groupHolds(group, valueOf) {
  if (group.i.length === 0) return true;
  const test = (item) => ("m" in item ? groupHolds(item, valueOf) : testHolds(item, valueOf));
  return group.m === "all" ? group.i.every(test) : group.i.some(test);
}

/** Writes a page program out: its text, values and the parts whose conditions hold. */
export function fillProgram(program, valueOf, holds, rowsOf) {
  const check = holds ?? ((group) => groupHolds(group, valueOf));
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
              (path) => (path[0] === "item" ? row.read(path[1]) : path[0] === "outer" ? valueOf(["item", path[1]]) : valueOf(path)),
              () => true,
              (id) => row.loops?.[id]
            );
      }
    } else if (hidden === 0) {
      const value = valueOf(op.s);
      if (op.k === "url") {
        const url = safeAddress(value);
        if (url === "") out = out.replace(/ [A-Za-z_:][A-Za-z0-9_:.-]*="$/, "");
        else out += escapeValue(url) + '"';
      } else out += escapeValue(value);
    }
  }
  return out;
}

/** The address of the request, as a page shows it: its route and the query as it was sent. */
export function requestFacts(request, route) {
  const query = new URL(request.url).search.replace(/^\?/, "");
  return { url: route + (query ? "?" + query : ""), path: route, query };
}

/** A text parameter: text with only blanks counts as empty, anything else is kept as it is. */
export const paramText = (text) => (text.trim() === "" ? "" : text);

/** Page parameters: the address value when it is given once, otherwise the page's default. */
export function paramValues(request, defaults) {
  const search = new URL(request.url).searchParams;
  const values = Object.create(null);
  for (const name of Object.keys(defaults)) {
    const given = search.getAll(name);
    values[name] = paramText(given.length === 1 ? given[0] : defaults[name]);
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
 * data (the data code, for a page with query loops).
 */
export async function respond(request, program, defaults, route, options = {}) {
  const facts = requestFacts(request, route);
  const params = paramValues(request, defaults);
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
  const valueOf = ([group, name]) => {
    const source = group === "request" ? facts : group === "user" ? user : params;
    return Object.hasOwn(source, name) ? String(source[name]) : "";
  };
  const wanted = request.headers.get("x-nx-loop");
  if (wanted !== null) {
    // The browser asks for the rows of one live loop again: the same page, so the same guards, visitor and values.
    const headers = { "cache-control": NO_STORE, vary: "x-nx-loop" };
    const own = Object.hasOwn(program.loops ?? {}, wanted) ? program.loops[wanted] : undefined;
    if (!own || !own.plan.rt || !options.data) return reply(new Response(null, { status: 404, headers }));
    const only = await options.data.loadLoops({ [wanted]: own }, valueOf, seen.token ?? "");
    // A failed run is no answer: the browser keeps the rows it has.
    if (only[wanted].failed) return reply(new Response(null, { status: 503, headers }));
    const rows = fillProgram({ ops: [{ r: wanted }], loops: program.loops }, valueOf, undefined, (id) => only[id]);
    return reply(new Response(rows, { headers: { ...headers, "content-type": "text/html; charset=utf-8" } }));
  }
  // Every loop asks for its rows at once (and the loops inside their rows next), as the signed-in visitor when there is one.
  const loops = program.loops ? await options.data.loadLoops(program.loops, valueOf, seen.token ?? "") : {};
  // The count of a loop (queries.NAME.count): the rows the loop loaded (none when it failed).
  const withCounts = (path) => {
    if (path[0] !== "count") return valueOf(path);
    const found = Object.entries(program.loops ?? {}).find(([, loop]) => loop.plan.nm === path[1]);
    return String(found ? (loops[found[0]]?.rows.length ?? 0) : 0);
  };
  const html = fillProgram(program, withCounts, undefined, (id) => loops[id]);
  const live = Object.values(program.loops ?? {}).some((loop) => loop.plan.rt);
  const config = live ? options.data.realtimeConfig() : null;
  return reply(
    new Response(config ? withRealtime(html, config) : html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": NO_STORE, vary: "x-nx-loop" }
    })
  );
}
