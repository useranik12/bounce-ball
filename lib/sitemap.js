import { MAP_BLOCK, siteMap, siteUrl } from "./posts.js";

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const XMLNS = ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

const urlset = (urls) =>
  HEAD + "<urlset" + XMLNS + ">" +
  urls.map(({ path, at }) => "<url><loc>" + escapeXml(siteUrl() + path) + "</loc>" + (at ? "<lastmod>" + escapeXml(at) + "</lastmod>" : "") + "</url>").join("") +
  "</urlset>";

/** Whether a page of the site answers this address. */
function answered(path, forms) {
  const parts = path.slice(1).split("/");
  return forms.some((form) => {
    const rest = form.at(-1) === 1;
    if (rest ? parts.length < form.length : parts.length !== form.length) return false;
    return form.every((part, i) => typeof part !== "string" || part === parts[i]);
  });
}

/** The whole map, or, with more posts than one part holds, a list of parts (?part=1 and on). */
export async function sitemap(request, { fixed, forms, hidden, rest }) {
  const reply = (body, status = 200) =>
    new Response(body, {
      status,
      headers: { "content-type": status === 200 ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  if (!siteUrl()) return reply("The address of this site is not set.", 404);
  const asked = new URL(request.url).searchParams.get("part");
  if (asked !== null && !/^\d{1,4}$/.test(asked)) return reply("Not found", 404);
  const part = Number(asked ?? 0);
  const first = await siteMap(0);
  if (!first) return reply("Try again shortly.", 503);
  const parts = Math.ceil(first.total / MAP_BLOCK);
  if (part > 0 && (parts < 2 || part > parts)) return reply("Not found", 404);
  const shown = (list) =>
    list.filter(({ path }) => !fixed.includes(path) && (answered(path, forms) || (rest && !answered(path, hidden))));
  if (part > 0) {
    const block = part === 1 ? first : await siteMap(part - 1);
    return block ? reply(urlset(shown(block.posts))) : reply("Try again shortly.", 503);
  }
  const own = [...fixed.map((path) => ({ path })), ...shown(first.terms)];
  if (asked !== null) return reply(urlset(own));
  if (parts < 2) return reply(urlset([...own, ...shown(first.posts)]));
  const links = Array.from({ length: parts + 1 }, (_, i) => "<sitemap><loc>" + escapeXml(siteUrl() + "/sitemap.xml?part=" + i) + "</loc></sitemap>");
  return reply(HEAD + "<sitemapindex" + XMLNS + ">" + links.join("") + "</sitemapindex>");
}
