#!/usr/bin/env bash
# Deletes what aws-deploy.sh created, including all saved journeys.
export AWS_REGION="${AWS_REGION:-ap-south-1}"
export AWS_PAGER=""
aws events remove-targets --rule fog-mode-recheck --ids fog-mode
aws events delete-rule --name fog-mode-recheck
aws lambda delete-function-url-config --function-name fog-mode
aws lambda delete-function --function-name fog-mode
aws dynamodb delete-table --table-name fog-mode-trips >/dev/null
aws iam delete-role-policy --role-name fog-mode-lambda --policy-name table
aws iam delete-role-policy --role-name fog-mode-lambda --policy-name family
for topic in $(aws sns list-topics --query "Topics[?contains(TopicArn, ':fog-mode-family-')].TopicArn" --output text); do
  aws sns delete-topic --topic-arn "$topic"
done
aws iam detach-role-policy --role-name fog-mode-lambda --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam delete-role --role-name fog-mode-lambda
