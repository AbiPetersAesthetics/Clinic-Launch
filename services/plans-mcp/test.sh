#!/usr/bin/env bash
# Checks the whole chain from Cloud Shell without printing any secret:
# 1. the plan app accepts the token, 2. the deployed connector answers through its private URL.
set -euo pipefail
T=$(gcloud secrets versions access latest --secret=plans-agent-token)
echo -n "Plan app accepts the token: "
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $T" "https://www.abipetersskinclinic.co.uk/treatment-plan/api/catalogue/?list=winchester&q=microneedling"
URL="$(gcloud run services describe plans-mcp --region europe-west2 --format='value(status.url)')/mcp/$(gcloud secrets versions access latest --secret=plans-mcp-key)"
echo "Connector, list_plans for the last 3 days:"
curl -s -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" "$URL" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_plans","arguments":{"days":3}}}' \
  | grep -o '"patientName[^,]*' | sed 's/\\"//g' | head -20 || true
unset T URL
