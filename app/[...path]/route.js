import { former } from "../../lib/posts.js";
import { notFound as loadNotFound, pages } from "../../content/index.js";

// Every page is finished HTML written at export time and served as it is.
export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const { path } = await params;
  const route = "/" + path.join("/");
  const load = Object.hasOwn(pages, route) ? pages[route] : null;
  const moved = load ? null : await former(new URL(request.url).pathname, request);
  if (moved) return moved;
  const page = await (load ?? loadNotFound)();
  return new Response(page.default, {
    status: load ? 200 : 404,
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}
