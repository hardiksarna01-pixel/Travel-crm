# Signed connection from a website's server

For a website that saves the enquiry in its own database first and then sends a copy to the CRM. Each enquiry carries a submission key. If the reply is lost and the website sends it again, the CRM returns the first result and does nothing else.

The enquiry form, popup, copy mode, Google Ads and Zapier webhooks do not use this and keep working as before.

## Turn it on

It is off until `CAPTURE_RECEIPTS` is `on`. Nothing is added to the database before that.

1. Take a database backup.
2. Make one token per website, for example with `openssl rand -base64 48`. Use at least 32 characters, and never the form key, which is public.
3. In Netlify add `CAPTURE_TOKEN_` followed by the website's short name in capitals, for example `CAPTURE_TOKEN_DUBAIHOLIDAYS`. **Admin, Websites, Lead capture** shows the exact name.
4. Add `CAPTURE_RECEIPTS` = `on` and redeploy. The first request adds the `capture_receipts` table (`server/receipts.ts`).
5. In **Admin, Websites, Lead capture, Server connection**, press **Check** for each website. It must say Ready.
6. Only then switch on sending in the website's project, using the same token there.

## Turn it off

1. Pause sending in the website's project. Keep its waiting jobs.
2. Remove `CAPTURE_RECEIPTS` or set it to `off`, then redeploy. Signed requests get 403. The open form keeps working.
3. Keep the `capture_receipts` table. It is what makes a later resend safe. Never send the waiting jobs through the open form, because it cannot recognise a resend.

To go back to the older code, the table can stay where it is. To remove it for good, once no job is waiting:

```sql
DROP TRIGGER IF EXISTS wipe_capture_receipts ON leads;
DROP FUNCTION IF EXISTS wipe_capture_receipts();
DROP TABLE IF EXISTS capture_receipts;
```

## Request

`POST /api/capture/{form key}` with `content-type: application/json` and `authorization: Bearer {token}`. The body is at most 48 KB. Leave out anything unknown. Fields not listed here are refused.

| Field | Rule |
| --- | --- |
| `integration_version` | `1` |
| `submission_key` | A UUID. One per enquiry, the same on every resend |
| `occurred_at` | When the website saved it, for example `2026-12-24T10:00:00Z`. Within the last 90 days |
| `form_kind` | One of the names under **Form names** |
| `form_source` | The website's own name for the form, for example `habibi_popup`. Letters, digits, `_` and `-`, up to 80 |
| `phone`, `email` | At least one. The phone needs 8 to 15 digits unless there is an email. Up to 30 and 160 characters |
| `name`, `city`, `destination`, `message` | Up to 120, 80, 120 and 3800 characters |
| `service` | `package`, `flights`, `hotels`, `cabs`, `activities` or `visa` |
| `travel_date` | A real date as `YYYY-MM-DD`. Put "mid January" in `qualification` |
| `nights`, `adults`, `children` | Whole numbers. 0 to 90, 1 to 500, 0 to 200 |
| `budget`, `currency` | A known total as a number, with its currency code. Put a range in `qualification` |
| `utm_source`, `utm_medium`, `utm_campaign` | Up to 120, 120 and 160 |
| `gclid`, `fbclid` | Up to 160 |
| `page_url` | Up to 500. Everything after `?` or `#` is dropped |
| `first_touch`, `last_touch` | Any of the tags above, and `landing_url` |
| `qualification` | Up to 40 answers. Names in `snake_case`; values are text, a number, true or false, or a list of texts or numbers, for example `"children_ages": [5, 9]`. Names that suggest ID documents, cards or passwords are refused |

If a guest gave a phone number and an email that is too long or not valid, leave the email out and send the phone. If there is no phone either, hold it for review.

### Form names

| Website | `form_kind` |
| --- | --- |
| Both | `contact` |
| Dubai Holidays | `get_quote`, `homepage_quote`, `habibi_popup`, `inline_form`, `floating_quote`, `exit_popup`, `itinerary_builder_save`, `itinerary_builder_pdf`, `itinerary_builder_quote`, `package_itinerary_email` |
| Corbet Safari | `safari_booking`, `package_booking`, `safari_plan` |

Any other name is refused, so a newsletter or guide form cannot become a lead by mistake. To add a form, add its name to `FORM_KINDS` in `server/capture.ts`.

## Reply

| Status | Meaning | What the website should do |
| --- | --- | --- |
| 200 | `{"ok":true,"submission_key":"…","repeat":false,"replayed":false}` | Mark as delivered when `submission_key` matches |
| 429, 500, 503 | Busy or not saved | Send the same body again later. 429 has `Retry-After` |
| 400, 413, 415, 422 | A field is wrong; the message names the field | Hold for review |
| 401, 403, 404 | Token, switch or form key | Hold and fix the set-up |
| 409 | The key was used for a different enquiry | Hold for review |

`repeat` means the guest already had an open lead. `replayed` means this submission had been saved before.

## How it matches a guest

Only open leads of the same website from the last 90 days are considered.

1. The same phone number: added to that lead.
2. Email only, and exactly one lead has it: added to that lead.
3. A phone number, and one lead with that email but no phone: added only if the name is the same too. The phone number is then saved on the lead.
4. Anything less certain becomes a new lead, and its first activity says "Check for a duplicate".

A new lead is dated by `occurred_at`, so one sent at 11:55 pm counts for that day's campaign even if it arrives after midnight. Campaigns shows people who asked again, and leads that arrived late, beside the lead count and never inside it. Reply times are also measured from `occurred_at`, so a late lead shows the guest's real wait.

Deleting a lead wipes its answers and tags from the receipt. The key, times, form and campaign name stay, so a late resend cannot bring the guest back.
