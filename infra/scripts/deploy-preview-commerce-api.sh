#!/usr/bin/env bash
# Package and deploy only the existing Zayvi Preview Commerce API.
set -euo pipefail
umask 077
export AWS_DEFAULT_REGION=eu-west-2 AWS_REGION=eu-west-2 AWS_PAGER=""

cd "$(git rev-parse --show-toplevel)"
if [[ $# != 2 || "$(git rev-parse HEAD)" != "$1" || -n "$(git status --porcelain)" ]]; then
  echo "Run from a clean checkout with the reviewed commit and last verified AWS code hash." >&2
  exit 1
fi
observed="$2"
account="001961766018"
function_name="zayvi-preview-api"
function_arn="arn:aws:lambda:eu-west-2:${account}:function:${function_name}"
if [[ "$(aws sts get-caller-identity --query Account --output text)" != "$account" ]]; then
  echo "The AWS session is in a different account." >&2
  exit 1
fi

npm --prefix infra/lambda ci
npm --prefix infra/lambda run package
archive=infra/terraform/zayvi-api-bootstrap.zip
sha() { openssl dgst -sha256 -binary "$1" | openssl base64 -A; }
expected="$(sha "$archive")"

metadata="$(aws lambda get-function --function-name "$function_arn" \
  --query '[Configuration.FunctionArn,Configuration.RevisionId,Configuration.CodeSha256,Code.Location]' --output text)"
read -r arn revision live location <<< "$metadata"
if [[ "$arn" != "$function_arn" || -z "$revision" || "$revision" == "None" ]]; then
  echo "Could not verify the Preview Commerce API target and revision." >&2
  exit 1
fi
if [[ "$live" == "$expected" ]]; then
  printf 'Verified %s at %s\n' "$function_name" "$live"
  exit 0
fi
if [[ "$live" != "$observed" ]]; then
  printf 'Stopped because the deployed Preview Commerce API package has changed. AWS code hash: %s\n' "$live" >&2
  exit 1
fi

aws lambda update-function-code --function-name "$function_arn" \
  --revision-id "$revision" --zip-file "fileb://$archive" --dry-run >/dev/null
backup="$(mktemp -d "${TMPDIR:-/tmp}/zayvi-preview-api-rollback.XXXXXX")"
curl -fsSL --max-time 60 "$location" -o "$backup/$function_name.zip"
if [[ "$(sha "$backup/$function_name.zip")" != "$live" ]]; then
  echo "The rollback package did not match the deployed hash." >&2
  exit 1
fi
printf 'Verified rollback package: %s/%s.zip\n' "$backup" "$function_name"

aws lambda update-function-code --function-name "$function_arn" \
  --revision-id "$revision" --zip-file "fileb://$archive" \
  --query LastUpdateStatus --output text
aws lambda wait function-updated --function-name "$function_arn"
deployed="$(aws lambda get-function-configuration --function-name "$function_arn" \
  --query CodeSha256 --output text)"
if [[ "$deployed" != "$expected" ]]; then
  echo "The deployed code did not match the local package." >&2
  exit 1
fi
printf 'Verified %s at %s\n' "$function_name" "$deployed"
