#!/usr/bin/env bash
# Prints the private QuickBooks sign-in link and the connector URL. Both contain the secret key: keep them private.
set -euo pipefail
PN=$(gcloud projects describe apa-gmail-mcp --format='value(projectNumber)')
URL="https://qbo-mcp-${PN}.europe-west2.run.app"
K=$(gcloud secrets versions access latest --secret=qbo-mcp-key --project apa-gmail-mcp)
echo "1. Sign in to QuickBooks (once): $URL/connect/$K"
echo "2. Claude connector URL:          $URL/mcp/$K"
