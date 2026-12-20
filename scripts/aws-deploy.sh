#!/usr/bin/env bash
# Puts Fog Mode online: one Lambda with an HTTPS address, a DynamoDB table and a one-minute schedule.
# Run from anywhere after `aws login`:  bash scripts/aws-deploy.sh     Safe to run again to update.
set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_REGION="${AWS_REGION:-ap-south-1}"
export AWS_PAGER=""
NAME=fog-mode
TABLE=fog-mode-trips
ROLE=fog-mode-lambda

[ -f data/processed/rail.json ] || { echo "Run npm run build-data first."; exit 1; }
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

echo "1/5 Table"
if ! aws dynamodb describe-table --table-name "$TABLE" >/dev/null 2>&1; then
  aws dynamodb create-table --table-name "$TABLE" --attribute-definitions AttributeName=id,AttributeType=S \
    --key-schema AttributeName=id,KeyType=HASH --billing-mode PAY_PER_REQUEST >/dev/null
  aws dynamodb wait table-exists --table-name "$TABLE"
fi
aws dynamodb update-time-to-live --table-name "$TABLE" \
  --time-to-live-specification Enabled=true,AttributeName=ttl >/dev/null 2>&1 || true

echo "2/5 Permissions"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  sleep 15 # a new role takes a moment to become usable
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name table --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"dynamodb:GetItem\",\"dynamodb:PutItem\",\"dynamodb:UpdateItem\",\"dynamodb:Scan\"],\"Resource\":\"arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/$TABLE\"}]}"

# Family emails: only topics this app names itself, never any other.
aws iam put-role-policy --role-name "$ROLE" --policy-name family --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"sns:CreateTopic\",\"sns:Subscribe\",\"sns:Publish\",\"sns:DeleteTopic\"],\"Resource\":\"arn:aws:sns:$AWS_REGION:$ACCOUNT:fog-mode-family-*\"}]}"

echo "3/5 Package"
mkdir -p build
rm -f build/lambda.zip
zip -qr build/lambda.zip package.json src public data/processed
# The push key is created once and kept, or phones already subscribed would stop receiving.
node --input-type=module -e '
  import { writeFileSync } from "node:fs";
  import { loadVapidKey } from "./src/vapid.js";
  const variables = { STORE: "dynamodb", FAMILY: "sns", TRIPS_TABLE: process.argv[1], TZ: "Asia/Kolkata", VAPID_KEY: JSON.stringify(loadVapidKey({})) };
  if (process.argv[2]) variables.VAPID_SUBJECT = process.argv[2];
  writeFileSync("build/env.json", JSON.stringify({ Variables: variables }), { mode: 0o600 });
' "$TABLE" "$(aws lambda get-function-url-config --function-name "$NAME" --query FunctionUrl --output text 2>/dev/null || true)"

echo "4/5 Function"
if aws lambda get-function --function-name "$NAME" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$NAME" --zip-file fileb://build/lambda.zip >/dev/null
  aws lambda wait function-updated --function-name "$NAME"
  aws lambda update-function-configuration --function-name "$NAME" --environment file://build/env.json >/dev/null
  aws lambda wait function-updated --function-name "$NAME"
else
  aws lambda create-function --function-name "$NAME" --runtime nodejs22.x --handler src/aws/lambda.handler \
    --role "arn:aws:iam::$ACCOUNT:role/$ROLE" --timeout 30 --memory-size 512 \
    --zip-file fileb://build/lambda.zip --environment file://build/env.json >/dev/null
  aws lambda wait function-active --function-name "$NAME"
fi
rm -f build/env.json # it holds the private push key

# A public address. Anyone who has it can use the app.
aws lambda create-function-url-config --function-name "$NAME" --auth-type NONE >/dev/null 2>&1 || true
aws lambda add-permission --function-name "$NAME" --statement-id public-url --action lambda:InvokeFunctionUrl \
  --principal '*' --function-url-auth-type NONE >/dev/null 2>&1 || true
aws lambda add-permission --function-name "$NAME" --statement-id public-invoke --action lambda:InvokeFunction \
  --principal '*' --invoked-via-function-url >/dev/null 2>&1 || true

echo "5/5 Schedule"
RULE_ARN=$(aws events put-rule --name fog-mode-recheck --schedule-expression 'rate(1 minute)' --query RuleArn --output text)
aws lambda add-permission --function-name "$NAME" --statement-id schedule --action lambda:InvokeFunction \
  --principal events.amazonaws.com --source-arn "$RULE_ARN" >/dev/null 2>&1 || true
aws events put-targets --rule fog-mode-recheck \
  --targets "Id=fog-mode,Arn=arn:aws:lambda:$AWS_REGION:$ACCOUNT:function:$NAME" >/dev/null

URL=$(aws lambda get-function-url-config --function-name "$NAME" --query FunctionUrl --output text)
echo
echo "Online at: $URL"
echo "Demo page: ${URL}demo"
