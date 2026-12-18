#!/usr/bin/env bash
# Prints the two values ALFRED needs on Render (owner, 18 Dec 2026), like a notepad, so they can be
# copied into Render > clinic-launch > Environment. Run in Cloud Shell: bash services/ans-mcp/show-alfred-keys.sh
# Both are private: do not paste them anywhere else.
set -euo pipefail
gcloud config set project apa-gmail-mcp >/dev/null 2>&1
echo
echo "PLAN_APP_KEY"
gcloud secrets versions access latest --secret=plan-app-key; echo
echo
echo "ANS_MCP_URL"
echo "$(gcloud run services describe ans-mcp --region europe-west2 --format='value(status.url)')/mcp/$(gcloud secrets versions access latest --secret=ans-mcp-key)"
echo
echo "Copy each value into the matching box in Render, then Save, rebuild, and deploy."
