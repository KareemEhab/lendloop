// Checks the exported n8n workflows in n8n/workflows (spec 006). Run:
//   npm run check:workflows
// Fails if a workflow holds a secret or pinned data, has no error workflow, or
// is missing a safeguard the design depends on.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "n8n", "workflows");
const CREDENTIAL_NAMES = new Set([
  "LendLoop: verify Convex",
  "LendLoop: sign to Convex",
  "LendLoop: mail",
]);
const NOTIFY = "1-request-notification.json";
const OVERDUE = "2-overdue-reminders.json";
const ERROR = "3-error-workflow.json";

const problems = [];
const fail = (file, message) => problems.push(`${file}: ${message}`);

const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
for (const required of [NOTIFY, OVERDUE, ERROR]) {
  if (!files.includes(required)) fail(required, "file is missing");
}

// Values from the local n8n/.env must never appear in a workflow.
const localSecrets = [];
const envFile = path.join(root, "n8n", ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const value = line.includes("=") ? line.slice(line.indexOf("=") + 1).trim() : "";
    if (value.length >= 16) localSecrets.push(value);
  }
}

const SECRET_KEYS = /^(hmacSecret|password|apiKey|accessToken|token|secret|signPrivateKey|encryptionPassphrase)$/i;
const SECRET_SHAPES = [
  [/\b[0-9a-f]{32,}\b/i, "a long hex string (looks like a secret)"],
  [/-----BEGIN [A-Z ]*KEY-----/, "a private key"],
  [/\bBearer\s+\S{8,}/i, "a bearer token"],
];

function walk(value, visit, keyPath = "") {
  visit(value, keyPath);
  if (Array.isArray(value)) value.forEach((v, i) => walk(v, visit, `${keyPath}[${i}]`));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) walk(v, visit, keyPath ? `${keyPath}.${k}` : k);
  }
}

const parsed = {};
for (const file of files) {
  const text = fs.readFileSync(path.join(dir, file), "utf8");
  let wf;
  try {
    wf = JSON.parse(text);
  } catch {
    fail(file, "is not valid JSON");
    continue;
  }
  parsed[file] = wf;

  for (const secret of localSecrets) {
    if (text.includes(secret)) fail(file, "contains a value from n8n/.env");
  }
  walk(wf, (value, keyPath) => {
    const key = keyPath.split(".").pop() ?? "";
    if (SECRET_KEYS.test(key) && typeof value === "string" && value !== "") {
      fail(file, `has a value at "${keyPath}", where only a credential should hold it`);
    }
    if (typeof value === "string") {
      for (const [pattern, what] of SECRET_SHAPES) {
        if (pattern.test(value)) fail(file, `"${keyPath}" holds ${what}`);
      }
    }
  });

  if (typeof wf.id !== "string" || !wf.id) fail(file, "has no id");
  if (!Array.isArray(wf.nodes) || wf.nodes.length === 0) fail(file, "has no nodes");
  if (wf.pinData && Object.keys(wf.pinData).length > 0) fail(file, "has pinned data");
  for (const node of wf.nodes ?? []) {
    if (node.pinData) fail(file, `node "${node.name}" has pinned data`);
  }
  if (wf.settings?.saveDataSuccessExecution !== "none") {
    fail(file, 'must set saveDataSuccessExecution to "none" (successful runs hold an email address)');
  }

  const names = new Set((wf.nodes ?? []).map((n) => n.name));
  if (names.size !== (wf.nodes ?? []).length) fail(file, "has two nodes with the same name");
  for (const [from, outputs] of Object.entries(wf.connections ?? {})) {
    if (!names.has(from)) fail(file, `connection from unknown node "${from}"`);
    for (const group of outputs.main ?? []) {
      for (const link of group) {
        if (!names.has(link.node)) fail(file, `connection to unknown node "${link.node}"`);
      }
    }
  }

  for (const node of wf.nodes ?? []) {
    for (const [type, cred] of Object.entries(node.credentials ?? {})) {
      const extra = Object.keys(cred).filter((k) => k !== "id" && k !== "name");
      if (extra.length > 0) fail(file, `node "${node.name}" credential "${type}" holds more than id and name`);
      if (!CREDENTIAL_NAMES.has(cred.name)) fail(file, `node "${node.name}" uses unknown credential "${cred.name}"`);
    }
    // Every call that can fail for a passing reason tries 3 times.
    if (node.type === "n8n-nodes-base.httpRequest" || node.type === "n8n-nodes-base.emailSend") {
      if (node.retryOnFail !== true || !(node.maxTries >= 3)) {
        fail(file, `node "${node.name}" must retry at least 3 times`);
      }
    }
    if (node.type === "n8n-nodes-base.crypto") {
      if (!node.credentials?.crypto) fail(file, `node "${node.name}" has no Crypto credential`);
    }
  }
}

const errorWf = parsed[ERROR];
if (errorWf) {
  if (!errorWf.nodes.some((n) => n.type === "n8n-nodes-base.errorTrigger")) {
    fail(ERROR, "has no Error Trigger node");
  }
  if (!errorWf.nodes.some((n) => n.type === "n8n-nodes-base.httpRequest")) {
    fail(ERROR, "does not report to Convex");
  }
  // Only fixed fields may be read: never the error message or item data.
  const text = JSON.stringify(errorWf.nodes);
  if (/error\.message|error\.stack|\.error\b/.test(text.replace(/errorCode/g, ""))) {
    fail(ERROR, "reads the error message, which can hold personal data");
  }
}
for (const file of [NOTIFY, OVERDUE]) {
  const wf = parsed[file];
  if (!wf) continue;
  if (!wf.settings?.errorWorkflow) fail(file, "has no error workflow set (Settings > Error workflow)");
  else if (errorWf && wf.settings.errorWorkflow !== errorWf.id) {
    fail(file, "error workflow does not point at the exported error workflow");
  }
}

const notify = parsed[NOTIFY];
if (notify) {
  const hook = notify.nodes.find((n) => n.type === "n8n-nodes-base.webhook");
  if (!hook) fail(NOTIFY, "has no Webhook node");
  else {
    if (hook.parameters?.options?.rawBody !== true) fail(NOTIFY, "Webhook must keep the raw body");
    if (hook.parameters?.httpMethod !== "POST") fail(NOTIFY, "Webhook must accept POST only");
    if (hook.parameters?.path !== "loan-events") fail(NOTIFY, 'Webhook path must be "loan-events"');
    if (hook.parameters?.responseMode !== "responseNode") fail(NOTIFY, "Webhook must answer through Respond to Webhook");
  }
  const codes = notify.nodes
    .filter((n) => n.type === "n8n-nodes-base.respondToWebhook")
    .map((n) => n.parameters?.options?.responseCode);
  if (!codes.includes(401) || !codes.includes(202)) fail(NOTIFY, "must answer 401 and 202");
  if (!notify.nodes.some((n) => n.type === "n8n-nodes-base.stickyNote")) {
    fail(NOTIFY, "needs sticky notes explaining the signature check and the claim step");
  }
}
const overdue = parsed[OVERDUE];
if (overdue) {
  for (const type of ["n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.manualTrigger"]) {
    if (!overdue.nodes.some((n) => n.type === type)) fail(OVERDUE, `needs a ${type.split(".")[1]}`);
  }
}

if (problems.length > 0) {
  console.error(`check:workflows found ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check:workflows: ${files.length} workflow files are clean.`);
