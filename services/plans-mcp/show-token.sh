#!/usr/bin/env bash
# Prints the token the plan app must hold as PLANS_AGENT_TOKEN on Vercel. Keep it private.
set -euo pipefail
gcloud secrets versions access latest --secret=plans-agent-token; echo
