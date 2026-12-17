# ALFRED roadmap: from work lists to the one place the clinic is run from (17 December 2026)

This roadmap follows `ALFRED-PLAN.md` (what ALFRED is) and `ALFRED-DESIGN.md` (how it looks). It is
drawn from the 17 December audits of the clinic's workflows, cloud runs, laptop runs and three
inboxes, and from the landscape blueprint (`abi-peters-skin-clinic/ops/alfred/landscape.src.html`).
One correction to that blueprint: the Money watch reads ALFRED's own figures, not QuickBooks.

Where things stand: 41 automations run the clinic and 12 of them tell ALFRED anything. ALFRED can
see 13 of the 61 workflow steps. About 227 automated emails a week reach accounts@, abi@ and
enquiries@; about 29 of them need action and about 150 are pure noise. 17 automations message
patients and none of them records it in ALFRED. About 63 patient emails went out in the fortnight
3 to 17 December.

Test plans and results for each release live in `docs/tests/`.

## 1. Principles of the build

**One place.** Every run reports to ALFRED. Every item the clinic works on (plan, order, lead,
voucher, visit, message, payment, stock line) appears in ALFRED as a list row with a stage and a
plain flag. Email, phone alerts and separate sheets become the backup, not the record.

**Notes answered by the next run.** Every list uses the Release 1 pattern:
- A run pushes an `items-<kind>` snapshot.
- David or Abi leaves a note on a row.
- ALFRED rewrites `open-notes`.
- The run that owns the list reads it on its next slot and acts within its own rules. It replies
  through `note-replies`, which ALFRED applies within 15 minutes.
- Every new list adds a row to `KINDS` in `lib/work-rules.ts` that names its run and its slots, so
  each note shows "picked up by X, next Y".

**Snapshots as the bus.** Cloud runs cannot reach the Render server. They reach ALFRED only through
four connector tools: `alfred_save_snapshot`, `alfred_latest_snapshot`, `alfred_log_run` and
`alfred_propose`. Redeploying the connector needs Cloud Shell, so every release is designed to need
no connector change:
- Runs push `items-<kind>` for lists.
- Runs push `<kind>-events` for things that happened (a to-do, a message sent, a lead, a sale).
- The server ingests each event snapshot once, keeping a high-water mark in `alfred_kv`, exactly as
  `ingestReplies` does for notes.
- Laptop runs use the same keys through `scripts/push-board.mjs` and `scripts/notes.mjs` by full
  path.
- If the owner later redeploys the connector, dedicated tools can replace the snapshots without
  changing any screen.

**The owner's standing rules are acceptance criteria in every release:**
- Spending, patient messages, publishing and deleting need the owner's yes in chat. ALFRED never
  sends a patient message itself; runs send only what their own rules already allow.
- Any change to a scheduled run prompt or SKILL.md is shown to the owner before it is saved.
- Patients appear as first name and initial at most. No email, phone number or plan token ever goes
  into a snapshot or a repo file.
- Money figures change one at a time with the owner. Nothing is assumed paid.
- No prescription-only medicine is named or priced in public copy.
- British English, with no em or en dashes anywhere.
- The treatment plan app look: white ground, serif titles, hairlines, no boxes and no shadows.

**Release, then test, then the next.** Each release is built, deployed and then put through a
complete test before the next one starts. Each test has six parts:
1. Build checks: both builds pass and the Build Cash Board renders.
2. Function tests: every acceptance criterion is checked against the live database.
3. A live run test: each changed run is watched at its real slot, at least two slots each.
4. Privacy and copy scans: every new snapshot key is scanned for `@`, runs of 10 or more digits,
   plan tokens, dashes and medicine names.
5. A phone walk-through at 375px with the owner, and with Abi where her screen changes.
6. A regression pass over every earlier release.

A release only goes to a run's prompt after the owner has seen the prompt change.

**What "done" means.** Done means four things:
- Every acceptance criterion passes and is recorded in `docs/tests/R<n>-...md`.
- Every run touched has logged two clean runs in Activity.
- The inbox emails the release replaces have stopped or been filtered, with the owner's yes.
- The owner has used it on his phone for at least three working days without going back to the old
  route.

Anything that fails becomes a fix inside the same release, not a debt carried forward.

## 2. The release sequence

The order removes the most email and owner effort soonest. The fixed date is 31 January 2027, when
the founders price check turns itself off and takes the only cloud watchdog with it. The seasonal
date is the January voucher redemptions that follow Christmas sales. The structural dependency is
that the patient timeline needs leads matched to patients first.

### R1. Work lists and notes (built and live; under test)

**Job.** See every treatment plan and skincare order in one place, and leave a note on any of them
that the next run acts on and answers.

**Replaces.** Opening the plan app's plan list and skincare tab to see status; emailing Abi or a run
with an instruction about one patient. Once the runs answer notes, the "Plan held for you"
back-and-forth starts moving into ALFRED; R3 finishes it.

**Data in.**
- The Treatment plans cloud run (12:30 and 18:30, Tue to Sat) pushes `items-plans` and
  `items-orders` from `plan_api` at the end of each run.
- The Go-ahead responder (hourly 09:05 to 19:05, Tue to Sat) re-pushes `items-orders` whenever it
  changes an order.
- Until a run pushes `items-plans`, the Clinic refresh `plans` snapshot is the fallback.

**Screens and actions.** Patients > Treatment plans and Clinic > Skincare orders; Notes page and
notes on Today (all built). Add a Consultations with no plan list (kind `consults`, already in
`KINDS`), or remove the kind until it has a list.

**Run changes** (prompt additions, shown to the owner before saving).
- Treatment plans run: read `open-notes` for kinds `plans` and `consults`; act within its existing
  rules (pause follow-ups, re-hold a plan, chase a note); save `note-replies`; push `items-plans`
  and `items-orders`.
- Go-ahead responder: the same for kind `orders`.
- Morning brief (laptop, 07:55): answer kind `general` with `scripts/notes.mjs`, by full path.

**Owner decisions before build.** Which runs answer which list (proposal as above, matching
`KINDS`). Whether a note can make a run send a patient email it would not otherwise send (proposal:
no; a note can pause, hold or re-time, and anything new to a patient becomes a decision for the
owner).

**Acceptance criteria.**
1. Each list is no more than 7 hours old at 19:00 on a clinic day.
2. A note left on a plan at 11:00 on a Tuesday is answered in ALFRED by 13:00 the same day.
3. A note on an order is answered within 75 minutes on a clinic day.
4. A reply with status `open` shows as "Needs you" on Today and on the Notes page.
5. No snapshot contains an email address, a phone number or a plan token.
6. A note never results in a patient message the run's rules would not have sent anyway, checked
   against the run's Sent folder.
7. A run that does nothing still replies "Seen, nothing to do because ..." rather than staying
   silent.

**Test focus.** Duplicate replies when two runs read the same note; notes on items that have left
the list; name collisions in first name and initial; the 15-minute ingest when Render has been
asleep; dashes swapped for commas.

**Depends on.** Nothing. **Size.** Small (to finish).

### R2. Every run reports to ALFRED, and the watchdog moves in

**Job.** One screen shows that every automation ran, what it did and whether anything was missed,
for laptop and cloud runs alike, before the founders check and its watchdog end on 31 January 2027.

**Replaces.** The watchdog inside the founders price check; phone pushes for run failures; the
owner checking whether the Clinic refresh ran (no success in its last five runs, since 12 Dec); the
Diary desk BCC to the personal inbox (about 35 duplicate emails a week, due to stop on 18 Dec:
confirm it has).

**Data in.**
- All 9 cloud runs call `alfred_log_run` at the end of every run, including quiet runs, with counts
  only: go-ahead responder, diary replies, treatment plans, founders check, QuickBooks checks, stop
  nurture, monthly review ask, competitor diary (Sundays), Chrome top-up (Mondays).
- The heartbeat (`heartbeat.ts` `SCHEDULES`) gains the cloud schedules.
- The Clinic refresh moves to a cloud run: it reads ANS through `ans_read` and `plan_api`, and
  pushes `clinic`, `plans` and `reviews` through `alfred_save_snapshot` at 07:30.
- The Ads pathway check stays on the laptop for Meta and Clarity until R5.

**Screens and actions.** More > Sources and Activity show each run with where it runs, the last
result, the next slot and missed slots. Today shows a missed patient-facing run as red; a missed
report run as a watch.

**Run changes.** A `log_run` step in every cloud prompt. The founders check keeps its watchdog until
R2 passes, then drops it. The Monday Chrome top-up becomes a laptop task or is disabled (cloud runs
have no Chrome). The Clinic refresh becomes a cloud prompt; the laptop task is disabled once the
cloud run has passed. Housekeeping: disable `weekly-gsc-refresh` (duplicates the daily GitHub
Action); fix the Auditor to read the hosted ALFRED, or disable it; list the orphan task folders for
the owner (deleting needs his yes).

**Owner decisions before build.** Approve the change to every cloud prompt (shown together). Agree to
move the Clinic refresh to the cloud. Decide the Monday Chrome top-up. Yes or no to deleting the 9
obsolete task folders. Confirm which runs count as patient-facing for the red rule.

**Acceptance criteria.**
1. Every enabled run (9 cloud and 11 laptop) has logged at least two runs in Activity.
2. Stopping a test run on purpose shows "missed" on Today within its grace plus 15 minutes.
3. Sources lists no run as "unknown".
4. The cloud Clinic refresh reproduces taken, booked, attendance and no-shows for the same day within
   £1 and 0 visits of the ANS Total sales detailed report, on three different days.
5. The founders check no longer contains the watchdog, and ALFRED flagged a deliberately missed cloud
   run before 31 January 2027.
6. No phone push is sent for a run failure that ALFRED already shows, unless the owner keeps pushes
   as a backup.

**Test focus.** Heartbeat false alarms from run jitter and from Render sleeping; the monthly review
ask's "days 1 to 10" schedule; cloud Clinic refresh figures on a Bedhampton Saturday; runs that exit
early still log.

**Depends on.** R1. **Size.** Medium. Deadline release: must pass by 22 January 2027.

### R3. Run emails become ALFRED to-dos, and Abi decides with a tap

**Job.** Everything a run needs a person for arrives as one to-do on Today (or on Abi's screen) with a
button. The ACTION, PROBLEM, "Plan held" and Diary desk emails stop being the place work happens.

**Replaces.** About 62 Claude-generated emails a week:

| Inbox | Source | Per week |
|---|---|---|
| accounts@ | Diary desk digests | 35 |
| accounts@ | ALFRED brief | 6 |
| accounts@ | Treatment plans PROBLEM and summaries | 3 |
| accounts@ | Founders PROBLEM | 1 |
| accounts@ | QuickBooks ACTION | 0.5 |
| accounts@ | Meta, capacity, SEO, journal and listings reports | 5.5 |
| accounts@ | One-off previews | 1.5 |
| abi@ | Plan held, Plan notes needed, ACTION order skincare and similar | 10 |

The report emails move in R11; this release cuts the ones that ask for action. Also replaced: the
stop-nurture phone pushes and Abi's "send it" email replies, which ALFRED never sees.

**Data in.** Each run saves a `run-todos` snapshot: `{ todos: [{ key, run, tier, ask, yesLabel,
noLabel, why, who, kind, ref, dueOn, forWhom }] }`. The server ingests it into `proposals` with the
same sorting and copy rules as `push-proposal.mjs` (one question under 120 characters, at most 9
open, no dashes, no medicine names), de-duplicating on `key`. Answers go back through a
`todo-answers` snapshot the server rewrites, the mirror of `open-notes`.

**Screens and actions.** Today: the questions, three at a time. Abi's screen: Plans held for you
(Send it, Hold), Plan notes needed, Order skincare (opens the R1 order row). More > Inbox keeps the
history. Diary desk "for you" items become to-dos with channel and first name.

**Run changes.** Treatment plans, go-ahead responder, diary replies, founders check, stop nurture and
QuickBooks checks write `run-todos` instead of the email, read `todo-answers` and act on a recorded
"Send it" as they act on Abi's email reply today, keeping the email only as a fallback. Stop nurture
moves from 09:30 and 17:30 to hourly.

**Owner decisions before build.** Approve the prompt changes. Agree that an Abi tap in ALFRED counts
as her "send it". Decide the push policy (proposal: pushes only for urgent clinical replies). Decide
whether to switch off each email once its to-do has worked for a week.

**Acceptance criteria.**
1. For one week, every ACTION, PROBLEM, Plan held and Diary desk "for you" item appears in ALFRED
   within one run slot.
2. Abi releases a held plan from her phone, and the plans run sends it on its next slot, logs it and
   closes the to-do.
3. No to-do contains contact details.
4. Never more than 9 open questions.
5. After switch-off, Claude emails to abi@ drop from about 10 a week to 0, and accounts@ Claude
   emails drop by at least 40 a week.
6. Stop nurture tags a booked lead within 75 minutes.

**Test focus.** Double action (Abi taps Send it and also replies by email); a to-do answered after
the run escalated it; two runs saving in the same minute; Abi's screen at 375px.

**Depends on.** R1, R2. **Size.** Medium.

### R4. Gift vouchers and gift sets

**Job.** Every voucher and gift set sold is in one list from sale to redemption, checked every day
against Stripe, the tracker and ANS, so no voucher reaches the desk without a matching ANS voucher.

**Replaces.** "Gift voucher sold" alerts; the Gift Voucher Tracker sheet as the working record; the
manual check that an ANS voucher exists. The voucher PDF chat stays but starts from an ALFRED row.

**Data in.** A daily cloud Voucher check run (07:15, plus 13:15 in December) reads the sale alerts or
GHL contacts, ANS gift vouchers and the tracker, and pushes `items-vouchers` (code, amount, buyer
first name and initial, delivery route, stages, redeemed). Optional: the Stripe webhook also posts
the sale to ALFRED with a shared secret.

**Screens and actions.** Money > Vouchers: Sold, PDF sent, In ANS, Collected or delivered,
Redeemed. Flags: "Sold 2 days ago, no ANS voucher" (act); "Gift set not collected after 14 days"
(watch). Notes answered by the Voucher check run.

**Run changes.** A new Voucher check run. The gift voucher chat ends by pushing the row update. If the
owner allows, the run creates the missing ANS voucher with `ans_write` after a yes.

**Owner decisions before build.** Who creates ANS vouchers. Set the Stripe webhook signing secret
(owner action, outstanding since 7 Dec). Whether the tracker sheet retires. Whether gift sets join
the skincare order list.

**Acceptance criteria.**
1. Every Stripe voucher or gift set sale since 6 Dec (excluding test sales) appears in the list.
2. Any sale without an ANS voucher is flagged within one daily run (tested with a deliberate gap).
3. No buyer email or phone number is stored.
4. A redeemed voucher shows Redeemed within a day.
5. Nothing is created in ANS without the agreed permission.

**Test focus.** Matching a sale to an ANS voucher by code and amount; part-redeemed vouchers;
collect-in-clinic for each clinic; unsigned webhook posts.

**Depends on.** R2, R3. **Size.** Small to medium. Before mid-January redemptions.

### R5. Leads in one place, matched to the patient

**Job.** Every enquiry (Meta forms, Skin Audit, website contact form, founders and QR forms, DMs,
walk-ins added by hand) is one list showing its stage to booked, attended and paid, matched to the
ANS patient once booked.

**Replaces.** Skin Audit alerts (8 a week), website enquiry alerts (2.5 a week), stop-nurture phone
pushes, opening GHL to see who has been contacted. The Ads pathway check reads the match table rather
than re-matching by name.

**Data in.** The stop-nurture run becomes the hourly Leads run: it reads GHL contacts and
opportunities and ANS notifications and patients, and pushes `items-leads` (first name and initial,
source, date, stage, days waiting, nurture state) and `lead-matches` (GHL id to ANS id, method, no
contact details). The Ads pathway check pushes Meta cost per lead into the same list.

**Screens and actions.** Patients > Leads: Not booked, Booked, Came in, Paid, Lost. Flags such as
"Skin Audit 2 days, not contacted" and "Booked, nurture still on". Notes answered by the Leads run.

**Run changes.** Stop nurture becomes Leads (hourly). The diary replies run reads `lead-matches`
before creating a new ANS client.

**Owner decisions before build.** Whether ANS and GHL ids may sit in ALFRED (internal ids, not
contact data). How walk-ins are added. Whether the lead alert emails stop.

**Acceptance criteria.**
1. Over 14 days, every Skin Audit and website enquiry email has a lead row within 75 minutes.
2. At least 90 percent of booked leads are matched automatically; the rest show as to-dos.
3. A lead booked in ANS has GHL nurture stopped within 75 minutes.
4. Cost per booked consultation and per paying patient on Growth come from the match table.
5. No contact details in any snapshot.

**Test focus.** Different emails in GHL and ANS; duplicate GHL contacts; Bedhampton leads; leads
from outside ads; a lead who books and cancels.

**Depends on.** R2, R3. **Size.** Medium.

### R6. The inbox sweep: event emails become to-dos, noise is filtered

**Job.** The emails that still matter become ALFRED to-dos and the rest are filtered, so the inbox
stops being a work queue.

**Replaces.** Healthxchange order emails (15 a week across two inboxes; only "awaiting your
signature" needs Abi), courier tracking (12), Google Business Profile (3.5), Stripe payouts (2),
GoCardless (1), Capital on Tap (1.5), ANS booking notices to Abi (13), go-ahead alerts (2.5), and
about 150 a week of noise, filtered or unsubscribed with the owner's yes.

**Data in.** A cloud Inbox sweep run (08:20, 12:20 and 16:20) reads the three inboxes by a rule table
kept in the repo and pushes `inbox-events` (kind, first name and initial or supplier, short summary,
link label; no bodies, no addresses). It labels each mail "In ALFRED" and never deletes.

**Screens and actions.** To-dos on Today and Abi's screen. A Sweep section in Sources: counts per
rule this week, and anything unclassified.

**Run changes.** A new Inbox sweep run. The diary replies run skips mail already labelled "In ALFRED"
for non-patient senders. Gmail filters only after the owner approves the list.

**Owner decisions before build.** Approve the rule table and each Gmail filter or unsubscribe.
Confirm nothing is ever deleted, only labelled or archived.

**Acceptance criteria.**
1. Over one week, every action email from the audit appears as a to-do within one sweep slot.
2. Fewer than 5 percent of automated emails are unclassified.
3. With the owner's yes, accounts@ arrivals fall from about 167 a week to under 40.
4. No email is deleted.
5. No address or body text is stored in ALFRED.

**Test focus.** A rule catching a patient email by mistake; Healthxchange's two accounts; HMRC and
Capital on Tap messages that matter; Gmail page caps.

**Depends on.** R3 (R4 and R5 own voucher and lead emails). **Size.** Medium.

### R7. One patient record and message timeline

**Job.** For any patient, one timeline shows every message sent and received on every channel, and
every run checks it before sending. One list shows replies waiting for a person, each with an owner.

**Replaces.** Each run's own Sent-folder search; reading GHL, abi@ Sent, accounts@ Sent and ANS sent
emails separately; the risk of a plan follow-up, a thank-you and a review ask reaching the same
patient in one week. In the 14 days to 17 Dec: 27 review asks, 11 feedback asks, 6 plan nudges,
4 plans, 4 go-ahead replies and about 10 desk replies, none recorded together.

**Data in.** Every patient-messaging run saves `patient-events` after each send and each inbound
message it reads (ANS id, first name and initial, channel, kind, run, time; a short label only). The
server keeps a `patient_events` table and rewrites `patient-timeline` (last 45 days) for runs to read
before sending. A daily Messages read pulls GHL outbound and ANS sent emails for patients seen
recently or booked soon.

**Screens and actions.** Patients > Messages: replies waiting, by owner and age. A patient page with
the timeline (no clinical content). A contact rule: at most one non-booking message per 5 days.

**Run changes.** Treatment plans, go-ahead responder, diary replies, monthly review ask and the gift
voucher chat read the timeline before sending and log after sending. One shared contact rule
replaces each run's own checks.

**Owner decisions before build.** The contact rule. ANS ids in ALFRED. Whether calls and desk
conversations are logged by a note. How long events are kept (proposal: 13 months of labels).

**Acceptance criteria.**
1. Over 14 days, every patient email in the four Sent sources and every GHL outbound message appears
   on the timeline within one day.
2. Runs send nothing in breach of the contact rule (tested by seeding a recent event).
3. The `patient-timeline` snapshot stays within a measured size limit for one read.
4. No message body, email address or phone number is stored.

**Test focus.** Snapshot size and read time; GHL contacts without an ANS id; a run that sends but
fails to log; the rule wrongly blocking a booking confirmation (booking messages are exempt).

**Depends on.** R3, R5. **Size.** Large.

### R8. Diary, visits and due back

**Job.** See the diary for both clinics through the day: today and tomorrow, approvals waiting,
no-shows, deposits, consultation outcomes, and patients due back for a top-up or the next course
session. A due-back message goes out only with the owner's yes.

**Replaces.** The next-morning-only view; the ANS pending-approval phone push; the "Due back"
placeholder; the ANS rebook reminder as the only rebooking mechanism.

**Data in.** The cloud Clinic refresh (from R2) adds 13:00 and 18:00 diary passes and pushes
`items-visits` (today, tomorrow, last 7 days: time, clinic, first name and initial, treatment
category, status, deposit, outcome) and `items-dueback` from ANS history and the treatment
intervals. Bedhampton Saturdays appear as a second clinic.

**Screens and actions.** Clinic > Diary with fill bars per clinic. Patients > Due back by treatment
and weeks overdue. A weekly decision on Today ("Send 6 due-back reminders?") with the messages
shown. Notes per visit answered by the Clinic refresh.

**Run changes.** More slots and lists for the Clinic refresh. A due-back reminder step that acts only
on an approved card and respects the R7 contact rule.

**Owner decisions before build.** Due-back intervals per treatment; the channel; no-show wording;
whether forms-complete may be read as a yes or no flag, without content.

**Acceptance criteria.**
1. Visit status matches ANS for 3 clinic days, including a Bedhampton Saturday once open.
2. A pending approval shows on Today within one diary pass.
3. The due-back list matches a hand check of 20 patients.
4. No due-back message is sent without an approved card.
5. No clinical notes are read or stored.

**Test focus.** Several treatments per patient; courses against single visits; membership visits;
same-day rebooks; both clinics on one day.

**Depends on.** R2, R3, R7. **Size.** Medium to large.

### R9. Skincare orders to the supplier, and stock in one place

**Job.** A skincare sale moves from paid, through a prescription step if needed, into one weekly
supplier basket per account, then arrived, ready email, collected and chased, with no step living in
an email. Stock is one count per item, with use forecast from the diary.

**Replaces.** The six manual steps across four systems; "ACTION: order skincare" emails; ad hoc
reorder reminders; three separate stock counts (ANS retail, ALFRED stock, plan app orders).

**Data in.** The go-ahead responder and plans run mark `paid` from ANS invoices, never from a payment
link alone. A "needs prescription" stage. A nightly Stock run reads ANS `get_stock` and pushes
`items-stock`; stock items gain supplier, pack size, unit cost, lead time, batch and expiry. Usage
is estimated from the next 14 to 28 days of bookings. Every Monday a `supplier-basket` per supplier
account combines patient orders and restock.

**Screens and actions.** Skincare orders gains "Needs prescription" and "In basket". Clinic > Stock:
on hand, forecast use, days left, reorder point. Monday basket: Abi orders by hand and taps Ordered.
A collection chase after the collect-by date.

**Run changes.** The go-ahead responder stops emailing Abi and creates order stages. A new Stock run.
The Inbox sweep links Healthxchange emails to the basket.

**Owner decisions before build.** Ordering stays human (confirm). Which supplier accounts and why
two. ANS stock stays read only (proposal). Reorder points and lead times.

**Acceptance criteria.**
1. No order reaches "In basket" without paid confirmed from ANS.
2. Every prescription item passes "Needs prescription".
3. Over two weeks, every Healthxchange order matches a basket.
4. Stock for each retail item agrees with ANS after the nightly run.
5. An item forecast to run out within its lead time raises a reminder.
6. Nothing is ordered or paid by a run.

**Test focus.** Payment links mistaken for payment; gift sets; part deliveries; the VAT split;
items ANS does not stock.

**Depends on.** R1, R3, R6, R8. **Size.** Large.

### R10. Money joined up

**Job.** Money in ALFRED is checked against the books: QuickBooks findings, bank balances, Stripe
payouts, VAT so far, supplier bills due, memberships and failed direct debits, refunds recorded as
decisions. Any difference becomes a question, one figure at a time.

**Replaces.** "ACTION: QuickBooks" emails; typing the bank balance from memory (it becomes a confirm
of the QuickBooks figure); Stripe payout and GoCardless emails; supplier bills seen only in
QuickBooks; four copies of the price list with no drift check.

**Data in.** The QuickBooks run (07:53) pushes `money-qbo` (bank balances, VAT so far, uncategorised
items, bills due in 30 days, supplier spend). A weekly Memberships read pushes `items-members`. A
nightly price check compares ANS, the plan app, the website price list and the ALFRED treatments
table and pushes `price-drift`.

**Screens and actions.** Money > Command shows "QuickBooks says" beside "ALFRED holds", with a
question for each difference. Money > Bills, Members, Refunds (a decision log, never actioned by a
run).

**Run changes.** The QuickBooks run logs and pushes instead of emailing. The Money watch compares
ALFRED with `money-qbo` and raises one question per difference; it never changes a figure itself.

**Owner decisions before build.** Which QuickBooks accounts count as the bank. Whether QuickBooks
becomes the source of the bank figure, confirmed each time. Whether membership detail may be read
from GoCardless. Whether founders pricing continues after 31 January.

**Acceptance criteria.**
1. Bank and VAT figures match QuickBooks on the day.
2. No money figure changes without an owner answer, checked in Activity.
3. Every failed GoCardless payment in 14 days shows as a to-do.
4. A deliberate price difference is flagged by the next nightly run.
5. The money consistency check passes after every change.

**Test focus.** Payout timing against the bank; filed VAT periods; duplicate questions; nothing
assumed paid.

**Depends on.** R2, R3, R6, and R4 for voucher liabilities. **Size.** Medium to large.

### R11. Marketing and reputation

**Job.** Ads, search, reviews, content and newsletters reported in ALFRED Growth, with reviews asked
against received, and the monthly and seasonal reminders as ALFRED reminders, not emails or waiting
chat sessions.

**Replaces.** Meta evergreen emails (2 a week), capacity review email (1), SEO, journal and listings
emails (2.5), Semrush and Local Falcon reports (4), the newsletter reminder waiting in a chat
session, the seasonal nurture reminder.

**Data in.** The Meta and capacity reviews push `growth-week` instead of emailing. The monthly review
ask logs who was asked (R7 events). Search and reviews reads reviews received. Newsletter and
seasonal reminders become `remind` items with a due date.

**Screens and actions.** Growth > Reviews: asked, received, rate. Growth > Command: the weekly ads
verdict. Notes on a campaign, answered by the Meta review.

**Owner decisions before build.** Which report emails stop. Review replies still need a yes per reply
(proposal: as now).

**Acceptance criteria.**
1. No unconditional report email for two weeks.
2. Asked against received matches the review ask's own log for January 2027.
3. The newsletter reminder appears on Today by the 27th and closes when the template is updated.

**Depends on.** R2, R3, R7. **Size.** Small to medium.

### R12. Team, rota and compliance

**Job.** ALFRED reads the real clinic days from ANS (Abi Tuesday to Friday in Winchester, Saturdays
in Bedhampton from January 2027), holds simple fridge, waste and complaints logs on Abi's screen,
and shows renewals and the capacity trigger for a second clinician or a Patient Coordinator.

**Replaces.** Clinic days guessed from appointments; closures changed in ANS only; paper fridge and
waste logs; no complaints register; renewals with no reminders tied to evidence.

**Data in.** The Clinic refresh reads availability exceptions and opening days and pushes `rota`. Abi
records fridge and waste entries in ALFRED directly. Complaints are notes of kind `complaint`, first
name and initial only, no clinical detail.

**Screens and actions.** Clinic > Team: days per clinic, closures, capacity against demand. Abi's
screen: fridge log, waste log, renewals due. Clinic > Compliance: the registers, and the CQC
decision for Q1 2027 as a dated decision.

**Owner decisions before build.** What the logs record; who sees complaints; the second clinician
trigger figure.

**Acceptance criteria.**
1. ALFRED's clinic days match ANS for the next 8 weeks, including the first Bedhampton Saturday.
2. A closure added in ANS shows in ALFRED the next morning.
3. Abi can log a fridge reading in under 15 seconds on her phone.

**Depends on.** R2, R8. **Size.** Medium.

## 3. Summary

| Release | Job | Replaces | Size | Depends on |
|---|---|---|---|---|
| R1 Work lists and notes | Plans and orders in one place, notes answered by the next run | Opening the plan app and skincare tab | Small (finish) | None |
| R2 Every run reports | Every run logged and watched; Clinic refresh in the cloud | Founders watchdog (ends 31 Jan), failure pushes, failing laptop refresh | Medium | R1 |
| R3 To-dos, not emails | Run asks become taps for David and Abi | About 62 Claude emails a week | Medium | R1, R2 |
| R4 Vouchers and gift sets | Sale to redemption, checked daily against ANS | Voucher alerts, tracker sheet | Small to medium | R2, R3 |
| R5 Leads | Every lead in one list, matched to the patient | Skin Audit and enquiry alerts, GHL visits | Medium | R2, R3 |
| R6 Inbox sweep | Event emails become to-dos, noise filtered | About 60 event and 150 noise emails a week | Medium | R3 |
| R7 Patient timeline | One message record every run checks first | Six separate Sent checks | Large | R3, R5 |
| R8 Diary and due back | Both clinics through the day, outcomes, due back | Next-morning view, approval pushes | Medium to large | R2, R3, R7 |
| R9 Orders and stock | Paid to basket to collected; one stock count | Six manual steps, three stock counts | Large | R1, R3, R6, R8 |
| R10 Money joined up | ALFRED checked against QuickBooks, bills, members, prices | QuickBooks emails, typed bank figure | Medium to large | R2, R3, R4, R6 |
| R11 Marketing and reputation | Reports and reminders in Growth | About 9.5 report emails a week | Small to medium | R2, R3, R7 |
| R12 Team and compliance | Real clinic days, logs, registers | Guessed clinic days, paper logs | Medium | R2, R8 |

Indicative order (not a promise): R1 test this week; R2 passed by 22 January 2027; R3 and R4 in
January, R4 before redemptions peak; R5 and R6 in February; R7 to R12 from March, each only after the
previous release has passed its test.

## 4. Risks and the owner's decisions, in the order they will be needed

1. **(R1)** Confirm that a note can pause or re-time but never add a patient message on its own.
   Approve the prompt additions for the plans run, the go-ahead responder and the brief.
2. **(R2)** Approve the logging step for every cloud prompt, seen together. Move the Clinic refresh to
   the cloud. Decide the Monday Chrome top-up and the 9 obsolete task folders. Risk: if R2 slips past
   31 January 2027, cloud patient runs can fail silently.
3. **(R2) Render sleeping.** The heartbeat and note ingest pause while Render sleeps, which can show
   false "missed" alarms. Decide whether to keep it awake.
4. **(R3)** Abi's tap counts as her "send it"; the push policy; when each email is switched off.
5. **(R4)** Set the Stripe webhook signing secret (unsigned since 6 Dec). Who creates ANS vouchers.
   Whether the tracker retires. Risk: a Christmas voucher that cannot be redeemed in January.
6. **(R5)** ANS and GHL ids in ALFRED; walk-ins; whether lead alert emails stop.
7. **(R6)** The rule table and each Gmail filter. Risk: a rule catching a patient email; the rule is
   label, never delete, and patients are never filtered.
8. **(R7)** The contact rule and retention; calls and desk conversations as notes. Risk: snapshot
   size through the connector.
9. **(R8)** Due-back intervals, channel and no-show wording; forms-complete as a flag.
10. **(R9)** Ordering stays human; supplier accounts; reorder points; ANS stock read only.
11. **(R10)** Bank accounts in QuickBooks; QuickBooks as the bank source; GoCardless memberships;
    founders pricing after 31 January. Every difference is a question, never an automatic change.
12. **(R11)** Which report emails stop.
13. **(R12)** What the logs record; who sees complaints; the second clinician trigger.

Risks that run through every release:
- **Prompt drift.** Each prompt change is shown to the owner first and versioned in
  `ops/alfred-runs.md`.
- **Snapshot growth.** `board_snapshots` keeps every push, so ALFRED needs a retention rule. Pruning
  is a deletion and needs the owner's yes.
- **Privacy at the source.** Contact details are kept out by the run prompts, and ALFRED tidies every
  name it shows to first name and initial. The server should also refuse an event snapshot that
  breaks the rule and raise it on Today.
- **The `alfred_propose` gap.** The connector's tool has no tier, ask or labels, so until it is
  redeployed cloud runs raise to-dos through `run-todos` and the server applies the sorting rules.
