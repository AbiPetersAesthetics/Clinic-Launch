#!/usr/bin/env bash
# One-off setup and redeploy for the plans connector, run from Cloud Shell in this folder.
# Makes the two secrets itself (nothing to type), stores them only in Secret Manager.
set -euo pipefail
gcloud config set project apa-gmail-mcp >/dev/null
gcloud config set run/region europe-west2 >/dev/null
echo "Enabling services (first run only)..."
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com >/dev/null

has() { gcloud secrets describe "$1" >/dev/null 2>&1; }
put() { has "$1" && gcloud secrets versions add "$1" --data-file=- >/dev/null || gcloud secrets create "$1" --replication-policy=user-managed --locations=europe-west2 --data-file=- >/dev/null; }

NEW_TOKEN=no
if ! has plans-agent-token; then openssl rand -hex 32 | tr -d '\n' | put plans-agent-token; NEW_TOKEN=yes; fi
if ! has plans-mcp-key; then openssl rand -hex 32 | tr -d '\n' | put plans-mcp-key; fi
echo "Secrets ready."

PN=$(gcloud projects describe "$(gcloud config get-value project 2>/dev/null)" --format='value(projectNumber)')
for S in plans-agent-token plans-mcp-key; do
  gcloud secrets add-iam-policy-binding "$S" --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null
done

echo "Building and deploying (about 3 minutes)..."
gcloud run deploy plans-mcp --source . --allow-unauthenticated --max-instances 2 --memory 256Mi --quiet \
  --set-secrets PLANS_AGENT_TOKEN=plans-agent-token:latest,MCP_PATH_KEY=plans-mcp-key:latest

echo
if [ "$NEW_TOKEN" = yes ]; then
  echo "NEXT: the plan app needs the token's fingerprint. Run  bash show-token-hash.sh  and add it in Vercel"
  echo "(treatment plan project > Settings > Environment Variables > PLANS_AGENT_TOKEN_SHA256, Production),"
  echo "then redeploy that project. Until then the connector's calls are refused. Then: bash test.sh"
fi
echo "Connector URL for Claude (contains the secret key, keep it private):  bash show-url.sh"
