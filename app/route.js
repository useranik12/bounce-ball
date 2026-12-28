import program from "../content/pages/home.js";
import { respond } from "../lib/live.js";
import * as data from "../lib/data.js";
import { visitorFor } from "../lib/auth.js";

// This page shows values from the request, so it is built for each visit.
export const dynamic = "force-dynamic";

const defaults = {};

export const GET = (request) =>
  respond(request, program, defaults, "/", { session: visitorFor, requires: true, login: "/login", entry: false, after: "", data });
