#!/usr/bin/env bash
# Prints the private connector URL to paste into Claude > Settings > Connectors.
set -euo pipefail
echo "$(gcloud run services describe plans-mcp --region europe-west2 --format='value(status.url)')/mcp/$(gcloud secrets versions access latest --secret=plans-mcp-key)"
