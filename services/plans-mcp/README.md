# Plans connector (plans-mcp)

A private MCP server that lets Claude work the treatment plan app (`/treatment-plan` on the clinic site) without a web browser. Before this, the scheduled plan tasks drove the app through Chrome on David's laptop, so a closed lid or an expired sign-in stopped them (owner, 15 Dec 2026).

It calls the app's own JSON API with a bearer token. The app does the work, so a plan built here lands exactly as one built on the builder screen: same directions, steps, title, aftercare, review date and repricing (shared code in `treatment-plan-app/lib/draft-items.ts` in the abi-peters-skin-clinic repo).

Runs on Google Cloud Run in London (europe-west2), same project and pattern as the ANS and Gmail connectors.

## Tools

| Tool | What it does |
|---|---|
| `list_plans` | Plans newest first: patient name and email, clinic, status, issued, link and expiry, views, outcome. Filter by status, days, name or email. |
| `get_plan` | One plan in full, with item ids, prices, steps, taken flags, total, link, and for a draft the pre-issue checks. |
| `find_patients` | Patients in the app by name or email. |
| `search_catalogue` | Products, treatments and prescription items on one price list (winchester, winchesterFounders, bedhampton), with the ref to add by. |
| `list_skincare` | Skincare tab rows. |
| `create_draft` | New draft for an existing patient, or a new patient. |
| `edit_draft` | Switch price list, remove lines, retype a price, add catalogue lines (times for a course), set the opening note. One save. |
| `issue_plan` | Issue a draft and return the patient link. Sends nothing. |
| `record_outcome` | "Did this convert?": went ahead, took some (with the taken items), did not go ahead, or clear. |
| `extend_link` | Reopen or extend a patient link. |
| `add_skincare`, `update_skincare` | Skincare tab rows. |

Nothing here emails a patient: patient emails go through Gmail, under each task's own rules. Deleting a plan or patient is not possible through the connector: the app refuses DELETE with the token. Every change is stamped "plans connector (Claude)" in the app's event log and on "Issued by".

## Security

- Connector URL: `https://<service>.run.app/mcp/<key>`. The key is 64 random characters in Secret Manager (`plans-mcp-key`). Any other path returns 404.
- App token: `plans-agent-token`, only in Secret Manager. The plan app's Vercel project holds only its SHA-256 fingerprint, `PLANS_AGENT_TOKEN_SHA256`, which cannot be used to sign in. The app accepts it only on `/api/` routes, never for a page, never for DELETE (`treatment-plan-app/lib/auth/agent.ts` and `middleware.ts`).
- The app's database key never leaves Vercel. The connector holds no patient data and logs no request or response bodies.
- Patient data stays in London and is only returned to Claude.

## Set up

1. Merge the plan app change (abi-peters-skin-clinic, `treatment-plan-app`) so Vercel deploys it. Without `PLANS_AGENT_TOKEN_SHA256` set it does nothing.
2. Cloud Shell, in the `apa-gmail-mcp` project:
   ```
   git clone https://github.com/AbiPetersAesthetics/clinic-launch.git && cd clinic-launch/services/plans-mcp && bash setup.sh
   ```
3. `bash show-token-hash.sh`, then in Vercel: the treatment plan project > Settings > Environment Variables > add `PLANS_AGENT_TOKEN_SHA256` (Production) with that value, save, and redeploy the project. `bash test.sh` checks the chain.
4. `bash show-url.sh`, then in Claude: Settings > Connectors > Add custom connector. Name it "Plans", paste the URL. Keep it private: it is the key.
5. Test: ask Claude to "list plans from the last 3 days with the Plans connector".

## Rotate

- App token: `openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add plans-agent-token --data-file=-`, `bash setup.sh` to redeploy, then `bash show-token-hash.sh` and replace `PLANS_AGENT_TOKEN_SHA256` on Vercel and redeploy the app.
- Connector key: `openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add plans-mcp-key --data-file=-`, `bash setup.sh`, then update the URL in Claude.

## Redeploy

`git pull` in `clinic-launch/services/plans-mcp`, then `bash setup.sh`.

## Switch off

`gcloud run services delete plans-mcp --region europe-west2`, remove `PLANS_AGENT_TOKEN_SHA256` from Vercel and redeploy the app, and remove the connector in Claude. The scheduled tasks fall back to Chrome.

## When it says the token was refused

The fingerprint on Vercel does not match the token, or the app was not redeployed after it was set. Run `bash show-token-hash.sh`, compare with Vercel, redeploy the app.
