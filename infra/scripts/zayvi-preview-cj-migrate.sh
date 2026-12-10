#!/usr/bin/env bash
set -euo pipefail
umask 077
export AWS_PROFILE=default AWS_REGION=eu-west-2 AWS_DEFAULT_REGION=eu-west-2 AWS_PAGER=
account=001961766018
commit=1964ae39f4f9df831e52bd9cf452f85c48cb4445
fn="arn:aws:lambda:eu-west-2:${account}:function:zayvi-preview-db-bootstrap"
api="arn:aws:lambda:eu-west-2:${account}:function:zayvi-preview-api"
api_before='XWI86xg3TJXLhvo/lORrfuCysRsJDtYrcJAKz0PJPm8='

die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
hash() { openssl dgst -sha256 -binary "$1" | openssl base64 -A; }
live_hash() { aws lambda get-function-configuration --function-name "$1" --query CodeSha256 --output text; }
[ "$(aws sts get-caller-identity --query Account --output text)" = "$account" ] || die "Wrong AWS account"
[ "$(live_hash "$api")" = "$api_before" ] || die "The Commerce API hash changed"
printf 'Commerce API code hash: %s\n' "$api_before"

if [ "${1:-}" = prepare ]; then
  repo="$(git rev-parse --show-toplevel)"
  work="$(mktemp -d /tmp/zayvi-cj-migrations.XXXXXX)"
  printf 'Migration workspace: %s\n' "$work"
  git -C "$repo" fetch origin zayvi-admin-dashboard
  git -C "$repo" worktree add --detach "$work/checkout" "$commit"
  cd "$work/checkout"
  [ "$(git rev-parse HEAD)" = "$commit" ] || die "Wrong source revision"
  [ -z "$(git status --porcelain)" ] || die "Checkout is not clean"

  meta="$(aws lambda get-function --function-name "$fn" --query '[Configuration.FunctionArn,Configuration.RevisionId,Configuration.CodeSha256,Configuration.Handler,Configuration.State,Configuration.LastUpdateStatus,Code.Location]' --output text)"
  read -r arn revision before handler state update location <<< "$meta"
  [ "$arn" = "$fn" ] && [ "$handler" = index.handler ] && [ "$state" = Active ] && [ "$update" = Successful ] || die "Unexpected bootstrap function configuration"
  [ -n "$before" ] && [ "$before" != None ] && [ -n "$revision" ] && [ "$revision" != None ] || die "Missing code hash or revision"
  case "$location" in https://*) ;; *) die "Invalid AWS package URL" ;; esac
  curl -fsSL --max-time 60 "$location" -o "$work/bootstrap-original.zip"
  [ "$(hash "$work/bootstrap-original.zip")" = "$before" ] || die "Rollback archive checksum mismatch"
  printf '%s\n' "$before" > "$work/bootstrap-original.sha"
  printf 'Bootstrap code hash before: %s\n' "$before"

  # Keep the existing connection and secret-loading helpers. Replace the
  # general handler locally with this one-time, explicitly scoped handler.
  DIR="$work" node <<'BUILD'
const fs = require("node:fs");
const path = require("node:path");
const original = fs.readFileSync("infra/db-bootstrap/index.js", "utf8");
const marker = "\nexports.handler = async (event = {}) => {";
if (original.split(marker).length !== 2) throw Error("Unexpected bootstrap source");
const sourceDirectory = "database/migrations";
const names = fs.readdirSync(sourceDirectory).filter(x => /^\d{4}_.+\.sql$/.test(x)).sort();
const target = ["0036_cj_discovery_costs.sql", "0037_cj_allocation_tracking.sql"];
if (target.some(name => !names.includes(name))) throw Error("Target migrations not found");
const hashes = Object.fromEntries(names.filter(name => !target.includes(name)).map(name => [name,
  require("node:crypto").createHash("sha256").update(fs.readFileSync(path.join(sourceDirectory, name))).digest("hex")
]));
fs.writeFileSync(path.join(process.env.DIR, "prelude.js"), original.split(marker)[0] + "\n" +
  "const baseline = " + JSON.stringify(hashes) + ";\n");
BUILD
  cat "$work/prelude.js" > infra/db-bootstrap/index.js
  cat >> infra/db-bootstrap/index.js <<'LAMBDA'
const targets = ["0036_cj_discovery_costs.sql", "0037_cj_allocation_tracking.sql"];

exports.handler = async (event = {}) => {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME !== "zayvi-preview-db-bootstrap" ||
      process.env.AWS_REGION !== "eu-west-2" || process.env.APP_DB_USER !== "zayvi_app") {
    throw Error("Expected the existing London Preview bootstrap");
  }
  if (!["inspect", "apply-cj-0036-0037"].includes(event.action)) throw Error("Explicit migration action required");
  requireEnvironment();
  const secret = await readMasterSecret();
  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME, user: secret.username, password: secret.password,
    ssl: {ca: fs.readFileSync(path.join(__dirname, "global-bundle.pem"), "utf8"), rejectUnauthorized: true},
    connectionTimeoutMillis: 10000, application_name: "zayvi-preview-cj-migrations"
  });
  const record = async () => (await client.query(
    "SELECT migration_name, checksum_sha256 FROM public.zayvi_schema_migrations ORDER BY migration_name"
  )).rows;
  try {
    await client.connect();
    await client.query(event.action === "inspect" ? "BEGIN READ ONLY" : "BEGIN");
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '60s'");
    if (event.action !== "inspect") {
      await client.query("LOCK TABLE public.zayvi_schema_migrations IN SHARE ROW EXCLUSIVE MODE");
    }
    const before = await record();
    const recorded = new Map(before.map(row => [row.migration_name, row.checksum_sha256]));
    const ledgerDigest = sha256(JSON.stringify(before));
    const unexpected = Object.keys(baseline).filter(name => recorded.get(name) !== baseline[name]);
    for (const name of recorded.keys()) {
      if (/^\d{4}_/.test(name) && !Object.hasOwn(baseline, name) && !targets.includes(name)) unexpected.push(name);
    }
    const sql = targets.map(name => {
      const file = fs.readFileSync(path.join(__dirname, "migrations", name), "utf8");
      if (!/^\s*BEGIN;[\s\S]+COMMIT;\s*$/i.test(file)) throw Error("Unexpected SQL wrapper");
      const checksum = sha256(file);
      if (recorded.has(name) && recorded.get(name) !== checksum) unexpected.push(name);
      return {name, file, checksum};
    });
    if (recorded.has(targets[1]) && !recorded.has(targets[0])) unexpected.push("0037 recorded before 0036");
    const pending = targets.filter(name => !recorded.has(name));
    const names = rows => rows.map(row => row.migration_name);
    if (event.action === "inspect") {
      await client.query("COMMIT");
      return {status: "inspection_complete", recorded: names(before), pending, unexpected, ledgerDigest};
    }
    if (unexpected.length || event.ledgerDigest !== ledgerDigest) throw Error("Migration ledger needs a new review");
    for (const {name, file, checksum} of sql.filter(entry => pending.includes(entry.name))) {
      await client.query(stripTransactionWrapper(file));
      await client.query("INSERT INTO public.zayvi_schema_migrations (migration_name, checksum_sha256) VALUES ($1,$2)", [name, checksum]);
    }
    const after = await record();
    await client.query("COMMIT");
    return {status: "migration_complete", before: names(before), applied: pending, after: names(after)};
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
};
LAMBDA
  npm --prefix infra/db-bootstrap ci
  npm --prefix infra/db-bootstrap run package
  cp infra/terraform/zayvi-db-bootstrap.zip "$work/bootstrap-scoped.zip"
  [ "$(unzip -Z1 "$work/bootstrap-scoped.zip" | grep -E '^migrations/(0036|0037)_' | sort)" = "$(printf '%s\n' migrations/0036_cj_discovery_costs.sql migrations/0037_cj_allocation_tracking.sql)" ] || die "Unexpected migration files in package"
  hash "$work/bootstrap-scoped.zip" > "$work/bootstrap-scoped.sha"
  printf '%s\n' "$revision" > "$work/bootstrap-original.revision"
  aws lambda update-function-code --function-name "$fn" --revision-id "$revision" --zip-file "fileb://$work/bootstrap-scoped.zip" --dry-run >/dev/null
  printf 'Scoped code hash: %s\n' "$(cat "$work/bootstrap-scoped.sha")"
  printf 'Prepared and verified rollback. Next command uses inspect with workspace %s\n' "$work"
  exit 0
fi

action="${1:-}"
work="${2:-}"
case "$work" in /tmp/zayvi-cj-migrations.*) ;; *) die "Supply the migration workspace printed by prepare" ;; esac
before="$(cat "$work/bootstrap-original.sha")"
scoped="$(cat "$work/bootstrap-scoped.sha")"
[ "$(hash "$work/bootstrap-original.zip")" = "$before" ] || die "Rollback file changed"
[ "$(hash "$work/bootstrap-scoped.zip")" = "$scoped" ] || die "Scoped file changed"

restore() {
  local metadata revision current
  metadata="$(aws lambda get-function-configuration --function-name "$fn" --query '[RevisionId,CodeSha256]' --output text)"
  read -r revision current <<< "$metadata"
  if [ "$current" = "$before" ]; then return 0; fi
  [ "$current" = "$scoped" ] || die "Bootstrap hash changed outside this run"
  aws lambda update-function-code --function-name "$fn" --revision-id "$revision" --zip-file "fileb://$work/bootstrap-original.zip" >/dev/null
  aws lambda wait function-updated --function-name "$fn"
  [ "$(live_hash "$fn")" = "$before" ] || die "Original package restoration could not be verified"
}
invoke() {
  local payload=$1 output=$2
  aws lambda invoke --function-name "$fn" --cli-binary-format raw-in-base64-out --cli-read-timeout 135 \
    --payload "$payload" "$output" --output json > "$output.metadata"
  node -e 'const m=require("fs").readFileSync(process.argv[1],"utf8"); const j=JSON.parse(m); if(j.StatusCode!==200 || j.FunctionError) process.exit(1)' "$output.metadata" ||
    die "Lambda invocation returned an error. Preserve the workspace and report the failure before continuing."
}

case "$action" in
  inspect)
    current="$(live_hash "$fn")"
    if [ "$current" = "$before" ]; then
      revision="$(cat "$work/bootstrap-original.revision")"
      aws lambda update-function-code --function-name "$fn" --revision-id "$revision" --zip-file "fileb://$work/bootstrap-scoped.zip" >/dev/null
      aws lambda wait function-updated --function-name "$fn"
    fi
    [ "$(live_hash "$fn")" = "$scoped" ] || die "Scoped package hash verification failed"
    invoke '{"action":"inspect"}' "$work/ledger-before.json"
    cat "$work/ledger-before.json"
    printf '\nBootstrap code hash while inspecting: %s\n' "$scoped"
    node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(j.status!=="inspection_complete" || !Array.isArray(j.unexpected) || j.unexpected.length) process.exit(1)' "$work/ledger-before.json" ||
      die "Unexpected ledger. Stop before apply."
    ;;
  apply)
    [ "$(live_hash "$fn")" = "$scoped" ] || die "Scoped code hash changed"
    payload="$(node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(j.status!=="inspection_complete" || !Array.isArray(j.unexpected) || j.unexpected.length || !/^[0-9a-f]{64}$/.test(j.ledgerDigest)) process.exit(1); console.log(JSON.stringify({action:"apply-cj-0036-0037",ledgerDigest:j.ledgerDigest}))' "$work/ledger-before.json")"
    invoke "$payload" "$work/ledger-after.json"
    cat "$work/ledger-after.json"
    printf '\n'
    node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const t=["0036_cj_discovery_costs.sql","0037_cj_allocation_tracking.sql"]; if(j.status!=="migration_complete" || !t.every(x=>j.after.includes(x)) || !j.applied.every(x=>t.includes(x))) process.exit(1)' "$work/ledger-after.json" ||
      die "Unexpected migration result"
    restore
    printf 'Bootstrap code hash after restoration: %s\n' "$before"
    ;;
  restore)
    restore
    printf 'Bootstrap code hash after restoration: %s\n' "$before"
    ;;
  *) die "Use prepare, inspect, apply or restore" ;;
esac
[ "$(live_hash "$api")" = "$api_before" ] || die "The Commerce API hash changed during the operation"
