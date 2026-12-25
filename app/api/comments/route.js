import { comments } from "../../../lib/comments.js";
import { visitorFor } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";

export const GET = comments(visitorFor, "/login");
export const POST = GET;
