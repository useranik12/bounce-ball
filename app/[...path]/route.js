import { notFound as loadNotFound, pages } from "../../content/index.js";

// Every page is finished HTML written at export time and served as it is.
export const dynamic = "force-static";

export function generateStaticParams() {
  return Object.keys(pages)
    .filter((route) => route !== "/")
    .map((route) => ({ path: route.slice(1).split("/") }));
}

export async function GET(_request, { params }) {
  const { path } = await params;
  const route = "/" + path.join("/");
  const load = Object.hasOwn(pages, route) ? pages[route] : null;
  const page = await (load ?? loadNotFound)();
  return new Response(page.default, {
    status: load ? 200 : 404,
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}
