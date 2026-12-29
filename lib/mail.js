import { createHash, createHmac } from "node:crypto";

const config = {"services":[{"pid":"zoho","fromName":"Nextomic Test","fromEmail":"tester-builder@nextomic.site","replyTo":"","env":"MAIL_KEY","region":"in","domain":"","stream":"outbound","configSet":"","accessKey":"","bounce":"","host":"cpaas.zoho.in","smtp":null}],"testTo":"","blocked":[],"perMin":60,"perVisitor":10};
const sendSmtp = null;

const TIMEOUT_MS = 15000;
const named = (name, email) => '"' + name.replace(/["\\\r\n]/g, "") + '" <' + email + ">";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const mac = (key, text) => createHmac("sha256", key).update(text).digest();

function awsHeaders(host, region, body, accessKey, secret) {
  const at = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = at.slice(0, 8) + "/" + region + "/ses/aws4_request";
  const signed = { "content-type": "application/json", host, "x-amz-content-sha256": sha(body), "x-amz-date": at };
  const names = Object.keys(signed).sort();
  const canonical = ["POST", "/v2/email/outbound-emails", "", names.map((n) => n + ":" + signed[n] + "\n").join(""), names.join(";"), sha(body)].join("\n");
  let key = mac("AWS4" + secret, at.slice(0, 8));
  for (const part of [region, "ses", "aws4_request"]) key = mac(key, part);
  const signature = mac(key, ["AWS4-HMAC-SHA256", at, scope, sha(canonical)].join("\n")).toString("hex");
  const { host: _, ...headers } = signed;
  return { ...headers, authorization: "AWS4-HMAC-SHA256 Credential=" + accessKey + "/" + scope + ",SignedHeaders=" + names.join(";") + ",Signature=" + signature };
}

export function requestFor(service, secret, message) {
  const { fromName, fromEmail, replyTo, host } = service;
  const { to, subject, html, text } = message;
  const json = (url, headers, body) => ({ url, headers: { "content-type": "application/json", accept: "application/json", ...headers }, body: JSON.stringify(body) });
  const reply = replyTo || undefined;
  switch (service.pid) {
    case "brevo":
      return json("https://api.brevo.com/v3/smtp/email", { "api-key": secret }, { sender: { name: fromName, email: fromEmail }, to: [{ email: to }], replyTo: reply && { email: reply }, subject, htmlContent: html, textContent: text });
    case "mailgun": {
      const body = new URLSearchParams({ from: named(fromName, fromEmail), to, subject, html, text });
      if (reply) body.set("h:Reply-To", reply);
      return { url: "https://" + host + "/v3/" + encodeURIComponent(service.domain) + "/messages", headers: { authorization: "Basic " + Buffer.from("api:" + secret).toString("base64") }, body };
    }
    case "sendgrid":
      return json("https://" + host + "/v3/mail/send", { authorization: "Bearer " + secret }, { personalizations: [{ to: [{ email: to }] }], from: { email: fromEmail, name: fromName }, reply_to: reply && { email: reply }, subject, content: [{ type: "text/plain", value: text }, { type: "text/html", value: html }] });
    case "netcore":
      return json("https://" + host + "/v5.1/mail/send", { api_key: secret }, { from: { email: fromEmail, name: fromName }, reply_to: reply, subject, content: [{ type: "html", value: html }], personalizations: [{ to: [{ email: to }] }] });
    case "postmark":
      return json("https://api.postmarkapp.com/email", { "x-postmark-server-token": secret }, { From: named(fromName, fromEmail), To: to, ReplyTo: reply, Subject: subject, HtmlBody: html, TextBody: text, MessageStream: service.stream });
    case "smtp2go":
      return json("https://" + host + "/v3/email/send", { "x-smtp2go-api-key": secret }, { sender: named(fromName, fromEmail), to: [to], subject, html_body: html, text_body: text, custom_headers: reply ? [{ header: "Reply-To", value: reply }] : undefined });
    case "zoho":
      return json("https://" + host + "/v1.1/email", { authorization: /^zoho-enczapikey /i.test(secret) ? secret : "Zoho-enczapikey " + secret }, { from: { address: fromEmail, name: fromName }, to: [{ email_address: { address: to } }], reply_to: reply ? [{ address: reply }] : undefined, subject, htmlbody: html, textbody: text });
    case "resend":
      return json("https://api.resend.com/emails", { authorization: "Bearer " + secret }, { from: named(fromName, fromEmail), to: [to], reply_to: reply, subject, html, text });
    case "ses": {
      const region = service.region || "ap-south-1";
      if (!/^[a-z]{2}(-[a-z]+)+-\d$/.test(region)) throw new Error("That is not an Amazon region.");
      const body = JSON.stringify({ FromEmailAddress: named(fromName, fromEmail), Destination: { ToAddresses: [to] }, ReplyToAddresses: reply ? [reply] : undefined, ConfigurationSetName: service.configSet || undefined, Content: { Simple: { Subject: { Data: subject }, Body: { Html: { Data: html }, Text: { Data: text } } } } });
      const at = "email." + region + ".amazonaws.com";
      return { url: "https://" + at + "/v2/email/outbound-emails", headers: awsHeaders(at, region, body, service.accessKey, secret), body };
    }
    default:
      throw new Error("This service cannot send.");
  }
}

async function sendHttp(service, secret, message) {
  const request = requestFor(service, secret, message);
  const response = await fetch(request.url, { method: "POST", headers: request.headers, body: request.body, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await response.text().catch(() => "");
  if (!response.ok || (service.pid === "smtp2go" && /"failed":\s*[1-9]/.test(body))) throw new Error("HTTP " + response.status);
}

const address = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const line = (value) => (typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim() : "");
const oneAddress = (value) => value.length <= 254 && address.test(value) && !/[,;<>]/.test(value);
const escapeText = (text) => text.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const hits = new Map();
async function limited(key, max, windowMs) {
  // With Redis every copy of the site shares one count; without it this process keeps its own.
  const over = await globalThis[Symbol.for("site.limit")]?.(key, max, windowMs);
  if (typeof over === "boolean") return over;
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.until <= now) {
    if (hits.size >= 10000) hits.clear();
    hits.set(key, { count: 1, until: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

const refusal = (status, message) => Object.assign(new Error(message), { safe: true, status });

// The log is kept in the owner's database, only when the host has its secret key.
async function record(entry) {
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  const key = (process.env.SUPABASE_SECRET_KEY ?? "").trim();
  if (!url || !key) return;
  try {
    await fetch(url + "/rest/v1/rpc/log_site_email", {
      method: "POST",
      headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { authorization: "Bearer " + key }), "content-type": "application/json" },
      body: JSON.stringify({ input: entry }),
      redirect: "error",
      signal: AbortSignal.timeout(5000)
    });
  } catch {
    console.warn("The email log could not be written.");
  }
}

/** Tells the owner about the site itself, through the first service that takes it. */
export async function sendAlert(subject, text) {
  const to = line(process.env.ALERT_EMAIL);
  if (!oneAddress(to)) return;
  const html = '<div style="font:15px/1.5 system-ui,sans-serif">' + escapeText(text) + "</div>";
  for (const planned of config.services) {
    const secret = (process.env[planned.env] ?? "").trim();
    try {
      await (planned.smtp ? sendSmtp : sendHttp)(planned, secret, { to, subject, text, html });
      return;
    } catch {
      console.warn("An alert email was not sent.");
    }
  }
}

export async function sendMail(fields, visitor) {
  const to = line(fields.to);
  const subject = line(fields.subject).slice(0, 200);
  const text = typeof fields.message === "string" ? fields.message.slice(0, 10000).trim() : "";
  if (!oneAddress(to)) throw refusal(400, "Enter one email address to send to.");
  if (!subject || !text) throw refusal(400, "An email needs a subject and a message.");
  if (config.blocked.includes(to.toLowerCase())) return null;
  if ((await limited("v:" + visitor, config.perVisitor, 3600000)) || (await limited("all", config.perMin, 60000)))
    throw refusal(429, "Too many emails. Try again later.");
  const asked = line(fields.replyTo);
  const html = '<div style="font:15px/1.5 system-ui,sans-serif;white-space:pre-wrap">' + escapeText(text) + "</div>";
  const message = { to: config.testTo || to, subject, text, html };
  for (const [index, planned] of config.services.entries()) {
    const service = { ...planned, replyTo: oneAddress(asked) ? asked : planned.replyTo };
    const secret = (process.env[service.env] ?? "").trim();
    const entry = { to: message.to, subject, provider: service.pid, backup: index > 0 };
    try {
      if (!secret && (!service.smtp || service.smtp.user !== null)) throw new Error(service.env + " is not set");
      await (service.smtp ? sendSmtp : sendHttp)(service, secret, message);
      await record({ ...entry, ok: true });
      return null;
    } catch (error) {
      console.warn("An email was not sent: " + (error instanceof Error ? error.message.replaceAll(secret || "\u0000", "***") : "unknown"));
      await record({ ...entry, ok: false, detail: "The service did not take the email." });
    }
  }
  throw refusal(502, "The email could not be sent.");
}
