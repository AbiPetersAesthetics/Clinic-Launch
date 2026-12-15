#!/usr/bin/env bash
# Prints the SHA-256 fingerprint of the connector's token, for PLANS_AGENT_TOKEN_SHA256 on Vercel.
# The fingerprint is safe to paste anywhere: it cannot be used to sign in. The token itself never leaves Secret Manager.
set -euo pipefail
gcloud secrets versions access latest --secret=plans-agent-token | sha256sum | cut -d' ' -f1
