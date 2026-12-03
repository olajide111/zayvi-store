#!/usr/bin/env bash
# Deploy the reviewed code to the existing merchant Lambda and live alias.
set -euo pipefail
export AWS_DEFAULT_REGION=eu-west-2 AWS_REGION=eu-west-2 AWS_PAGER=''
cd "$(git rev-parse --show-toplevel)"

if [ "$#" -ne 1 ] || [ "$1" != "$(git rev-parse HEAD)" ]; then
  echo 'Usage: bash infra/scripts/deploy-preview-merchant-code.sh <reviewed-full-commit-sha>' >&2
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=normal)" ]; then
  echo 'Run from a clean checkout of the reviewed commit.' >&2
  exit 1
fi
if [ "$(aws sts get-caller-identity --query Account --output text)" != 001961766018 ]; then
  echo 'Expected AWS Preview account 001961766018.' >&2
  exit 1
fi

function_name=zayvi-preview-merchant-registration
alias_name=live
lambda() { aws lambda "$@" --function-name "$function_name"; }
numeric_version() { [[ "$1" =~ ^[1-9][0-9]*$ ]]; }

# Compare the existing alias and candidate runtime settings without displaying environment values.
configuration() {
  lambda get-function-configuration --qualifier "$1" --output json | node -e '
    const {createHash}=require("node:crypto");
    const data=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
    const keys=["Architectures","DeadLetterConfig","Description","Environment","EphemeralStorage","FileSystemConfigs","Handler","ImageConfigResponse","KMSKeyArn","Layers","LoggingConfig","MemorySize","PackageType","Role","Runtime","RuntimeVersionConfig","Timeout","TracingConfig","VpcConfig"];
    function canonical(value){
      if(Array.isArray(value)) return value.map(canonical);
      if(value && typeof value==="object") return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
      return value;
    }
    const settings=Object.fromEntries(keys.map(key=>[key,data[key]]));
    settings.SnapStart=data.SnapStart?.ApplyOn;
    if(data.Environment?.Error || !data.Role || !data.Runtime || !data.CodeSha256 || !data.RevisionId) process.exit(1);
    console.log(data.RevisionId,data.CodeSha256,createHash("sha256").update(JSON.stringify(canonical(settings))).digest("hex"));
  '
}

npm ci
npm --prefix infra/lambda ci
npm --prefix infra/lambda run package:merchant-registration
archive=infra/terraform/zayvi-preview-merchant-registration.zip
expected="$(openssl dgst -sha256 -binary "$archive" | openssl base64 -A)"

alias_info="$(lambda get-alias --name "$alias_name" --output json | node -e '
  const alias=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
  if(!alias.RevisionId || Object.keys(alias.RoutingConfig?.AdditionalVersionWeights ?? {}).length) process.exit(1);
  console.log(alias.FunctionVersion,alias.RevisionId);
')"
read -r previous_version alias_revision <<< "$alias_info"
numeric_version "$previous_version"
active_config="$(configuration "$previous_version")"
read -r _ active_hash active_settings <<< "$active_config"
if [ "$active_hash" = "$expected" ]; then
  printf 'Preview merchant alias already serves verified version %s.\n' "$previous_version"
  exit 0
fi

latest_config="$(configuration '$LATEST')"
read -r latest_revision latest_hash latest_settings <<< "$latest_config"
if [ "$latest_settings" != "$active_settings" ]; then
  echo 'The unpublished Lambda settings differ from the active version. Review that drift before deploying code.' >&2
  exit 1
fi
if [ "$latest_hash" != "$expected" ]; then
  lambda update-function-code --revision-id "$latest_revision" --zip-file "fileb://$archive"     --query LastUpdateStatus --output text
  lambda wait function-updated
  latest_config="$(configuration '$LATEST')"
  read -r latest_revision latest_hash latest_settings <<< "$latest_config"
fi
[[ "$latest_hash" = "$expected" && "$latest_settings" = "$active_settings" ]]

# Reuse an identical published version if a previous attempt stopped before the alias update.
candidates="$(lambda list-versions-by-function --query "Versions[?CodeSha256=='$expected'].Version" --output text)"
version=""
for candidate in $candidates; do
  if ! numeric_version "$candidate"; then continue; fi
  candidate_config="$(configuration "$candidate")"
  read -r _ candidate_hash candidate_settings <<< "$candidate_config"
  if [ "$candidate_hash" = "$expected" ] && [ "$candidate_settings" = "$active_settings" ]; then
    version="$candidate"
    break
  fi
done
if [ -z "$version" ]; then
  if ! version="$(lambda publish-version --code-sha256 "$expected" --revision-id "$latest_revision" --query Version --output text)"; then
    printf 'Publish failed. Verified code is staged at $LATEST. This run did not repoint the %s alias from version %s.\n' "$alias_name" "$previous_version" >&2
    echo 'Retry with an approved Preview deploy role that can publish this function and update its alias.' >&2
    exit 1
  fi
fi
numeric_version "$version"
published="$(configuration "$version")"
read -r _ published_hash published_settings <<< "$published"
[[ "$published_hash" = "$expected" && "$published_settings" = "$active_settings" ]]

lambda update-alias --name "$alias_name" --function-version "$version" --revision-id "$alias_revision"   --query FunctionVersion --output text >/dev/null
live="$(lambda get-alias --name "$alias_name" --query FunctionVersion --output text)"
[ "$live" = "$version" ]
live_config="$(configuration "$alias_name")"
read -r _ live_hash live_settings <<< "$live_config"
[[ "$live_hash" = "$expected" && "$live_settings" = "$active_settings" ]]
printf 'Verified Preview merchant alias version %s at code hash %s. Previous version %s.\n' "$version" "$expected" "$previous_version"
