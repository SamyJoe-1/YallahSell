-- 022_contacts_email_answered.sql — email can be marked answered too.
--
-- 016's `ck_contacts_result` treated email as write-only: 'sent' was the only
-- legal result, on the reasoning that a phone call is answered-or-not and an
-- email is its mirror image — you cannot "send" a phone call, so by symmetry
-- you were assumed never able to confirm an email was read.
--
-- That symmetry does not hold in practice. A customer replies to the email, or
-- confirms the order in the reply — that is exactly what "answered" means for
-- a call, and an agent needs to record it the same way. The owner asked for
-- this explicitly: WhatsApp and email should both offer Answered / Sent, the
-- same two-tile choice, and phone keeps its own Answered / Not-answered pair.
--
-- So the shape becomes: PHONE is the only channel that can ever be "missed"
-- (no_answer) — there is no such thing as a missed email or a missed WhatsApp
-- message, only one that was sent and, later, maybe answered. Every other
-- channel may be 'sent' or 'answered'.
ALTER TABLE `order_contacts`
  DROP CONSTRAINT `ck_contacts_result`,
  ADD CONSTRAINT `ck_contacts_result` CHECK (
    (`channel` = 'phone' AND `result` IN ('answered','no_answer'))
    OR (`channel` <> 'phone' AND `result` IN ('answered','sent'))
  );
