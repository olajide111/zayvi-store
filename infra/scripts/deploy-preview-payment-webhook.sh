#!/usr/bin/env bash
# Publish only the code of the existing Preview webhook Lambda.
set -euo pipefail
export AWS_DEFAULT_REGION=eu-west-2 AWS_REGION=eu-west-2 AWS_PAGER=''
cd "$(git rev-parse --show-toplevel)"
if [ -n "$(git status --porcelain --untracked-files=normal)" ]; then
  echo 'Run from a clean checkout of the reviewed Preview webhook commit.' >&2
  exit 1
fi
if [ "$(aws sts get-caller-identity --query Account --output text)" != 001961766018 ]; then
  echo 'Expected AWS Preview account 001961766018.' >&2
  exit 1
fi
function_name=zayvi-preview-kredal-webhook
revision="$(aws lambda get-function-configuration --region eu-west-2 --function-name "$function_name" \
  --query 'Environment.Variables.ZAYVI_PREVIEW_RELAY_SECRET_ARN && RevisionId' --output text)"
if [ -z "$revision" ] || [ "$revision" = None ]; then
  echo 'The existing Preview relay credential is missing.' >&2
  exit 1
fi
node infra/scripts/package-lambda.cjs payment-webhook
archive=infra/terraform/zayvi-kredal-webhook.zip
expected="$(openssl dgst -sha256 -binary "$archive" | openssl base64 -A)"
aws lambda update-function-code --region eu-west-2 --function-name "$function_name" \
  --revision-id "$revision" --zip-file "fileb://$archive" \
  --query '{Function:FunctionName,Status:LastUpdateStatus}' --output table
aws lambda wait function-updated --region eu-west-2 --function-name "$function_name"
deployed="$(aws lambda get-function-configuration --region eu-west-2 --function-name "$function_name" \
  --query CodeSha256 --output text)"
test "$deployed" = "$expected"
printf 'Verified Preview webhook code: %s\n' "$deployed"
