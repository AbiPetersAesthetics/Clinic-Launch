# R1 test plan and results: work lists and notes

Release: R1, Work lists and notes (see `docs/ALFRED-ROADMAP.md`).
Built: 17 December 2026, commit 0b5f642. Fixes from this test: see section 5.
Tested: 17 December 2026, evening.

## 1. What R1 is supposed to do

- Show every treatment plan (Patients > Treatment plans) and every skincare order
  (Clinic > Skincare orders) in one list each, with a stage and a plain flag for anything that
  needs a look.
- Let David or Abi leave a note on any plan or order, or a general note.
- Each note names the run that will pick it up and when. The run acts within its own rules and
  replies under the note. A reply that needs David shows as "Needs you".
- Show recent replies on Today, and every note on the Notes page.
- Never show more than a first name and an initial. Never store emails, phones or plan tokens.

## 2. Entry criteria

| Check | Result |
|---|---|
| Both builds pass | Pass |
| Deployed to Render and the bundle contains the new screens | Pass (index-Brh_oD6C.js) |
| Real data loaded (78 plans, 9 orders) | Pass |

## 3. How it is tested

| Layer | How | Where |
|---|---|---|
| Unit | The pure rules (flags, next run, note text, names) with fixed dates. No database. | `artifacts/api-server/tests/work-rules.test.mjs`, `npm run test:work` |
| API and bridge | A local API against the real database. Writes notes that start "R1 TEST" and removes them. | `artifacts/api-server/tests/r1-api.test.mjs`, `npm run test:r1` |
| Data | ALFRED's lists compared with the plan app's own API, by hand. | This file |
| Screens | Phone width (375px) in the browser, on the local build. | This file |
| Live runs | The cloud runs reading notes and replying, watched at their real slots. | Blocked until the owner approves the run changes |

## 4. Test cases and results

### Unit (37 cases): 37 pass

| Id | Case | Result |
|---|---|---|
| U1 to U5 | Plan outcomes read correctly: went ahead, in part, said no, no answer, not issued | Pass |
| U6, U7 | A patient reply waiting on us is red; our own last reply is not | Pass |
| U8 to U11 | Unopened at day 3 and last follow-up at day 25 flag at exactly those days | Pass |
| U12 | A plan with no status counts as open | Pass |
| U13 to U23 | Orders: collected, not paid, paid but not ordered (1 and 2 days), basket and sign-off notes, not arrived after 5 days, waiting to collect after 7 and 14 days | Pass |
| U24 to U30 | Next run in London time: same day, next day, skipping Sunday and Monday, hourly runs, summer time | Pass |
| U31 to U33 | Dashes become commas; text trimmed and capped at 2000 characters; empty text | Pass after fix 1 |
| U34 to U37 | Names shown as first name and capital initial; full names cut back | Pass after fix 2 |

### API, notes and bridge (31 cases): 31 pass

| Id | Case | Result |
|---|---|---|
| A1 to A5 | Both lists load; every row has a ref, stage and tone; an unknown list is refused; each list names its run and next slot | Pass |
| P1, P2 | No email, phone, plan token or plan link in any row | Pass |
| P3 | Every name is a first name and at most an initial | Pass after fix 2 |
| N1 to N7 | Empty note refused; note saved against its run; dashes swapped; unknown kind goes to the morning brief; author only David or Abi; row counts open notes; filters work | Pass |
| B1, B2 | The note appears in `open-notes` for the right run; `notes.mjs open` lists it | Pass |
| B3 | `notes.mjs` refuses a reply with a dash | Pass |
| B4, B5 | A done reply is applied, shows the run's name and leaves `open-notes` | Pass |
| B6 | An open reply keeps the note waiting, counts as Needs you and carries the earlier reply back to the run | Pass |
| B7 | A reply is applied once, however often the page reloads | Pass |
| B8 | A reply to a note that does not exist is ignored safely | Pass |
| B9 | Replies show on Today for three days and link to their list | Pass |
| O1 to O4 | Close and reopen; a note with a reply cannot be deleted; one without can; unknown action refused | Pass |
| S1, S2 | The live site refuses every list and note request from someone not signed in | Pass |
| C1 | No test notes left behind | Pass |

### Data against the source

| Id | Case | Result |
|---|---|---|
| D1 | Skincare orders: ALFRED against the plan app's skincare list | Pass: 9 of 9, same stages |
| D2 | Treatment plans: ALFRED against the plan app | Fail: the plan app has 80 plans (2 drafts, 30 open worth £43,592); ALFRED shows the 78 loaded at 14:54 (1 draft, 29 open worth £42,760). See defect 3. |

### Screens at phone width

| Id | Case | Result |
|---|---|---|
| V1 | Treatment plans: headline, source time, run and next slot, tabs with counts, rows by value | Pass |
| V2 | Open a plan, see what is in it and the emails, leave a note, see "Waiting for Treatment plans run, tomorrow 12:30", delete it | Pass |
| V3 | Skincare orders: tabs, stages, the basket flag in amber | Pass |
| V4 | Notes page: tabs, empty state, general note box naming the morning brief | Pass |
| V5 | Today: the notes block appears only when there are replies or waiting notes | Pass (hidden when empty, by design) |
| V6 | No sideways scroll, no dashes, no shadows on any R1 screen | Pass |
| V7 | Square corners | Minor: the shell's menu and tab pills are still rounded (not R1, see defect 6) |
| V8 | Patients and Clinic pages link to the new lists | Pass |
| V9 | Regression: Today, Money, Growth, Patients and Clinic load with no console errors | Pass |

### Live runs: blocked

These need the owner's yes to change the Treatment plans run and the Go-ahead responder.

| Id | Case |
|---|---|
| R1 | A note left on a plan before 11:00 on a clinic day is answered by 13:00 the same day |
| R2 | A note on an order is answered within 75 minutes on a clinic day |
| R3 | A note asking for something outside the run's rules comes back as "Needs you", with nothing sent to the patient (checked against the run's Sent folder) |
| R4 | A run with nothing to do still replies "Seen, nothing to do because ..." |
| R5 | Both lists are no more than 7 hours old at 19:00 on a clinic day (closes defect 3) |
| R6 | The pushed lists pass P1 to P3 |
| R7 | Each changed run logs to Activity |

## 5. Defects found

| No | Defect | Severity | Status |
|---|---|---|---|
| 1 | A dash in a note became " , " with a stray space | Minor | Fixed: dashes become ", " |
| 2 | A patient initial could show in lower case ("Ojasvi k") | Minor | Fixed: ALFRED tidies every name to first name and capital initial, whatever a run sends |
| 3 | The plans list goes stale: nothing refreshes it after the first load (2 plans missing by the evening) | Major | Open, blocked: closed by the run change (cases R5 and R6) |
| 4 | A passed collect-by date is not flagged (one order was due at a 16 Dec visit and is not marked collected) | Enhancement | Open: needs a date field from the plan app rather than free text |
| 5 | Repeated plan items are listed one by one ("Sculptra, Sculptra, Sculptra") | Enhancement | Open: show "Sculptra x3" |
| 6 | The menu and bottom tab pills are rounded, against the square-corner rule | Minor, older than R1 | Open |
| 7 | Three orders are marked arrived but their note says they may still be in the supplier basket | Data | Open: for Abi to confirm; the flag is doing its job |
| 8 | One order has no clinic because it is not linked to a plan | Data | Open: shown without a clinic |

## 6. Exit criteria

R1 passes when every case above passes, including the blocked live run cases, and defect 3 is
closed. Today: 68 automated cases pass, 2 data checks run (1 fail, blocked), 9 screen checks pass,
7 live run cases blocked on the owner's yes.
