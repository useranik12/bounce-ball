import { redisState } from "../../../lib/redis.js";

export const dynamic = "force-dynamic";

export const GET = async () =>
  Response.json({ ok: true, redis: await redisState() }, { headers: { "cache-control": "no-store" } });
