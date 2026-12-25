import list from "../../../../lib/media.js";
import { fileOf } from "../../../../lib/posts.js";
import { signedUrl } from "../../../../lib/media-sign.js";

export const dynamic = "force-dynamic";

// Sends the visitor to the media file in its bucket: a public address when MEDIA_PUBLIC_BASE_URL is
// set, otherwise a fresh signed link made from the keys in the environment.
export async function GET(_request, { params }) {
  const { assetId } = await params;
  const item = list.files[assetId] ?? (await fileOf(assetId));
  if (!item) return new Response("Not found", { status: 404 });
  const headers = { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" };
  const base = (process.env.MEDIA_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  if (base) {
    const path = item.key.split("/").map(encodeURIComponent).join("/");
    return new Response(null, { status: 302, headers: { ...headers, Location: base + "/" + path } });
  }
  const keyId = process.env.MEDIA_S3_ACCESS_KEY_ID;
  const secret = process.env.MEDIA_S3_SECRET_ACCESS_KEY;
  if (!keyId || !secret)
    return new Response("Media is not set up on this site yet.", { status: 503 });
  const url = signedUrl({
    host: process.env.MEDIA_S3_ENDPOINT || list.host,
    region: process.env.MEDIA_S3_REGION || list.region,
    bucket: process.env.MEDIA_S3_BUCKET || list.bucket,
    key: item.key,
    keyId,
    secret,
    query: {
      "response-content-type": item.mime,
      ...(item.attachment
        ? { "response-content-disposition": 'attachment; filename="' + item.name + '"' }
        : {})
    }
  });
  return new Response(null, { status: 302, headers: { ...headers, Location: url } });
}
