# QuickBooks connector (qbo-mcp)

Intuit's own Claude connector is not available for UK companies, but the QuickBooks Online Accounting API is. This private MCP server signs in to our QuickBooks company through our own Intuit developer app and gives Claude full read and write access. Cloud Run, London (europe-west2), project apa-gmail-mcp, same pattern as the ANS and Gmail connectors.

## Tools

| Tool | What it does |
|---|---|
| `company_info` | Company name, country, financial year start. |
| `profit_and_loss`, `balance_sheet`, `cash_flow` | The three statements for a date range, optionally by month. |
| `run_report` | Any QuickBooks report: TaxSummary (VAT), AgedReceivables, AgedPayables, GeneralLedger, TransactionList, TrialBalance and more. |
| `query` | Read any entity with QuickBooks' query language (invoices, bills, purchases, accounts, tax codes). |
| `get` | One entity by type and id. |
| `write` | Create, update, delete or void any entity. Saves straight away. |
| `send_invoice` | Email an invoice from QuickBooks. |

## Set up

1. At developer.intuit.com, sign in with the QuickBooks login, create an app ("QuickBooks Online and Payments", scope Accounting), and get **Production** keys. Intuit asks for an app URL, a privacy policy URL and an end-user licence URL, and a short questionnaire; any clinic web page links will do for a private app.
2. In Cloud Shell: `git clone https://github.com/AbiPetersAesthetics/clinic-launch.git && cd clinic-launch/services/qbo-mcp && bash setup.sh`. It asks for the Client ID and Client Secret.
3. Add the redirect URI it prints (ending `/oauth/callback`) to the app's Production redirect URIs in the Intuit portal.
4. `bash show-url.sh`. Open link 1 and approve the QuickBooks company. Add link 2 in Claude: Settings > Connectors > Add custom connector, name "QuickBooks".

If the deploy warns about public access, open the ans-mcp style fix: Cloud Run > qbo-mcp > Security > Allow public access, and redeploy. The key in the URL is the protection.

## Rotate, redeploy, switch off

- Sign in again (new company or expired after 100 days unused): open link 1 from `show-url.sh`.
- New key: `openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add qbo-mcp-key --data-file=-`, rerun `setup.sh`, update the URL in Claude.
- Redeploy: `git pull`, then `bash setup.sh`.
- Switch off: `gcloud run services delete qbo-mcp`, disconnect the app in QuickBooks (Settings > Apps), remove the connector in Claude.
