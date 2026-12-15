# ANS portal endpoint map

Mapped 15 Dec 2026 from portal.aestheticnursesoftware.com, signed in, read only. No cookie values or patient details recorded.

## How the portal works

- Laravel app with Vue components. Sessions use a cookie plus a CSRF token (`meta[name=csrf-token]`, sent as `_token` in forms or `X-CSRF-TOKEN` in requests).
- JSON requests need `X-Requested-With: XMLHttpRequest` and `Accept: application/json`.
- There is no public API. ANS Integrations lists only GoCardless, Mailchimp, Xero, Klarna and Clearpay, plus Stripe and an "Export All" download.
- Much of the data is not fetched separately: it is embedded in the page as Vue component props (`:treatments`, `:brands` and so on), so the server must fetch the HTML page and parse the JSON out of the attribute.

## IDs

| Item | ID |
|---|---|
| Abi Peters (practitioner) | 15471 |
| Second diary resource | 17003 |
| Winchester clinic | 22893 |
| Bedhampton clinic | 21718 |
| Instance (account) | 31135 |

## Read endpoints

| Area | Method and path | Params | Returns |
|---|---|---|---|
| Diary | GET `/appointments/feed` | `cancelled=0`, `pending=0`, `start`, `end` (ISO), `timeZone=utc` | JSON array: `id, color, start, end, gap_start, confirmed, title, resourceIds[], client{id,name}`. Blocks such as "Admin Break" have no `client`. `title` holds the patient name, treatment and notes, so it must be stripped before returning. |
| Diary greying | GET `/practitioners/unavailable-times` | `date` | `{success, message, data{monthlyView[{from, isWholeDay}]}}` |
| Appointment detail | GET `/appointments/{id}` | | HTML partial (modal). Parse clinic, practitioner, treatment, price. `/appointments/{id}/edit` is the full edit page. |
| Availability rota and exceptions | GET `/settings/practitioner-availability-json/{practitionerId}` | | `{available, weeks[], exceptions[]}`. Exceptions: `id, specific_date, exception_date, range_from, range_to, from_time, to_time, type, whole_day, marks_not_available, clinic_id, practitioner_id`. |
| Public availability | GET `/practitioners/{p}/sort-availability` | `practitioner`, `date=DD/MM/YYYY`, `treatment_id[]`, `clinic_id` | Free start times (already used by the Sunday competitor run). |
| Treatment categories | GET `/treatments` (HTML) | | Prop `<reorder-treatment-type :types>`: `[{treatment_type, id}]` (10 categories). |
| Treatments in a category | GET `/treatments/{categoryId}` (HTML) | | Prop `<reorder-treatments :treatments>`: `id, name, price, fixed_price, use_practitioner_prices, length, interval, interval_units, deposit_required, hide_prices, retail_pricing, price_or_min_practitioner_treatment_price` and more. |
| Retail products | GET `/retail-products` (HTML) | | Prop `<reorder-retail-brands :brands>` (brands with products). |
| Stock | GET `/stock` (HTML) | | Table `Brand / Product / Stock`. |
| Payments | GET `/payments` (HTML) | `search` | Table: `Type, Invoice, Method, Deposit made at, Customer Email, Customer Name, Appointment Start, Description, Amount, Status`. Contains patient details: summarise totals only. |
| Reports | GET `/reports/overview` and the Patients, Business, Marketing, Financial, Practitioner tabs (HTML) | | Server rendered. Financial is the takings source; to map further in the build. |
| Patient search | GET `/clients/feed` | `search` | HTML card list. Parse id, name, phone, email only. |
| Clinics | GET `/clinics` (HTML) | | Table `# / Name`, edit links `/clinics/{id}/edit`. |
| Gift vouchers | GET `/settings/gift-vouchers` (HTML) | | Vue `<gift-vouchers>` with treatments, clinics and notification settings props. |

## Write endpoints (version 1 only)

| Action | Method and path | Fields |
|---|---|---|
| Treatment edit, including price | POST `/treatments/{id}` with `_method=PUT` | `_token, appointment_type, treatment_type, name, description, length, interval, interval_units, rebook_reminder, colour, qualified_practitioners[], approve_automatically, minimum_age, deposit_required`, plus price fields added by the `<treatment-retail-price>` component (`treatment_price`, `is_fixed_price`, `use_practitioner_prices`, practitioner prices). Must re-send every existing field, or ANS will blank it. |
| Availability exceptions | POST `/practitioners/{id}/set-availability-exceptions` (JSON, `X-CSRF-TOKEN`) | The whole exceptions array, replacing what is there. Dates `specific_date`, `range_from`, `range_to` as `D/M/YYYY`. Type 1 = open on one date (`from_time`, `to_time`, `whole_day 0`, `marks_not_available 0`). Type 3 = closed for a range (`whole_day 1`, `marks_not_available 1`). Weekly rota is a separate POST `/practitioners/{id}/set-availability` and is never touched. |
| Time block | From the diary's "block time" dialog | To capture during the build. |
| Stock count | POST `/stock` | `productType`, `retail_products_available_amount_N`, `retail_products_quantity_N` |

## Sign-in

GET `/login` for `_token`, then POST `/login` form-encoded `_token, email, password, remember`. A 302 away from `/login` means success. No two-factor step seen on 15 Dec 2026.

## Never expose

- POST `/payments/{id}/refund` (refunds through Stripe)
- Anything under `/exports`, consent forms, medical questionnaires, photo consent, prescriptions, clinical notes
- Delete routes (`_method=DELETE`)
