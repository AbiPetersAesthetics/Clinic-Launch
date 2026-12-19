# Runbook: Diary replies: offer slots, book and move patients

Reference sections moved verbatim out of the scheduled task's prompt on 19 Dec 2026 (David: token use). The task reads a section only when its run has work of that kind. Edit a section here and the task picks it up on its next run; keep the section titles, because the prompt points at them by name.

## DIARY RULES

- Clinics: Winchester (clinic_id 22893, practitioner 15471), 9A Jewry Street. Bedhampton (clinic_id 21718, practitioner 17003), 4 Masons Avenue. From January 2027: Winchester Tuesday to Friday, Bedhampton Saturday mornings only. Closed Sunday and Monday. Use the clinic the person asked for or their existing booking's clinic; new and unknown: Winchester.
- Free time: list_appointments for the day (blocks, breaks and every booking are busy), inside opening hours: Winchester 09:45 to 17:15 with 12:30 to 13:00 kept free; Bedhampton Saturday 09:15 to 13:00. Never overlap anything. get_availability can confirm a day's start times.
- Lengths: consultation or skin analysis 45 minutes (never under 30), or the length of the appointment being replaced; a treatment the length of its existing booking.
- Offer the 3 soonest suitable times, over at least 2 days, at least 24 hours away, matching any days or times they gave.
- Booking: re-check with list_appointments immediately before writing, and check the person has no booking already at that time. ans_write POST /appointments (start_date DD/MM/YYYY, start_time HH:MM, length, client_id, clinic_id, practitioner_id, appointment_type 0 consultation / 1 treatment, notes "Booked by diary desk <date> from <channel>.", send_email 1, send_sms 0). Read it back with list_appointments, only then tell them. Moving: cancel the old (ans_write POST /appointments/<id>/outcome, outcome 1, send_email 0, send_sms 0), create the new, check both.
