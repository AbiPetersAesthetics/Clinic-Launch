#!/usr/bin/env bash
# One-off setup and redeploy for the QuickBooks connector, run from Cloud Shell in this folder.
# Asks for the Intuit app's Client ID and Client Secret itself; nothing is echoed or saved outside Secret Manager.
set -euo pipefail
PROJECT=apa-gmail-mcp; REGION=europe-west2
gcloud config set project $PROJECT >/dev/null
gcloud config set run/region $REGION >/dev/null
echo "Enabling services (first run only)..."
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com >/dev/null

has() { gcloud secrets describe "$1" >/dev/null 2>&1; }
put() { has "$1" && gcloud secrets versions add "$1" --data-file=- >/dev/null || gcloud secrets create "$1" --replication-policy=user-managed --locations=$REGION --data-file=- >/dev/null; }

if ! has qbo-client-id; then read -r -p "Intuit app Client ID (Production): " C; printf '%s' "$C" | put qbo-client-id; unset C; fi
if ! has qbo-client-secret; then read -r -s -p "Intuit app Client Secret (hidden): " S; echo; printf '%s' "$S" | put qbo-client-secret; unset S; fi
if ! has qbo-mcp-key; then openssl rand -hex 32 | tr -d '\n' | put qbo-mcp-key; fi
if ! has qbo-tokens; then printf '{}' | put qbo-tokens; fi
echo "Secrets ready."

PN=$(gcloud projects describe $PROJECT --format='value(projectNumber)')
SA="serviceAccount:${PN}-compute@developer.gserviceaccount.com"
for S in qbo-client-id qbo-client-secret qbo-mcp-key qbo-tokens; do
  gcloud secrets add-iam-policy-binding "$S" --member="$SA" --role=roles/secretmanager.secretAccessor >/dev/null
done
# The connector saves rotated QuickBooks refresh tokens back into qbo-tokens.
gcloud secrets add-iam-policy-binding qbo-tokens --member="$SA" --role=roles/secretmanager.secretVersionAdder >/dev/null

URL="https://qbo-mcp-${PN}.${REGION}.run.app"
echo "Building and deploying (about 3 minutes)..."
gcloud run deploy qbo-mcp --source . --no-invoker-iam-check --max-instances 1 --memory 512Mi --quiet \
  --set-env-vars PUBLIC_URL=$URL,GCP_PROJECT=$PROJECT \
  --set-secrets QBO_CLIENT_ID=qbo-client-id:latest,QBO_CLIENT_SECRET=qbo-client-secret:latest,MCP_PATH_KEY=qbo-mcp-key:latest

echo
echo "Deployed. Redirect URI to add to the Intuit app (Production): $URL/oauth/callback"
echo "Then run: bash show-url.sh   (it prints the private sign-in link and connector URL)"
