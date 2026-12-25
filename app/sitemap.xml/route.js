import { sitemap } from "../../lib/sitemap.js";

export const dynamic = "force-dynamic";

const site = {"fixed":["/","/login"],"forms":[],"hidden":[[""],["login"]],"rest":true};

export const GET = (request) => sitemap(request, site);
