import nodes from "../../../lib/nodes.js";
import { handleAuth } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";

export const POST = (request) => handleAuth(request, nodes);
