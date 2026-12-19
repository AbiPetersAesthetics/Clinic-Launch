# Runbook: Patients: go-ahead responder

Reference sections moved verbatim out of the scheduled task's prompt on 19 Dec 2026 (David: token use). The task reads a section only when its run has work of that kind. Edit a section here and the task picks it up on its next run; keep the section titles, because the prompt points at them by name.

## STEP 5b. LENGTH IN MINUTES

 b. Length in minutes (ANS's own): anti-wrinkle one, two, three areas 20, 25, 30; lip flip 15; masseter 25; neck bands 35; excess sweating 45; lip filler 35; other filler 50; Profhilo full face 35, face and neck 60; SkinVive 45; Skinboosters 35; Sculptra 50; polynucleotides 50; microneedling 35, with exosomes 45; peels 35. Anti-wrinkle plus polynucleotides together: 30 (David's instruction). Any other combination of two or more treatments: "ACTION: <Name> said yes to <items>. Please offer her a time yourself (combined visit): <phone>, <email>." and stop.

## STEP 5e. OFFER EMAIL

    Hi <First name>,
    Thank you for your go-ahead, we're really pleased.
    We can offer these times at Jewry Street:
    <Weekday> <date> <Month>, <time am/pm>   (one per line)
    Reply with the one you'd like and we'll book you in. We'll hold them for you for 48 hours.
    [only if ANS lacks either] We'll also need your date of birth and address for your record.
    Warm regards,
    Abi Peters Skin Clinic

## STEP 7c. BOOK IN ANS

 c. Book: first ans_read("/appointments/create") to read the new appointment form's exact field names and the treatment ids (list_treatments also gives ids; where an item exists twice, use the one marked "(Winchester)"). Then ans_write POST /appointments with: start_date DD/MM/YYYY, start_time HH:MM, length = the minutes from Step 5b, client_id (by ANS client id, never by name), clinic_id 22893 (Winchester), practitioner_id 15471, appointment_type 1 (Treatment), the treatment type and treatment[] fields as the form names them (a second treatment as the form's second treatment field), parent_id left unlinked, notes "Booked by Claude from plan go-ahead, <today's date>. Patient picked this time in writing.", send_email 1 (ANS sends the confirmation), send_sms 0. If ANS returns any error or warning (including a patient-limit or subscription message), stop: "PROBLEM: could not book <Name> for <time>: <message>. Please book her by hand."

## STEP 7e. FOLLOW-ON SESSIONS NOTE

 e. Follow-on sessions: if the go-ahead included a course or more sessions than you booked, add ONE note on the patient's ANS record: ans_read("/clients/{id}/notes/create") for the form, then ans_write POST it with "Flag this note as important" set: "ALERT: <course or sessions> agreed on plan <plan date>. Session 1 booked <date>. Book the remaining <n> sessions at this visit." Re-read the client record to confirm it is there once.

## STEP 7f. BOOKING CONFIRMATION REPLY

 f. Reply to the patient in the same thread: "Hi <First name>, you're booked in for <Weekday> <date> <Month> at <time> at our Jewry Street clinic. You'll have a confirmation email from our booking system too. We look forward to seeing you. Warm regards, Abi Peters Skin Clinic".
