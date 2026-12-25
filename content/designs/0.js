import program from "../../content/pages/content-post.js";
import { respond } from "../../lib/live.js";
import * as data from "../../lib/data.js";
import { visitorFor } from "../../lib/auth.js";
import * as content from "../../lib/posts.js";
import { calcFor } from "../../lib/calc.js";

const defaults = {"slug":""};

export const answer = (request, path, slug, must) =>
  respond(request, program, defaults, path, { session: visitorFor, requires: false, login: "", entry: false, after: "", data, calc: calcFor("content/pages/content-post.js"), content, page: {"name":"Post","named":true}, address: { "slug": slug }, ...must });
