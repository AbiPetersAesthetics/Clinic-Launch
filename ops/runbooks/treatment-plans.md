# Runbook: Patients: treatment plans, follow-ups, missing notes

Reference sections moved verbatim out of the scheduled task's prompt on 19 Dec 2026 (David: token use). The task reads a section only when its run has work of that kind. Edit a section here and the task picks it up on its next run; keep the section titles, because the prompt points at them by name.

## FAST READS IN ANS

FAST READS IN ANS (all through ans_read):
- Diary: ans_read("/appointments/feed?start=...&end=...&cancelled=0&pending=0&timeZone=Europe/London") returns JSON with client id, name, start, end and clinic resource (15471 = Winchester, 17003 = Bedhampton). It has no status field. Use it only to list appointments, never to judge free slots.
- Status and notes: ans_read("/clients/{id}", raw_html true). Appointment status is in span[data-appointment-record-status] inside an h2 (today's heading is prefixed "Today", so do not match dates naively). Notes are .list-group-item.deletable with the timestamp in .pull-right. Notes show no author, so identify a plan note by its date (on or after the visit) and its wording. Add ?cancelled=1 to see cancelled appointments. (The plain text view of /clients/{id}, without raw_html, also lists each appointment with "Arrived" under it when set, and the notes in full.)
- Retail sales: ans_read("/clients/{id}") and take the props entry with component "client-retail-products" and prop ":client_retail_product_sales". It is an array with one entry per retail invoice: id (the invoice number: id 27328 is PINV_0027328, i.e. "PINV_" plus the id padded to 7 digits), created_at and formatted_created_at (sale date), clinic_id (22893 Winchester, 21718 Bedhampton), total_paid and total_due (in pence: 60000 = £600.00, this is the invoice total), retail_products (each with name, price, and pivot.quantity), payments (each with amount in pence and payment_type; a "full_amount" entry is created when a payment link is sent, so it does NOT prove payment). Treat an invoice as paid only if the ANS invoice view shows Balance £0.00 or the Total sales detailed report (/reports/financial/total-sales-detailed) shows it paid; otherwise treat it as unpaid. An empty array means no retail sales on that record. (If the props block is ever too large and comes back as a note, use raw_html:true and parse the attribute.)
- Emails sent to the patient: ans_read("/clients/{id}/sent-emails") returns JSON, only 5 per page. Read ALL pages (?page=2 and so on) before concluding anything about the earliest "Appointment Confirmation".
- Free slots: get_availability for the treatment and clinic, cross-checked with list_appointments for the day.
- Founders and rebooked consultations (David, 29 Dec 2026): a consultation first booked before 8 December 2026, then cancelled and rebooked (online or by the clinic), counts as the same consultation. Its original Appointment Confirmation date decides the price list, so use "winchesterFounders" without flagging it.
- Before raising any flag that a patient reply needs sending by hand (including after an ALFRED note approves a suggested reply), read the patient's thread in full. If the clinic has already replied after their message, do not raise the flag; answer the note as done, saying when the reply went. The plans run still never sends such a reply itself: David reviews and sends these (29 Dec 2026).

## PART A STEP 8 ITEM RULES

   - "x3" or "course of 3" = the line three times, except polynucleotides: "Polynucleotides - Course of 3 (One Area)" (should show £600 on founders and £675 on usual prices; if it shows anything else, send the plan but add it to the problem email).
   - Tretinoin with no strength = "Tretinoin 0.05% gel".
   - Any Nu-Derm Transformation System (Fx or Rx) on the plan: "Tretinoin 0.05% gel" must be on the plan too, even if the note does not mention tretinoin (David, 12 Dec 2026), unless a tretinoin is already there. If the notes mention pregnancy, breastfeeding or trying to conceive, HOLD instead.
   - Microneedling with no area stated = "Microneedling - Face" (David, 11 Dec 2026: presume full face). Do not hold for this.
   - "Elastiderm serum" = "Elastiderm Facial Serum" (David, 11 Dec 2026). Do not hold for this.
   - "Pro-C serum", "Professional-C serum" or "vitamin C serum" from Obagi with no strength = "Professional-C Serum 15%" (David, 11 Dec 2026). Do not hold for this.
   - "Dermal filler package 2ml" = "Nasolabial Fold Correction - 1ml" plus "Marionette Line Correction - 1ml", each with price "£210" (founders) or "£247.50" (usual).
   - "OR", "vs", "for comparison": add both options.
   - Any skincare on the plan: add "Sun Shield Tint SPF50, Cool". Never Sun Shield Mineral.

## PART A STEP 11 PLAN EMAIL

   Subject: Thank you for visiting us today, <First name>   (visit not today: "Thank you for visiting us, <First name>")
   Hi <First name>,
   It was lovely to see you at our Jewry Street clinic in Winchester today. (Bedhampton: "at the clinic in Bedhampton today". Not today: "on <weekday>".)
   If you have a moment, an honest Google review would mean a lot to us as a new clinic. It helps other people find us: https://g.page/r/CbzOmkNsZrnOEBM/review   (Bedhampton visit: "an honest Google review would mean a lot to us: https://www.abipetersskinclinic.co.uk/review/bedhampton/". Or the thank-you line from step 10.)
   YOUR SKIN PLAN. Everything we talked about is written up here: <plan link>. When it asks, enter your surname, <Surname>.
   [Only if 8b found something] Thank you for getting started already. Your plan shows what you've begun and what's still to think about. [If a treatment is booked, add: "We look forward to seeing you on <weekday> <date> <Month>."]
   We'd also love to hear how your visit was, good or bad. Just reply to this email.
   Warm regards,
   Abi Peters Skin Clinic
   Small footer: If you have pain, skin colour change or any change in your vision after treatment, call 07849 989869 now. Out of hours call 111, or 999 in an emergency.

## PART E STEP 4 THANK-YOU EMAIL

   Subject: Thank you for visiting us, <First name>
   Hi <First name>,
   Thank you for coming in to see us on <weekday>. (Visit today: "today".) We hope you're pleased so far.
   We'd really value your honest feedback, good or bad. Just reply to this email, it all helps us improve.
   If you have a moment, an honest Google review would mean a lot to us as a new clinic in Winchester: https://g.page/r/CbzOmkNsZrnOEBM/review   (Bedhampton visit: "an honest Google review would mean a lot to us: https://www.abipetersskinclinic.co.uk/review/bedhampton/". Or the thank-you line from step 3.)
   If anything doesn't feel right, just reply or call us and Abi will get back to you.
   Warm regards,
   Abi Peters Skin Clinic
   Small footer: If you have pain, skin colour change or any change in your vision after treatment, call 07849 989869 now. Out of hours call 111, or 999 in an emergency.

## PART F. LOOK-BACK ON ISSUED PLANS (every run; David, 12 Dec 2026)

For every plan issued in the last 45 days (including plans sent by hand), find the patient in ANS (by email, then name) and run the 8b checks from the consultation date onwards (so purchases and bookings made before the plan was written count too). Then:
- Outcome blank, and something taken or booked that the plan lists: record it exactly as 8b (note "Found in ANS on <date>: ..."), and update the Skincare tab as 8b.
- Outcome already "partial" or "converted": add any newly matched items (resend takenItemIds with the earlier ones plus the new, raise value by their value, append to the note with the date). Never untick anything or lower value.
- Outcome recorded as declined, but ANS now shows a matching purchase or booking: do not change it; put it in the problem email.
- Never email the patient from Part F. Part B already stops follow-ups for anyone with a booking or sale after the consultation, and a recorded outcome stops them for good.
The go-ahead responder task (separate) records outcomes for go-ahead taps; if its note is already there for the same items, do not duplicate.

## RETAIL BOUGHT BUT NOT IN THE NOTE

RETAIL BOUGHT BUT NOT IN THE NOTE (David, 18 Dec 2026). Abi often sells skincare straight after the consultation and sometimes forgets to write it in her note. The plan is the patient's record of what was recommended and what they have started, so:
R1. At step 8b, before issuing: for every retail invoice line dated on or after the visit date that is NOT already on the plan, add that product to the draft (rewrite the draft with POST /api/automation/plans and planId, keeping every existing item and adding the new one under its exact catalogue name, priced as on the invoice line). Then issue as normal and tick it as taken in the 8b outcome, with its invoice number in the note. If the product is not in the catalogue (422), do not hold the plan for it: issue the plan as written, put "Bought but not in the plan app: <product>, <PINV_...>, <total>" in the outcome note, count its total in the outcome value, and raise an ALFRED flag (G2) of type "info" for David saying the product needs adding to the plan app.
R2. In Part F, for an issued plan (it can no longer be edited): any retail line dated on or after the consultation that is not on the plan still counts. Add its total to the outcome value (set "partial" if the outcome is blank), append "Also bought, not on the plan: <product>, <PINV_...>, <date>" to the outcome note, and link the Skincare tab row to this plan. Never untick anything or lower the value.
R3. Matching is by product, not by exact wording: "Rebalance" on an invoice matches "Obagi Rebalance" in a plan; a system bought as one item matches that system on the plan. When unsure whether a retail line is the same product as a plan item, treat it as not on the plan (R1 or R2) and say so in the note.
R4. Every run, list in the G3 items-plans snapshot, for each plan, a field "retail": [{ invoice, date, total, products, onPlan: true or false }] so ALFRED can show what each patient has bought against their plan.
R5. PAYMENT NOTES (David, 18 Dec 2026). When taking payment, David or Abi may type a note in the payment description in ANS (or leave an ALFRED note on the plan) such as "Full amount paid, all products taken" or "all paid, all but X taken" (X needs ordering). For every retail invoice found in 8b, Part F or R1 and R2, read its payment notes: in the client page's ":client_retail_product_sales" data, each invoice has payments[], and the note typed when taking payment is payments[].description (the invoice-level notes array is normally empty). Act on a note like these:
- "all taken": every product on the invoice was handed over. In the Skincare tab row for that invoice (create it as 8b if missing), set paid true and collectedAt to the invoice date, with note "Taken home on <date> (payment note)". Do not put it on the order list.
- "all but X taken" (or "X to order", "X owed"): the products named as X are still owed. Keep or create a Skincare tab row for the invoice listing only X, paid true, no orderedAt, note "To order: <X>, from the payment note on <PINV_...>"; that puts it on the order list. Everything else on the invoice counts as taken home.
- In both cases tick the matching plan items as taken (as 8b), whether taken home or still to order: the patient has paid for them.
- If the note is unclear (a product name you cannot match to the invoice, or "part paid"), change nothing for that invoice and raise an ALFRED flag (G2) of type "check" for both of them, quoting the note.
- No note: keep the 8b behaviour (one Skincare row per invoice, left for a person to mark ordered or taken).

R6. RECHECK OLD NOTES (owner, 18 Dec 2026). Every run, for every plan from the last 60 days whose outcome note, or whose linked Skincare row note, says unpaid, awaiting payment, payment link sent, or in the Healthxchange basket not yet checked out: look that invoice up in ANS. If ANS shows it paid, rewrite only that part of the note to "PAID (ANS shows paid, checked <date>)" and keep the rest of the note as it was; post the outcome with the same outcome, value and the items already ticked taken, unchanged. Do the same to the Skincare row note, and if the row has an arrivedAt date, say "Arrived <date>, waiting to collect" instead of "in basket". Never mark anything collected from a payment alone: collection needs a payment note, a staff note or an ALFRED note saying so. If a row's collection date or visit has passed with nothing recorded, raise an ALFRED flag (G2) of type "check" for Both: "Did <first name and initial> take her skincare home on <date>?". A Skincare row with no plan stays unlinked when its note says Repeat order, or when its products are a reorder of things she already uses; link it to a plan only when its products are on that plan.
