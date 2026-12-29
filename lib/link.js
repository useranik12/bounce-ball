import { createHash, createPublicKey, verify } from "node:crypto";
import { clearTags } from "./cache.js";

const MAX_BODY = 1000000;
const MAX_AGE_SECONDS = 120;
const TAG = /^(t:[^:]{1,60}|x:[^:]{1,60}|e:[^:]{1,60}:.{1,180})$/su;
const HEADERS = { "cache-control": "no-store" };

const nonces = new Map();
const counts = new Map();

const answer = (status, body) => Response.json(body, { status, headers: HEADERS });

/** Counts one use in a one-minute window. True while it is within the limit. */
async function within(name, limit, now) {
  const over = await globalThis[Symbol.for("site.limit")]?.("link:" + name, limit, 60000);
  if (typeof over === "boolean") return !over;
  if (counts.size > 5000) for (const [key, seen] of counts) if (seen.until <= now) counts.delete(key);
  const seen = counts.get(name);
  if (!seen || seen.until <= now) {
    if (!seen && counts.size > 10000) return false;
    counts.set(name, { until: now + 60000, used: 1 });
    return true;
  }
  seen.used += 1;
  return seen.used <= limit;
}

const addressOf = (request) =>
  (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
  request.headers.get("x-real-ip") ||
  "unknown";

/** The host the signature must name: the site's own address when it is set, never a forwarded header. */
function hostOf(request) {
  try {
    if (process.env.SITE_URL) return new URL(process.env.SITE_URL).host;
  } catch {}
  return request.headers.get("host") ?? "";
}

/** The body, or null when it is larger than allowed, whatever length the request claims. */
async function bodyOf(request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.byteLength;
    if (size > MAX_BODY) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

function signed(key, text, signature) {
  try {
    const made = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
    return made.asymmetricKeyType === "ed25519" && verify(null, Buffer.from(text), made, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

/** keyOf(number): the public key with that number (SPKI, base64), or null. Nothing of the body is read before the signature passes. */
export async function handleLink(request, keyOf, now = Date.now()) {
  const refused = async () =>
    (await within("bad " + addressOf(request), 20, now)) ? answer(401, { error: "refused" }) : answer(429, { error: "busy" });
  const body = await bodyOf(request);
  if (!body) return answer(413, { error: "too_large" });
  const [number, time, nonce, signature] = ["key", "time", "nonce", "signature"].map(
    (name) => request.headers.get("x-link-" + name) ?? ""
  );
  if (!/^\d{1,9}$/.test(number) || !/^\d{10}$/.test(time) || !/^[\w-]{16,64}$/.test(nonce) || !/^[A-Za-z0-9+/]{86}==$/.test(signature))
    return refused();
  if (Math.abs(now / 1000 - Number(time)) > MAX_AGE_SECONDS) return refused();
  const key = await keyOf(Number(number));
  const text = [
    "v1", number, request.method, hostOf(request), new URL(request.url).pathname, time, nonce,
    createHash("sha256").update(body).digest("hex")
  ].join("\n");
  if (!key || !signed(key, text, signature)) return refused();
  if (!(await within("good", 120, now))) return answer(429, { error: "busy" });
  for (const [used, until] of nonces) if (until <= now) nonces.delete(used);
  if (nonces.has(nonce)) return answer(409, { error: "repeated" });
  nonces.set(nonce, now + 2 * MAX_AGE_SECONDS * 1000);
  let asked;
  try {
    asked = JSON.parse(body.toString("utf8"));
  } catch {
    return answer(400, { error: "bad_request" });
  }
  if (asked?.op === "hello") return answer(200, { ok: true, version: 1 });
  if (asked?.op !== "refresh") return answer(400, { error: "bad_request" });
  const { tags } = asked;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 64 || !tags.every((tag) => typeof tag === "string" && TAG.test(tag)))
    return answer(400, { error: "bad_request" });
  await clearTags(tags);
  return answer(200, { ok: true });
}
