// Loads the three workflows and the three credentials into the local n8n
// container (see n8n/README.md). Run: npm run n8n:setup
//
// The two signing secrets are read from n8n/.env on this computer and go
// straight into n8n's encrypted credential store. They are not put in the
// container's environment, in any workflow file, or in the output.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTAINER = process.env.N8N_CONTAINER ?? "lendloop-n8n-n8n-1";

function readEnv(file) {
  const values = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function docker(args, input) {
  const result = spawnSync("docker", args, { input, encoding: "utf8", maxBuffer: 20_000_000 });
  if (result.status !== 0) {
    // Never echo stdin: it can hold the secrets.
    throw new Error(`docker ${args.slice(0, 3).join(" ")} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

const env = readEnv(path.join(root, "n8n", ".env"));
for (const name of ["CONVEX_TO_N8N_SECRET", "N8N_TO_CONVEX_SECRET"]) {
  if (!env[name] || env[name].length < 32) throw new Error(`${name} is missing or short in n8n/.env`);
}

// Fixed ids: the workflow files refer to credentials by these ids.
const credentials = [
  {
    id: "LLcryptoVerify01",
    name: "LendLoop: verify Convex",
    type: "crypto",
    data: { hmacSecret: env.CONVEX_TO_N8N_SECRET },
  },
  {
    id: "LLcryptoSign0001",
    name: "LendLoop: sign to Convex",
    type: "crypto",
    data: { hmacSecret: env.N8N_TO_CONVEX_SECRET },
  },
  {
    id: "LLsmtpMailpit01",
    name: "LendLoop: mail",
    type: "smtp",
    data: { user: "", password: "", host: "mailpit", port: 1025, secure: false, disableStartTls: true },
  },
];

const tmp = "/tmp/lendloop-import";
docker(["exec", CONTAINER, "sh", "-c", `rm -rf ${tmp} && mkdir -p ${tmp}`]);
// Written through stdin to a file inside the container, and removed after.
docker(["exec", "-i", CONTAINER, "sh", "-c", `cat > ${tmp}/credentials.json`], JSON.stringify(credentials));
docker(["exec", CONTAINER, "n8n", "import:credentials", `--input=${tmp}/credentials.json`]);

// The error workflow first: the other two point at it.
for (const file of ["3-error-workflow.json", "1-request-notification.json", "2-overdue-reminders.json"]) {
  const content = fs.readFileSync(path.join(root, "n8n", "workflows", file), "utf8");
  docker(["exec", "-i", CONTAINER, "sh", "-c", `cat > ${tmp}/${file}`], content);
  docker(["exec", CONTAINER, "n8n", "import:workflow", `--input=${tmp}/${file}`]);
  const id = JSON.parse(content).id;
  // Publishing makes the webhook and the schedule live.
  docker(["exec", CONTAINER, "n8n", "publish:workflow", `--id=${id}`]);
}
docker(["exec", CONTAINER, "rm", "-rf", tmp]);
// The webhook and schedule register when n8n starts.
docker(["restart", CONTAINER]);
console.log("n8n is set up: 3 credentials and 3 workflows imported and published. n8n is restarting.");
