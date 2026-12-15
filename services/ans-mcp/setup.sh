#!/usr/bin/env bash
# One-off setup and redeploy for the ANS connector, run from Cloud Shell in this folder.
# Asks for the ANS connector login itself; nothing is echoed or saved outside Secret Manager.
set -euo pipefail
gcloud config set project apa-gmail-mcp >/dev/null
gcloud config set run/region europe-west2 >/dev/null
echo "Enabling services (first run only)..."
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com >/dev/null

has() { gcloud secrets describe "$1" >/dev/null 2>&1; }
put() { has "$1" && gcloud secrets versions add "$1" --data-file=- >/dev/null || gcloud secrets create "$1" --replication-policy=user-managed --locations=europe-west2 --data-file=- >/dev/null; }

if ! has ans-email; then read -r -p "ANS connector login email: " E; printf '%s' "$E" | put ans-email; unset E; fi
if ! has ans-password; then read -r -s -p "ANS connector password (hidden): " P; echo; printf '%s' "$P" | put ans-password; unset P; fi
if ! has ans-mcp-key; then openssl rand -hex 32 | tr -d '\n' | put ans-mcp-key; fi
echo "Secrets ready."

PN=$(gcloud projects describe "$(gcloud config get-value project 2>/dev/null)" --format='value(projectNumber)')
for S in ans-email ans-password ans-mcp-key; do
  gcloud secrets add-iam-policy-binding "$S" --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor >/dev/null
done

echo "Building and deploying (about 3 minutes)..."
gcloud run deploy ans-mcp --source . --allow-unauthenticated --max-instances 1 --memory 512Mi --quiet \
  --set-secrets ANS_EMAIL=ans-email:latest,ANS_PASSWORD=ans-password:latest,MCP_PATH_KEY=ans-mcp-key:latest

echo
echo "Deployed. To see the connector URL (it contains the secret key, keep it private), run:"
echo "  bash show-url.sh"
