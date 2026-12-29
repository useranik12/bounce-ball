import { createClient } from "@redis/client";

const WAIT_MS = 2000;
const KEPT_SECONDS = 86400;
const ALERT_AFTER_MS = 30000;

let client = null;
let notify = null;
let timer = null;
let told = false;
let warned = false;

/** Who is told when Redis stays down, and when it is back: (down) => Promise. */
export function watch(send) {
  notify = send;
}

const tell = (down) => {
  if (notify) Promise.resolve(notify(down)).catch(() => console.warn("The Redis alert could not be sent."));
};

function lost() {
  if (timer || told) return;
  console.warn("Redis cannot be reached: steps that send or save are refused until it is back.");
  timer = setTimeout(() => {
    timer = null;
    told = true;
    tell(true);
  }, ALERT_AFTER_MS);
  timer.unref?.();
}

function back() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!told) return;
  told = false;
  tell(false);
}

function open() {
  if (client) return client;
  const url = (process.env.REDIS_URL ?? "").trim();
  if (!url) {
    if (!warned) console.warn("REDIS_URL is not set: limits and cache stay in this process, and steps that send or save are refused.");
    warned = true;
    return null;
  }
  try {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: { connectTimeout: WAIT_MS, reconnectStrategy: (tries) => Math.min(tries * 250, 5000) }
    });
  } catch {
    console.warn("REDIS_URL is not a Redis address.");
    return null;
  }
  client.on("error", lost);
  client.on("ready", back);
  client.connect().catch(lost);
  return client;
}

async function ready() {
  const found = open();
  if (!found) return null;
  for (let waited = 0; !found.isReady && waited < WAIT_MS; waited += 50)
    await new Promise((done) => setTimeout(done, 50));
  return found.isReady ? found : null;
}

/** The answer of a command, or null when Redis is not answering: never waits for it to come back. */
async function send(args) {
  const found = open();
  if (!found?.isReady) return null;
  let limit;
  try {
    return await Promise.race([
      found.sendCommand(args),
      new Promise((_, fail) => {
        limit = setTimeout(() => fail(new Error("timeout")), WAIT_MS);
      })
    ]);
  } catch {
    lost();
    return null;
  } finally {
    clearTimeout(limit);
  }
}

const COUNT = "local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end return n";

/** Whether a key is over its limit, counted for every copy of the site; null: count in the process. */
async function over(key, max, windowMs) {
  const count = await send(["EVAL", COUNT, "1", "limit:" + key, String(windowMs)]);
  return count === null ? null : Number(count) > max;
}

// Clears that could not be written yet; they are written when Redis is back.
const unsent = new Set();

const stamps = {
  /** The stamps of these tags, "" without Redis at all, null when nobody can tell. */
  async read(tags) {
    if (!(process.env.REDIS_URL ?? "").trim()) return "";
    if (tags.length === 0) return "";
    if (unsent.size > 0) await stamps.bump([...unsent]);
    const found = await send(["MGET", ...tags.map((tag) => "stamp:" + tag)]);
    return found === null ? null : found.map((value) => value ?? "").join(",");
  },
  async bump(tags) {
    if (!(process.env.REDIS_URL ?? "").trim()) return;
    const next = Date.now() + "." + Math.random().toString(36).slice(2, 8);
    for (const tag of tags) {
      // Two days is longer than anything is kept, so an expired stamp can bring nothing old back.
      if ((await send(["SET", "stamp:" + tag, next, "EX", "172800"])) === null) unsent.add(tag);
      else unsent.delete(tag);
    }
  }
};

/** Called as the server starts (instrumentation.js): limits and cache clears go through Redis. */
export function share() {
  if (!(process.env.REDIS_URL ?? "").trim()) return;
  globalThis[Symbol.for("site.limit")] = over;
  globalThis[Symbol.for("site.stamps")] = stamps;
  open();
}

/** "new" the first time a key is claimed, "seen" after that, "down" when nobody can tell. */
export async function claim(key) {
  const found = await ready();
  if (!found) return "down";
  let limit;
  try {
    const answer = await Promise.race([
      found.sendCommand(["SET", "once:" + key, "1", "NX", "EX", String(KEPT_SECONDS)]),
      new Promise((_, fail) => {
        limit = setTimeout(() => fail(new Error("timeout")), WAIT_MS);
      })
    ]);
    return answer === null ? "seen" : "new";
  } catch {
    lost();
    return "down";
  } finally {
    clearTimeout(limit);
  }
}

export const redisState = async () => ((await ready()) ? "up" : "down");
