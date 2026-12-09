import program from "../../content/pages/login.js";
import { respond } from "../../lib/live.js";
import { visitorFor } from "../../lib/auth.js";

// This page shows values from the request, so it is built for each visit.
export const dynamic = "force-dynamic";

const defaults = {};

export const GET = (request) =>
  respond(request, program, defaults, "/login", { session: visitorFor, requires: false, login: "", entry: true, after: "/" });
