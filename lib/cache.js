import { revalidateTag, unstable_cache } from "next/cache";

const LIFE_SECONDS = 300;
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
  if (!keep || values.join("").length > MAX_KEY) return read();
  const kept = unstable_cache(
    async () => {
      const cleared = shared.cleared;
      const answer = await read();
      // Rows asked for before a refresh may be the old ones: show them once, keep them never.
      if (answer.failed || answer.rows.length === 0 || cleared !== shared.cleared) throw new NotKept(answer);
      return { at: Date.now(), answer };
    },
    [key],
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
export function clearTags(tags) {
  shared.cleared += 1;
  shared.running.clear();
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
}
