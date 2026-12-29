import { revalidateTag, unstable_cache } from "next/cache";

// How long rows are kept (CACHE_SECONDS, 0 keeps nothing) and which batch of them is current
// (CACHE_VERSION: a new value drops everything kept). Both are read when the server starts.
const asked = (process.env.CACHE_SECONDS ?? "").trim();
const LIFE_SECONDS = /^\d{1,5}$/.test(asked) ? Math.min(Number(asked), 86400) : 300;
const VERSION = (process.env.CACHE_VERSION ?? "").trim().slice(0, 40);
const MAX_KEY = 200;

// Pages and the refresh route may be bundled apart, so what they share lives on the process.
const shared = (globalThis[Symbol.for("site.cache")] ??= { running: new Map(), cleared: 0 });

/** Carries an answer that must not be kept out of the cache call: a throw is never stored. */
class NotKept extends Error {
  constructor(answer) {
    super("not kept");
    this.answer = answer;
  }
}

/**
 * The answer of one read: { rows, failed }. "values" are the checked values the read depends on, and
 * "load" gets them and nothing else: kept rows are always what a signed-out visitor may see, so a
 * read that carries a visitor's token must never come through here.
 * Failures and empty answers are not kept, or a stranger could fill the disk with made-up addresses.
 */
export async function keptRows({ id, values, tags, load, keep = true }) {
  const key = JSON.stringify([id, values]);
  const read = () => {
    const now = shared.running.get(key);
    if (now) return now;
    const started = Promise.resolve()
      .then(() => load(values))
      .finally(() => {
        if (shared.running.get(key) === started) shared.running.delete(key);
      });
    shared.running.set(key, started);
    return started;
  };
  if (!keep || LIFE_SECONDS === 0 || values.join("").length > MAX_KEY) return read();
  // The stamps change when a tag is cleared, on any copy of the site. Unknown: keep nothing.
  const stamp = await globalThis[Symbol.for("site.stamps")]?.read(tags);
  if (stamp === null) return read();
  const kept = unstable_cache(
    async () => {
      const cleared = shared.cleared;
      const answer = await read();
      // Rows asked for before a refresh may be the old ones: show them once, keep them never.
      if (answer.failed || answer.rows.length === 0 || cleared !== shared.cleared) throw new NotKept(answer);
      return { at: Date.now(), answer };
    },
    [key, stamp ?? "", VERSION],
    { tags, revalidate: LIFE_SECONDS }
  );
  try {
    const { at, answer } = await kept();
    // The framework may hand out an expired entry once while it loads a new one.
    return Date.now() - at > LIFE_SECONDS * 1000 ? await read() : answer;
  } catch (error) {
    if (error instanceof NotKept) return error.answer;
    throw error;
  }
}

/** Clears every kept answer that carries one of these tags, at once. */
export async function clearTags(tags) {
  shared.cleared += 1;
  shared.running.clear();
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  await globalThis[Symbol.for("site.stamps")]?.bump(tags);
}
