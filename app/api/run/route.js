import nodes from "../../../lib/run-nodes.js";
import { sendMail } from "../../../lib/mail.js";
import { handleRun } from "../../../lib/run.js";
import { visitorFor } from "../../../lib/auth.js";
import { claim, watch } from "../../../lib/redis.js";
import { sendAlert } from "../../../lib/mail.js";

watch((down) =>
  down
    ? sendAlert("Your site: Redis is down", "Redis cannot be reached. Steps that send or save are refused until it is back.")
    : sendAlert("Your site: Redis is back", "Redis can be reached again.")
);

export const dynamic = "force-dynamic";

export const POST = (request) => handleRun(request, nodes, visitorFor, null, null, sendMail, claim);
