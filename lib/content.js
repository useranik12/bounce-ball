import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { handleLink } from "./link.js";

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


const SITE = "d9f99a5b-4005-4d98-a844-40a49ee088ac";
/** A key is read again after this time, so a replaced one stops working. */
const KEEP_MS = 300000;
/** Requests with made-up key numbers cannot make the site ask its backend more often than this. */
const ASK_EVERY_MS = 10000;

let known = null;
let asked = 0;
let asking = null;

async function readKey() {
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  try {
    const base = new URL((process.env.SUPABASE_URL ?? "").trim());
    const url = new URL(base.pathname.replace(/\/+$/, "") + "/rest/v1/rpc/cms_read", base.origin);
    const { status, text } = await guardedFetch(
      url,
      base.origin,
      {
        method: "POST",
        headers: { apikey: key, "content-type": "application/json" },
        body: JSON.stringify({ plans: [{ op: "link", site: SITE }] })
      },
      "content",
      10000
    );
    const found = status === 200 ? JSON.parse(text).answers?.[0] : null;
    if (typeof found?.key === "string") known = { number: found.number, key: found.key, at: Date.now() };
    else if (status === 200) known = null;
    else console.error("The site's public key could not be read (" + status + ").");
  } catch {
    console.error("The site's public key could not be read. Check SUPABASE_URL and SUPABASE_ANON_KEY.");
  }
}

async function keyOf(number) {
  const current = () => (known && known.number === number && Date.now() - known.at < KEEP_MS ? known.key : null);
  if (!current()) {
    if (Date.now() - asked >= ASK_EVERY_MS) {
      asked = Date.now();
      asking = readKey();
    }
    await asking;
  }
  return current();
}

export const handleContent = (request) =>
  process.env.CONTENT_BRIDGE === "off" ? new Response(null, { status: 404 }) : handleLink(request, keyOf);
