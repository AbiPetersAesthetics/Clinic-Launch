# ANS connector (ans-mcp)

A private MCP server that gives Claude full access to our Aesthetic Nurse Software (ANS) account: it can read and change anything except prescriptions. ANS has no API, so it signs in with a dedicated staff login and uses the same requests the portal's own pages make. `endpoints.md` maps them.

Runs on Google Cloud Run in London (europe-west2), same pattern as the Gmail connectors.

## Tools

| Tool | What it does |
|---|---|
| `list_appointments` | Diary entries between two dates: times, practitioner, patient id and name, title. Blocks have no patient. |
| `get_availability` | Free online start times for a day, clinic and treatment, as patients see them. |
| `list_availability_exceptions` | One-off opening days and closures for a practitioner. |
| `search_patients` | Patient id, name and contact number for a search. Nothing else. |
| `list_treatments` | Every treatment with price, length and pricing flags. |
| `list_products` | Retail products and prices by brand. |
| `get_stock` | Retail stock levels. |
| `get_payments` | Totals from the first page of Payments, grouped by type, method and status. No names. |
| `add_availability_exception` | Open on a date or close for a range. |
| `ans_read` | Any portal page or feed by path: patient records, appointments, notes, reports, vouchers, settings. Returns readable text, form fields, embedded data and links. |
| `ans_write` | Any change by path: form posts (PUT, PATCH, DELETE via `_method`) or JSON. Saves straight away. |

Full access (owner, 15 Dec 2026): changes save straight away, with no preview step. Claude acts only on instructions in chat. Prescriptions, prescribers and pharmacy pages are blocked in the code and can never be read or changed.

## Security

- The connector URL is `https://<service>.run.app/mcp/<key>`. The key is 64 random characters in Secret Manager. Any other path returns 404.
- The ANS email and password live in Secret Manager only. The server keeps the session cookie in memory and never logs it, the password, or request bodies.
- One request a second to ANS. `--max-instances 1` keeps a single ANS session.
- Patient data (UK GDPR special category) stays in London and is only returned to Claude.

## Set up (Cloud Shell)

Quick way: `git clone https://github.com/AbiPetersAesthetics/clinic-launch.git && cd clinic-launch/services/ans-mcp && bash setup.sh`, then `bash show-url.sh`. Running `setup.sh` again redeploys. The manual steps below do the same.

1. In ANS: Settings > Staff Logins > add a login called "Claude Connector" with full (admin) access, so every page is reachable. Do not reuse your own login.
2. Open Cloud Shell in the same Google Cloud project as the Gmail connectors, then:

```
git clone https://github.com/AbiPetersAesthetics/clinic-launch.git
cd clinic-launch/services/ans-mcp
gcloud config set run/region europe-west2
gcloud services enable run.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

read -p "ANS connector email: " E; printf '%s' "$E" | gcloud secrets create ans-email --data-file=-
read -s -p "ANS connector password: " P; echo; printf '%s' "$P" | gcloud secrets create ans-password --data-file=-; unset P
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create ans-mcp-key --data-file=-

PN=$(gcloud projects describe $(gcloud config get-value project) --format='value(projectNumber)')
for S in ans-email ans-password ans-mcp-key; do
  gcloud secrets add-iam-policy-binding $S --member="serviceAccount:${PN}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
done

gcloud run deploy ans-mcp --source . --allow-unauthenticated --max-instances 1 --memory 512Mi \
  --set-secrets ANS_EMAIL=ans-email:latest,ANS_PASSWORD=ans-password:latest,MCP_PATH_KEY=ans-mcp-key:latest
```

`--allow-unauthenticated` is needed because Claude connects from the internet; the secret key in the path is what protects it.

3. Get the connector URL:

```
echo "$(gcloud run services describe ans-mcp --format='value(status.url)')/mcp/$(gcloud secrets versions access latest --secret=ans-mcp-key)"
```

4. In Claude: Settings > Connectors > Add custom connector. Name "ANS", paste the URL. Keep the URL private: it is the key.

## Rotate

- ANS password: change it in ANS, then `printf '%s' 'NEW' | gcloud secrets versions add ans-password --data-file=-` and redeploy (step 2, last command).
- Connector key: `openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add ans-mcp-key --data-file=-`, redeploy, then update the URL in Claude.

## Redeploy

`git pull` in `clinic-launch/services/ans-mcp`, then run the `gcloud run deploy` command again.

## Switch off

`gcloud run services delete ans-mcp`, then delete the "Claude Connector" login in ANS and remove the connector in Claude.

## When ANS changes a page

Tools return a plain error such as "ANS page layout has changed". Re-map the page (see `endpoints.md`) and update `src/tools.ts`.
