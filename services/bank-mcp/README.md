# Bank connector (bank-mcp)

A private, read-only MCP server that gives Claude live balances and transactions for every account the money runs through: Tide (business), Monzo (the joint account), Capital on Tap (business card) and the two credit cards (Virgin Money and Barclaycard), so ALFRED stops relying on typed bank and card figures that go stale after 7 and 31 days.

It reads through Enable Banking (enablebanking.com), a regulated Open Banking provider. Its free "restricted mode" only reaches accounts the owner has linked to our own application, which is exactly this use. Runs on Google Cloud Run in London (europe-west2), in the same project as the ANS and Gmail connectors.

**Read only.** No tool can move money or change anything at a bank. Open Banking account access cannot make payments, and none is asked for.

## Tools

| Tool | What it does |
|---|---|
| `find_bank` | Search the UK banks Enable Banking reaches; gives the exact name to link. |
| `link_bank` | Starts a link and returns a web address for David to approve in the bank's own app. Consent lasts up to 180 days. |
| `list_connections` | Each linked bank, its accounts and days of consent left (flags anything under 14). |
| `get_balances` | Live balance for every linked account, with type and as-of time. On a card, negative is owed. |
| `get_transactions` | One account's transactions between two dates, newest first, capped at 500. |
| `remove_connection` | Revokes one bank's consent. Only when David asks. |

## How it fits ALFRED

The Money watch run (07:50) reads `get_balances` and proposes the Tide and Monzo balances and the three card balances as an answer card on Today, with before and after shown; ALFRED's money facts still change one at a time on David's yes. `list_connections` feeds a relink card 14 days before consent lapses. Wiring that into the run book is a separate step.

## Security

- The connector URL is `https://<service>.run.app/mcp/<key>`; the key is 64 random characters in Secret Manager. Any other path returns 404.
- The Enable Banking private key and application id live in Secret Manager only. The uploaded key file is deleted by `setup.sh`.
- The list of linked banks (session ids, account names, last four digits) is kept in the `bank-links` secret, not on disk.
- `/linked`, where the bank returns David after approval, only accepts a state signed by this connector within the last hour.
- Nothing logs bank data, keys or request bodies.

## Set up

1. **Register at Enable Banking.** Sign up at enablebanking.com, open the control panel and add an application: environment Production, name "ALFRED bank feed". For the redirect URL, run step 2's first lines to see it (`https://bank-mcp-<project number>.europe-west2.run.app/linked`). The browser generates a key pair and downloads the private key as `<application id>.pem`. Keep it safe; it is not shown again.
2. **Activate restricted mode.** In the application, choose to link your own accounts and link Tide and Capital on Tap (business), then Monzo, the Barclaycard and the Virgin Money card (personal). Only linked accounts are ever readable.
3. **Deploy.** Open Cloud Shell in the `apa-gmail-mcp` project, upload the `.pem` file (the three-dot menu, Upload), then:

```
git clone https://github.com/AbiPetersAesthetics/clinic-launch.git && cd clinic-launch/services/bank-mcp && bash setup.sh
```

It asks for the application id and the path of the uploaded `.pem`, stores both in Secret Manager, deletes the file and deploys. Running it again redeploys.

4. **Connect to Claude.** Run `bash show-url.sh` and paste the URL into Claude, Settings, Connectors, Add custom connector, named "Bank".
5. **Link through the connector.** In a chat, ask Claude to link Tide. It calls `find_bank` and `link_bank` and gives you an address; approve in the Tide app. Repeat for each card. The return page lists the accounts linked.

Every 180 days (sooner if a bank sets a shorter limit) consent ends; ALFRED raises a relink card 14 days before.

## Not yet checked

Built and smoke-tested locally (key protection, signed return, tool list). It has not yet talked to Enable Banking: that needs the application from step 1. Enable Banking's coverage of Tide business, Monzo joint, Capital on Tap, Barclaycard and Virgin Money is to be confirmed (Capital on Tap is the least certain) with `find_bank` on the first run; if one is missing, the provider can be swapped (TrueLayer or Yapily) without changing the tools.
