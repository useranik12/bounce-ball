import { createHash, createHmac } from "node:crypto";

const hmac = (key, value) => createHmac("sha256", key).update(value, "utf8").digest();
const encode = (value) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

// A link signed at the start of the hour, valid for two hours: every visitor in that hour gets the
// same address, so browsers and shared caches can keep the redirect and the file.
export function signedUrl({ host, region, bucket, key, keyId, secret, query }) {
  const hour = 3600000;
  const stamp = new Date(Math.floor(Date.now() / hour) * hour)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const day = stamp.slice(0, 8);
  const scope = day + "/" + region + "/s3/aws4_request";
  const path = "/" + [bucket, ...key.split("/")].map(encode).join("/");
  const params = {
    ...query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": keyId + "/" + scope,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": "7200",
    "X-Amz-SignedHeaders": "host"
  };
  const canonicalQuery = Object.entries(params)
    .map(([k, v]) => [encode(k), encode(v)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => k + "=" + v)
    .join("&");
  const canonical = ["GET", path, canonicalQuery, "host:" + host, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = [
    "AWS4-HMAC-SHA256",
    stamp,
    scope,
    createHash("sha256").update(canonical, "utf8").digest("hex")
  ].join("\n");
  let signing = hmac("AWS4" + secret, day);
  for (const part of [region, "s3", "aws4_request"]) signing = hmac(signing, part);
  const signature = createHmac("sha256", signing).update(toSign, "utf8").digest("hex");
  return "https://" + host + path + "?" + canonicalQuery + "&X-Amz-Signature=" + signature;
}
