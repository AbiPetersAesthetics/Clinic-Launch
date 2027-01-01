# ALFRED UX audit (January 2027)

Same method as docs/UX-AUDIT-2026-11.md and the clinic repo's ops/alfred-runs.md, Auditor.

## 1 January 2027

Every page in the navigation opened at 375 by 812 on a local copy of commit bc1d066, against the
production database, read only, at about 10:05. The December audit did not run, so this is the first
production measure since 17 November. Length is in screen heights, as the page loads and with every
section opened. This repository is public, so figures and names are left out on purpose.

**42 pages checked, 26 failing. Total 176 of 252.** A page fails if it scores 4 or less of 6,
if anything runs off the screen, or if it is an area page well over two screens. Lists may be long.
Since 17 November there are new pages, and two things happened at once: the clinic opened and the month
changed. Most failures come from those two.

| Page | See | Real | Told | Total | Loaded, opened | Overflow | Result | What failed, or is worth knowing |
|---|---|---|---|---|---|---|---|---|
| Today `/` | 1 | 0 | 1 | 2 | 16.1, 19.3 | none | Fail | 16 screens; the not booked count is wrong; replies waiting reads 0 and 6 on the same page |
| Money `/money` | 2 | 0 | 2 | 4 | 3.1, 3.7 | none | Fail | December's takings are counted as this month's against January's forecast |
| Build Cash Board `/money/build-cash` | 1 | 1 | 2 | 4 | 4.3, 4.3 | none | Fail | its lowest bank figure differs from Money, Cash Line and Stands Alone, with no word on why |
| Stands Alone `/money/stands-alone` | 2 | 2 | 1 | 5 | 1.5, 3.8 | none | Pass | December has ended and its actual month is still to come |
| Takings `/money/takings` | 2 | 0 | 1 | 3 | 1.9, 3.6 | none | Fail | December's takings set against the January plan; section still says booked before it opens |
| Obligations `/money/obligations` | 1 | 1 | 2 | 4 | 1.5, 4.9 | none | Fail | card balances typed 30 Nov; shows a Barclaycard 0% end date that the Today question says is unknown |
| Cash Line `/money/cash-line` | 1 | 0 | 1 | 2 | 5.8, 5.8 | none | Fail | the line stops on 31 Dec, so on 1 Jan it shows nothing ahead |
| Money Plan `/money/plan` | 2 | 1 | 2 | 5 | 6.7, 6.7 | none | Pass | built on a bank figure typed on 23 Dec, and says so |
| How the numbers are built `/money/workings` | 2 | 0 | 2 | 4 | 2.4, 31.5 | 21 elements, to 494px | Fail | all leads since 12 Nov divided by 14 days; says Winchester has no Google reviews |
| Growth `/growth` | 1 | 1 | 1 | 3 | 2.1, 3.4 | none | Fail | scores marketing 10 out of 10, Strong, under a verdict of Act, above target |
| Ads `/growth/ads` | 2 | 2 | 2 | 6 | 4.4, 5.7 | none | Fail | length only |
| Patient Maths `/growth/ads/patient-maths` | 2 | 1 | 2 | 5 | 6.1, 6.1 | none | Pass | cost per paying patient differs from Ads because voucher ads are left out; 3 paying in one place, 4 in another |
| Every ad and audience `/growth/ads/every-ad` | 2 | 2 | 2 | 6 | 2.0, 2.0 | none | Pass |  |
| Last 14 days `/growth/ads/last-14-days` | 2 | 2 | 2 | 6 | 2.0, 2.0 | none | Pass |  |
| Simulator `/growth/ads/simulator` | 1 | 1 | 2 | 4 | 3.2, 3.2 | none | Fail | says paying is not measured yet while its own funnel shows paying patients |
| How it works `/growth/ads/how-it-works` | 1 | 1 | 2 | 4 | 1.8, 1.8 | none | Fail | 30 days to count a paying patient in one line, 60 in another |
| Plan `/growth/plan` | 1 | 2 | 1 | 4 | 1.3, 1.3 | none | Fail | four closed headings and no sentence saying what is next |
| Studio `/growth/studio` | 1 | 0 | 1 | 2 | 1.2, 3.5 | none | Fail | queue from 15 Nov; next to film is a November clip; two ads called live while all are paused |
| Search and reviews `/growth/search` | 2 | 1 | 1 | 4 | 1.7, 4.9 | none | Fail | figures from 5 Dec while the repo file was refreshed on 31 Dec |
| Market `/growth/market` | 1 | 1 | 1 | 3 | 5.9, 5.9 | 2 elements, to 440px | Fail | Referrals tab runs off the screen; no takeaway, prices from 31 Aug |
| Patients `/patients` | 2 | 1 | 1 | 4 | 2.3, 3.0 | none | Fail | new patients this month is December's count; not booked count wrong |
| Treatment plans `/patients/plans` | 2 | 2 | 2 | 6 | 18.9, 18.9 | none | Pass | a list |
| Pathway `/patients/pathway` | 2 | 0 | 2 | 4 | 1.3, 51.4 | none | Fail | 62 not booked includes 12 people who have had a consultation; it is 50 |
| Due back `/patients/due-back` | 1 | 1 | 0 | 2 | 1.0, 1.0 | none | Fail | still says from 8 December |
| Reviews `/patients/reviews` | 1 | 1 | 0 | 2 | 1.2, 1.2 | none | Fail | asking for reviews still says from 8 December; review counts labelled Search Console, stale |
| Clinic `/clinic` | 2 | 1 | 2 | 5 | 2.1, 2.8 | 5 elements, to 380px | Fail | figure tiles run into each other and off the edge |
| Diary `/clinic/diary` | 1 | 1 | 2 | 4 | 1.8, 1.8 | none | Fail | December taken so far, on 1 January; no age at the top |
| Team and capacity `/clinic/team` | 1 | 1 | 1 | 3 | 1.0, 4.2 | none | Fail | diary fill said to be not measured, though it is read every Monday; planning-era staffing underneath |
| Compliance `/clinic/compliance` | 2 | 2 | 1 | 5 | 4.4, 4.4 | none | Pass | 0 of 20 dated, and says so |
| Gift vouchers `/clinic/gift-vouchers` | 2 | 2 | 1 | 5 | 3.3, 3.3 | none | Pass | old notes still say create in ANS |
| Skincare orders `/clinic/orders` | 2 | 2 | 2 | 6 | 2.6, 2.6 | none | Pass |  |
| Stock `/clinic/stock` | 1 | 2 | 0 | 3 | 1.0, 1.0 | 1 element, to 465px | Fail | no items, and the In stock box runs off the screen |
| Opening checklist `/clinic/opening` | 0 | 1 | 0 | 1 | 12.0, 12.0 | 18 elements, to 516px | Fail | a finished plan, with 13 critical risk flags and em dashes |
| More `/more` | 2 | 2 | 2 | 6 | 2.5, 2.5 | none | Pass |  |
| Notes `/notes` | 2 | 2 | 1 | 5 | 1.6, 1.6 | none | Pass | two acknowledgements from 21 and 22 Dec still wait for a run |
| Inbox `/inbox` | 2 | 2 | 2 | 6 | 5.6, 5.6 | none | Pass | a list |
| Activity `/activity` | 2 | 2 | 2 | 6 | 43.4, 43.4 | none | Pass | a list |
| Sources `/sources` | 2 | 2 | 2 | 6 | 2.3, 2.3 | none | Pass |  |
| Abi's screen `/abi` | 1 | 1 | 2 | 4 | 10.6, 12.0 | none | Fail | 10 screens; 19 clips to film this week comes from the November queue |
| Ready for Winchester `/abi/ready` | 0 | 1 | 0 | 1 | 7.3, 7.3 | none | Fail | 0 of 49 done, 49 overdue, three weeks after opening |
| Settings `/settings` | 2 | 2 | 2 | 6 | 1.0, 1.0 | none | Pass |  |
| Build `/build` | 2 | 2 | 2 | 6 | 2.1, 9.5 | none | Pass |  |

No page scrolls sideways; overflow is content clipped at the right edge.

### Causes, traced in the code

1. **The month rolled over and the takings did not.** `moneyOutlook` in api-server
   `boards/summaries.ts` takes the row whose period says "so far" and compares it with the current
   month's forecast. On 1 January that row was still December's. Money and Takings both read ahead of
   January because of it. Compare the row's own month, and say January has no takings yet. The same
   label sits on Diary, and on "New patients this month" on Patients.
2. **Not booked is too high.** The waiting list on Pathway counts people whose status is "had a
   consultation" as not booked (12 of 62). Today and Patients repeat the number.
3. **Consultations a month from the ads is about three and a half times too high.**
   `pages/money/workings.tsx` divides every lead and booking since 12 November by the number of running
   days in `days14`, which can never pass 14. It was 51 days.
4. **Two counts of replies waiting.** "Needs a person" and "Everyone who got in touch" read 0; "Do next"
   and "Follow-ups" read 6, from the older plan snapshot of 31 December.
5. **Four different lowest bank figures** on Money, Build Cash Board, Cash Line and Stands Alone. They
   may each be right on their own terms, but no page says what its figure includes.
6. **The search snapshot is not pushed.** seo/targets.json was refreshed on 31 December; ALFRED still
   holds 5 December. The Tuesday run reads the file but its instructions have no push step
   (`push-board.mjs seo`). An open card already asks about the refresh Action, which is working.
7. **The filming queue is not kept up.** ads/meta/videos.json has not changed since 15 November, and it
   feeds Studio, Growth, Ads, Today and Abi's screen.
8. **Acknowledgements are never picked up.** Two notes from 21 and 22 December still wait. Notes says
   the morning brief takes them; Today says the diary replies run does.

### Raised

Three cards, grouped by kind so they do not fill the question queue: wrong figures, phone layout and
length, and pages still written for before opening. The search item is not raised again.

### Lookups

- Insurance: the combined policy was bought on 1 December 2026 for 12 months, and the policy record in
  Drive gives renewal as December 2027. The exact day is not stated, and no employers' liability policy
  was found. Left open: the register is not changed by the Auditor.
- Training: eight certificates sent to Abi's clinic mailbox on 11 November 2026 probably hold the dates.
  This run could not open the attachments.
- Filming consent: the draft form in Drive says review October 2027. It is not approved yet, so the date
  is not in force.
