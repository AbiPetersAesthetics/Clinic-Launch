#!/usr/bin/env bash
# One-off setup and redeploy for the bank connector, run from Cloud Shell in this folder.
# Asks for the Enable Banking application id and private key file; both go to Secret Manager only.
set -euo pipefail
gcloud config set project apa-gmail-mcp >/dev/null
gcloud config set run/region europe-west2 >/dev/null
PROJECT=$(gcloud config get-value project 2>/dev/null)
PN=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
URL="https://bank-mcp-${PN}.europe-west2.run.app"

echo "Enabling services (first run only)..."
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com >/dev/null

echo
echo "Redirect URL to give Enable Banking when you register the application:"
echo "  ${URL}/linked"
echo

has() { gcloud secrets describe "$1" >/dev/null 2>&1; }
put() { has "$1" && gcloud secrets versions add "$1" --data-file="$2" >/dev/null || gcloud secrets create "$1" --replication-policy=user-managed --locations=europe-west2 --data-file="$2" >/dev/null; }

if ! has eb-app-id; then read -r -p "Enable Banking application ID: " A; printf '%s' "$A" | put eb-app-id -; unset A; fi
if ! has eb-private-key; then
  read -r -p "Path to the private key .pem file you uploaded to Cloud Shell: " K
  put eb-private-key "$K"
  shred -u "$K" 2>/dev/null || rm -f "$K"
  echo "Key saved to Secret Manager and the uploaded file deleted."
fi
if ! has bank-mcp-key; then openssl rand -hex 32 | tr -d '\n' | put bank-mcp-key -; fi
if ! has bank-links; then printf '[]' | put bank-links -; fi
echo "Secrets ready."

SA="serviceAccount:${PN}-compute@developer.gserviceaccount.com"
for S in eb-app-id eb-private-key bank-mcp-key bank-links; do
  gcloud secrets add-iam-policy-binding "$S" --member="$SA" --role=roles/secretmanager.secretAccessor >/dev/null
done
# The connector saves each newly linked bank as a new version of bank-links.
gcloud secrets add-iam-policy-binding bank-links --member="$SA" --role=roles/secretmanager.secretVersionAdder >/dev/null

echo "Building and deploying (about 3 minutes)..."
gcloud run deploy bank-mcp --source . --allow-unauthenticated --max-instances 1 --memory 512Mi --quiet \
  --set-secrets EB_APP_ID=eb-app-id:latest,EB_PRIVATE_KEY=eb-private-key:latest,MCP_PATH_KEY=bank-mcp-key:latest \
  --set-env-vars GCP_PROJECT="$PROJECT",PUBLIC_URL="$URL"

echo
echo "Deployed. To see the connector URL (it contains the secret key, keep it private), run:"
echo "  bash show-url.sh"
