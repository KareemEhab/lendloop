// Exports the three workflows from the local n8n container into n8n/workflows,
// keeping only what an import needs. Run: npm run n8n:export
//
// n8n's own export also writes who owns the workflow (an email address), run
// counters and instance ids. Those are left out, so the files are the same on
// every export and hold nothing personal. Credentials appear by id and name only.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTAINER = process.env.N8N_CONTAINER ?? "lendloop-n8n-n8n-1";
const FILES = {
  LLnotify00000001: "1-request-notification.json",
  LLoverdue0000001: "2-overdue-reminders.json",
  LLerror000000001: "3-error-workflow.json",
};

function docker(args) {
  const result = spawnSync("docker", args, { encoding: "utf8", maxBuffer: 20_000_000 });
  if (result.status !== 0) throw new Error(`docker ${args.join(" ")} failed:\n${result.stderr}`);
  return result.stdout;
}

const tmp = "/tmp/lendloop-export";
docker(["exec", CONTAINER, "sh", "-c", `rm -rf ${tmp} && mkdir -p ${tmp}`]);
for (const id of Object.keys(FILES)) {
  docker(["exec", CONTAINER, "n8n", "export:workflow", `--id=${id}`, "--pretty", `--output=${tmp}/${id}.json`]);
}
for (const [id, file] of Object.entries(FILES)) {
  const raw = JSON.parse(docker(["exec", CONTAINER, "cat", `${tmp}/${id}.json`]));
  const [workflow] = Array.isArray(raw) ? raw : [raw];
  const clean = {
    id: workflow.id,
    name: workflow.name,
    active: false,
    nodes: workflow.nodes,
    connections: workflow.connections,
    settings: workflow.settings,
    pinData: {},
    tags: [],
  };
  fs.writeFileSync(path.join(root, "n8n", "workflows", file), JSON.stringify(clean, null, 2) + "\n");
  console.log(`exported ${file}`);
}
docker(["exec", CONTAINER, "rm", "-rf", tmp]);
