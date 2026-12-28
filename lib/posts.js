import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import designs from "../content/designs/index.js";
import { lists, templates } from "../content/designs/choice.js";
import site from "../content/site.js";
import { keptRows } from "./cache.js";
import { MAP_BLOCK, chooseContent, cmsTermRows, contentPlace, contentRows, formerSlug, listPath, mapPosts, mapTerms, movedPlan, planContent, postHtml, withEntryHead } from "./entries.js";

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


const MOST_PLANS = 20;
const MAX_ANSWER = 8000000;
/** Pages of a list further on are read each time: a stranger can count as far as they like. */
const KEPT_PAGES = 50;
const SEARCHES_A_MINUTE = 30;
const POSTS_PER_PAGE = 10;

export { MAP_BLOCK };
export const siteUrl = () => (process.env.SITE_URL || site.url).trim().replace(/\/+$/, "");

// ------------------------------------------------------------------ the backend

async function send(plans) {
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  const base = new URL((process.env.SUPABASE_URL ?? "").trim());
  const url = new URL(base.pathname.replace(/\/+$/, "") + "/rest/v1/rpc/cms_read", base.origin);
  const { status, text } = await guardedFetch(
    url,
    base.origin,
    {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ plans })
    },
    "content",
    MAX_ANSWER
  );
  if (status !== 200) throw new Error("status " + status);
  const { answers } = JSON.parse(text);
  if (!Array.isArray(answers) || answers.length !== plans.length) throw new Error("an odd answer");
  return answers;
}

let waiting = null;

/** The answer to one question. Questions that come up within a few milliseconds share a request. */
export function ask(plan) {
  if (!waiting || waiting.plans.length >= MOST_PLANS) {
    const batch = { plans: [] };
    batch.answers = new Promise((resume) => setTimeout(resume, 3)).then(() => {
      if (waiting === batch) waiting = null;
      return send(batch.plans);
    });
    waiting = batch;
  }
  const { plans, answers } = waiting;
  const at = plans.push(plan) - 1;
  return answers.then((all) => all[at]);
}

/** An answer, kept while it says something: { answer, failed }. */
async function kept(id, values, tags, plan, keep, shape = (answer) => answer) {
  const got = await keptRows({
    id,
    values,
    tags,
    keep,
    load: async () => {
      try {
        const answer = await shape(await ask(plan));
        const empty = answer === null || answer === undefined || answer.movedTo || (Array.isArray(answer) && answer.length === 0);
        return { rows: empty ? [] : [0], answer, failed: false };
      } catch (error) {
        console.error("The content could not be read: " + (error instanceof Error ? error.message : "unknown"));
        return { rows: [], answer: null, failed: true };
      }
    }
  });
  return got;
}

export const facts = () => kept("site", [], ["t:site"], { op: "site" }, true);

function read(plan) {
  if (plan.op === "one") return kept("one", [plan.slug], ["e:post:" + plan.slug, "x:author"], plan, true);
  if (plan.op === "terms") {
    const { slug, ...rest } = plan;
    return kept(JSON.stringify(rest), slug === undefined ? [] : [slug], ["x:" + plan.kind], plan, true);
  }
  const { term, author, search, ...rest } = plan;
  const id = JSON.stringify([rest, term?.kind ?? (author ? "author" : "")]);
  return kept(id, [term?.slug ?? author ?? ""], ["t:post"], plan, !search && plan.offset <= KEPT_PAGES * plan.limit);
}

export const siteOf = (found) => ({
  facts: found,
  name: site.name,
  url: siteUrl(),
  file: (file) => (site.linked && file.library ? "/media/" + file.library + "/" + encodeURIComponent(file.name) : "")
});

/** What a read gives a loop: { rows, failed, missing, movedTo }. */
async function rowsOf(plan, asked = null) {
  const [got, known] = await Promise.all([asked ?? read(plan), facts()]);
  if (got.failed || known.failed || !known.answer) return { rows: [], failed: true };
  const found = contentRows(plan, got.answer, siteOf(known.answer));
  const moved = found.missing && !found.movedTo ? movedPlan(plan) : null;
  if (moved) {
    const to = await ask(moved).catch(() => null);
    if (typeof to === "string") found.movedTo = to;
  }
  for (const row of found.rows) if ("content" in row) row.content = postHtml(row.content);
  return { ...found, failed: false };
}

// ------------------------------------------------------------------ the loops of a page

const searches = { minute: 0, by: new Map() };

/** Searches are never kept, so each visitor may only ask for so many. */
function maySearch(visitor) {
  const minute = Math.floor(Date.now() / 60000);
  if (searches.minute !== minute || searches.by.size > 10000) {
    searches.minute = minute;
    searches.by.clear();
  }
  const count = (searches.by.get(visitor) ?? 0) + 1;
  searches.by.set(visitor, count);
  return count <= SEARCHES_A_MINUTE;
}

const textOf = (operand, valueOf) =>
  operand.map((part) => (typeof part === "string" ? part : valueOf(part))).join("");

/** The post a request was already asked about, so a name that does not exist is not read twice. */
const asked = new WeakMap();

/** Runs the content loops of one request: plan is a loop's plan with its rows and offset worked out. */
export function contentLoops(request) {
  const visitor = (request.headers.get("x-forwarded-for") ?? "").split(",").at(-1).trim();
  const run = async (plan, valueOf) => {
    const query = { ...plan.cm, single: plan.one, limit: plan.n, countTotal: plan.ct === true };
    const wanted = planContent(
      query,
      { slug: textOf(plan.cm.slug, valueOf), search: textOf(plan.cm.search, valueOf) },
      { offset: plan.x, body: plan.cm.body === true }
    );
    if (!wanted) return { rows: [], failed: false, ...(query.pick === "all" ? {} : { missing: true }) };
    if (wanted.search && !maySearch(visitor)) return { rows: [], failed: true };
    const early = wanted.op === "one" ? asked.get(request) : null;
    const found = await rowsOf(wanted, early && early.slug === wanted.slug ? early.got : null);
    if (wanted.op !== "terms" || found.failed || found.missing) return found;
    const { rows, hasMore, total } = cmsTermRows(query, found.rows, plan.x);
    return { ...found, rows, more: hasMore, total };
  };
  run.size = async () => (await facts()).answer?.postsPerPage ?? POSTS_PER_PAGE;
  return run;
}

// ------------------------------------------------------------------ the CMS actions of a flow

export async function actionRead(type, params, visitor) {
  const text = (key) => (params[key] ?? "").trim();
  const count = (key) => Math.max(0, Math.trunc(Number(params[key])) || 0);
  const single = type === "cms.post" || type === "cms.open";
  const nothing = { data: single ? null : [] };
  const entry = type === "cms.open" ? text("kind") : "post";
  let plan;
  if (single && entry === "post") plan = text("slug") ? { op: "one", slug: text("slug") } : null;
  else if (type === "cms.open") plan = text("slug") ? { op: "terms", kind: entry === "tag" ? "tag" : "category", slug: text("slug") } : null;
  else if (type === "cms.terms") plan = { op: "terms", kind: text("kind") === "tag" ? "tag" : "category" };
  else {
    const search = type === "cms.search";
    if (search && text("words").length < 2) return nothing;
    const which = text("which");
    const pick = search ? (text("category") ? "category" : "all") : ["category", "tag", "author"].includes(which) ? which : "all";
    const limit = count("limit") || ((await facts()).answer?.postsPerPage ?? POSTS_PER_PAGE);
    plan = planContent(
      { show: "posts", pick, featured: text("featured") === "true", stickyFirst: text("stickyFirst") === "true", order: text("order") === "oldest" ? "oldest" : "newest", countTotal: false, single: false, limit },
      { slug: search ? text("category") : text("name"), search: search ? text("words") : "" },
      { offset: count("skip"), body: text("body") === "true" }
    );
  }
  if (!plan) return nothing;
  if (type === "cms.search" && !maySearch(visitor)) return { refused: "Too many searches. Try again shortly.", status: 429 };
  const found = await rowsOf(plan);
  if (found.failed) return { refused: "The content could not be read.", status: 502 };
  const rows = found.missing ? [] : found.rows;
  if (!single) return { data: rows };
  if (type === "cms.post") return { data: rows[0] ?? null };
  return rows[0]?.url ? { data: null, go: rows[0].url, tab: params.newTab === "true" } : { refused: "That page could not be found.", status: 404 };
}

// ------------------------------------------------------------------ the page itself

const isPage = (raw) => raw !== null && /^\d{1,6}$/.test(raw) && Number(raw) >= 1;

/** What the content says about the page: { missing, moved, row, searching }. */
export function pageState(program, loops, request) {
  const search = new URL(request.url).searchParams;
  let state = null;
  let searching = false;
  for (const [id, loop] of Object.entries(program.loops ?? {})) {
    const { cm, pg, one } = loop.plan;
    const got = loops[id];
    if (!cm) continue;
    if (cm.sp && (search.get(cm.sp) ?? "").trim() !== "") searching = true;
    if (!got || got.failed || state?.missing) continue;
    if (pg && !one && isPage(search.get(pg)) && got.rows.length === 0) state = { missing: true };
    else if (cm.p) {
      if (got.missing) state = { missing: true, ...(got.movedTo ? { moved: { param: cm.p, to: got.movedTo } } : {}) };
      else if (!state?.row) state = { missing: false, row: cm.pick === "one" ? (got.first ?? null) : null };
    }
  }
  return { missing: false, row: null, ...state, searching };
}

const goTo = (path) =>
  new Response(null, { status: 308, headers: { location: path, "cache-control": "private, no-store" } });

/** The address of the page with one part of it under its new name, or null. */
function movedPath(path, values, moved) {
  const from = moved && Object.hasOwn(values, moved.param) ? values[moved.param] : "";
  if (!from || from === moved.to) return null;
  const parts = path.split("/");
  const at = parts.lastIndexOf(encodeURIComponent(from));
  if (at < 0) return null;
  parts[at] = encodeURIComponent(moved.to);
  return parts.join("/");
}

async function notFoundPage() {
  const { notFound } = await import("../content/index.js");
  return new Response((await notFound()).default, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}

/** The answer in place of a page that does not exist, or null when it does. */
export async function leave(state, path, values) {
  if (!state.missing) return null;
  const next = movedPath(path, values, state.moved);
  return next ? goTo(next) : notFoundPage();
}

/** The page with what the content says of it in its head. A shared picture needs its whole address. */
export function headed(html, page, state) {
  if (!state.row && !state.searching) return html;
  const picture = state.row?.seo_image;
  const row = typeof picture === "string" && picture.startsWith("/") ? { ...state.row, seo_image: siteUrl() + picture } : state.row;
  return withEntryHead(html, page, row, state.searching);
}

/**
 * The answer of the page the post of this address was given as its design, or of the page at the
 * address (own). must: the sign-in the address asks for, which every design keeps.
 */
export async function designed(request, { path, values }, name, must, own) {
  const slug = values[name];
  const got = read({ op: "one", slug });
  asked.set(request, { slug, got });
  const [{ answer }] = await Promise.all([got, facts()]);
  const id = answer?.design;
  if (!id || !Object.hasOwn(designs, id)) return own();
  const { answer: draw } = await designs[id]();
  return draw(request, path, values[name], must);
}

/**
 * The answer at an address of the content that no page has: the page its template makes, or where
 * the content is now. null: the content has nothing there.
 */
async function placed(path, request) {
  const { answer: known, failed } = await facts();
  if (failed) return later();
  if (!known) return null;
  const answerTo = async (plan) => {
    if (plan.op === "moved") return ask(plan);
    const got = await (plan.op === "map" ? kept("ids", [String(plan.offset)], ["t:post"], plan, true) : read(plan));
    if (got.failed) throw new Error("no answer");
    if (plan.op === "one") asked.set(request, { slug: plan.slug, got });
    return got.answer;
  };
  let place;
  try {
    place = await contentPlace(path, siteOf(known), answerTo);
  } catch {
    return later();
  }
  if (!place) return null;
  if (place.redirect) return goTo(place.redirect);
  const given = place.kind === "post" && place.design && Object.hasOwn(designs, place.design) ? place.design : null;
  const id = given ?? chooseContent(templates, place)?.id;
  const load = place.kind === "post" ? designs[id] : lists[id + ":" + place.kind];
  if (!load) return null;
  const { answer: draw } = await load();
  return draw(request, path.replace(/(.)\/$/, "$1"), place.slug, {});
}

const later = () =>
  new Response("Try again shortly.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "30" }
  });

/** One part of the sitemap: { posts, terms, total }, or null while the content cannot be read. */
export async function siteMap(block) {
  const named = async (kind) => {
    const [got, known] = await Promise.all([read({ op: "terms", kind }), facts()]);
    return got.failed || !known.answer ? null : mapTerms(got.answer ?? [], kind, siteOf(known.answer));
  };
  const shape = async (answer) => {
    const known = await facts();
    if (!answer || !known.answer) throw new Error("no answer");
    return { posts: mapPosts(answer, siteOf(known.answer)), total: answer.total };
  };
  const offset = block * MAP_BLOCK;
  const [known, map, ...terms] = await Promise.all([
    facts(),
    kept("map", [String(block)], ["t:post", "t:site", "x:author"], { op: "map", offset }, true, shape),
    named("category"),
    named("tag")
  ]);
  if (known.answer?.seo?.sitemap === false) return { posts: [], terms: [], total: 0 };
  if (map.failed || terms.includes(null)) return null;
  return { ...map.answer, terms: [{ path: listPath(known.answer) }, ...terms.flat()] };
}

/** The answer at an address no page has: content, or where a post of an earlier form is now. Or null. */
export async function former(path, request) {
  const found = await placed(path, request);
  return found ?? earlier(path);
}

async function earlier(path) {
  const { answer } = await facts();
  if (!answer?.permalinks?.previous?.length) return null;
  const slug = formerSlug(path, answer);
  if (!slug) return null;
  let found = await rowsOf({ op: "one", slug });
  if (found.movedTo) found = await rowsOf({ op: "one", slug: found.movedTo });
  const url = found.rows[0]?.url;
  return url && url !== path ? goTo(url) : null;
}

/** A file of the content by its id in the library, as the media list names files, or null. */
export async function fileOf(id) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const { answer: file } = await kept("file", [id], ["t:post"], { op: "file", id }, true);
  if (!file) return null;
  const seen = /^(image|video|audio)\//.test(file.mime) || file.mime === "application/pdf";
  return { key: file.key, mime: file.mime, name: file.name, attachment: !seen };
}
