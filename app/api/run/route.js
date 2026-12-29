import nodes from "../../../lib/run-nodes.js";
import { sendMail } from "../../../lib/mail.js";
import { handleRun } from "../../../lib/run.js";
import { visitorFor } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";

export const POST = (request) => handleRun(request, nodes, visitorFor, null, null, sendMail);
