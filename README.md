# TravDeals CRM

One CRM for every travel website you run: leads, follow-ups, vendor packages, itineraries (PDF, web page and WhatsApp), bookings, payments, invoices, email, feedback, campaigns and admin controls.

## Put it on Netlify

1. In Netlify choose **Add new project**, then **Import an existing project**, and pick this repository. The build settings come from `netlify.toml`.
2. Before the first visit, open **Project configuration, Environment variables** and add `SETUP_CODE` with any secret word. Without it, whoever opens the site first can create the admin account.
3. Connect a database:
   - **Netlify Database**: the package is already installed, so a database is created on deploy. It needs one of Netlify's credit-based plans.
   - **Any other Postgres** (Neon, Supabase and so on): add its connection string as `DATABASE_URL`.
4. Deploy, open the site, enter your setup code and create the admin account. Tables are created on the first request.

Links sent to customers always use the site's main address, even if you open the CRM from one of Netlify's per-deploy addresses. If you add your own domain in Netlify and make it the primary domain, new links use that.

| Variable | Needed | What it does |
| --- | --- | --- |
| `SETUP_CODE` | Strongly advised | Asked once, when the first admin account is created |
| `DATABASE_URL` | Only for your own Postgres | Used instead of Netlify Database |
| `ANTHROPIC_API_KEY` | No | Turns on the AI itinerary writer and lead reader. Netlify's AI Gateway may set it for you |
| `AI_MODEL` | No | Overrides the AI model |
| `SMTP_URL` | No | Sends email from the CRM, for example `smtps://name%40domain.in:PASSWORD@smtp.zoho.in:465` |
| `MAIL_FROM` | Only if the SMTP user name is not an email address | The address emails are sent from |
| `SMTP_URL_DUBAIHOLIDAYS`, `MAIL_FROM_DUBAIHOLIDAYS` | No | A different mailbox for one website. The ending is the website's address without `www` and `.in` or `.com`, in capitals, with `_` for a hyphen or dot |

Put `%40` for `@` in the user name, and encode special characters in the password the same way. Without `SMTP_URL`, staff copy the finished email into Gmail or Outlook.

## First hour

1. **Admin, Websites**: set each site's colours, logo, phone and terms. **Add websites** takes a pasted list, so the other 20 can go in at once.
2. **Admin, Payments**: add bank accounts, UPI IDs, payment links and other options. Every website shows all of them unless you tick specific ones in its **Contact and payment** tab. Changes are written to the audit log.
3. **Admin, Users**: add your team. Each person gets a temporary password that must be changed at first sign-in. **Roles** decides what each person can see and do, and the server enforces it.
4. **Admin, Settings**: check GST and TCS, reply-time goal and quote validity. The tax rates are starting values, so confirm them with your CA. You can load sample data here and remove it again with one click.

## Bring in leads from your websites

Each website has its own key in **Admin, Websites, Lead capture**, with ready-to-copy code.

- **Form on a page**: `<script src="https://YOUR-CRM/embed.js" data-key="KEY" async></script>`
- **Floating button**: add `data-mode="popup"`.
- **Form you already have**: add `data-form="#my-form"`. The CRM gets a copy and your form carries on as before.
- **Page that sells one service**: add `data-service="flights"` (or `hotels`, `cabs`, `activities`, `visa`) to pre-select it.
- **Google Ads lead forms**: paste the webhook address and key into the lead form's webhook settings.
- **Meta lead ads, IndiaMART, WordPress and others**: send a POST to the same address from Zapier, Make or Pabbly. JSON and normal form posts both work.

Campaign tags (`utm_source`, `utm_campaign`, `gclid`, `fbclid`) are remembered while the visitor browses. Campaigns match a lead when the `utm_campaign` values are the same.

- **Consent box**: add `data-consent="You may call or WhatsApp me about this trip"`. The answer and the wording are saved with the enquiry. Without it, the lead says consent was not recorded.
- **Failed enquiries**: the CRM's own form tells the guest and keeps what they typed. For a form you already have, listen for `travdeals:error` on `window`; its `detail` has `message`, `fields` and `status`.
- **Sites with a Content-Security-Policy**: allow the CRM's address in `script-src` and `connect-src`, and inline styles for the CRM's own form. No list of allowed websites is needed in the CRM.

### Send enquiries from your own code

`POST https://YOUR-CRM/api/capture/KEY` with JSON, or as a normal form post. The key alone decides which website a lead belongs to. Anyone can see the key in the page, and all it can do is add enquiries.

Send a `phone` or an `email`. Everything else is optional.

| Field | Also accepted | Notes |
| --- | --- | --- |
| `phone` | `mobile`, `contact`, `whatsapp` | 10-digit Indian number, or `+` and the country code |
| `email` | `your-email` | |
| `name` | `full_name`, `first_name` and `last_name` | |
| `destination` | `place`, `package`, `tour` | |
| `package` | `package_name`, `tour` | Kept in the message when `destination` is sent too |
| `travel_date` | `check_in`, `start_date`, `arrival_date` | `2027-04-10`, or day first: `10/04/2027` |
| `nights` | `duration` | `5`, `5N/6D`, `6 days` |
| `adults`, `children` | `pax`, `travellers`, `kids` | Whole numbers |
| `budget`, `currency` | | `85000`, `1.5 lakh`, `50k`, for the whole trip |
| `service` | | `package`, `flights`, `hotels`, `cabs`, `activities` or `visa` |
| `city`, `message` | `departure_city`, `comments`, `notes` | |
| `itinerary` and any other field | | Lists and groups are fine. Kept as readable lines in the message |
| `page_url`, `utm_source`, `utm_medium`, `utm_campaign`, `gclid`, `fbclid` | | Where the guest came from |
| `contact_consent`, `consent_text` | `consent_to_contact` | `yes` or `no`, and the words the guest saw. Leave out if you did not ask |
| `submission_id` | `Idempotency-Key` header, from a server only | Up to 200 characters. Make one per enquiry and send the same one again on a retry |

A trip detail that is not clear, such as "mid April" or "10+", is kept in the message as written and listed in `warnings`. Fields that look like passwords, cards, passports or ID numbers are dropped, and so are files. Leave `website_url` and `_gotcha` empty: they catch bots.

| Answer | Meaning |
| --- | --- |
| `200 {"ok":true,"repeat":false}` | Saved as a new lead |
| `200 {"ok":true,"repeat":true}` | Added to the guest's open lead on this website from the last 90 days, with everything they sent |
| `... "duplicate":true` | Already saved, so nothing was added |
| `... "warnings":[{"field","message"}]` | Saved, with these details kept as text |
| `200 {"ok":true}` without `repeat` | Not saved: a bot trap field was filled |
| `303` | Form post with a `redirect` to the same website |
| `400 {"error","fields"}` | Not saved. `fields` names what to fix, when it is one field |
| `404`, `413`, `429` | Unknown key or website switched off, over 100,000 characters, over 120 enquiries in 10 minutes from one address |
| `500` or `503` | Not saved. Try again with the same `submission_id` |

A retry counts as the same enquiry when the id and the details both match. Without an id, the same details count once for 10 minutes.

### Who gets each lead

The people ticked in **Admin, Websites, Lead capture** take turns. If nobody is ticked, or nobody ticked is active with access to that website, the lead stays unassigned. Only people who may already see everyone's leads on that website see it, with a count in the menu and under **Leads**. Follow-ups start once it has an owner.

## Lead statuses

The CRM works these out from what has happened, so nobody has to keep them up to date. The dashboard and the Leads filters use them.

| Status | When |
| --- | --- |
| New | Nobody has contacted them yet |
| Hot | Marked hot, negotiating, or opened a quote in the last 3 days |
| Warm | In touch and still comparing |
| Cold | Marked cold, or no activity for 14 days |
| About to pay | Accepted a quote or booked, but has not paid anything |
| Part paid | Paid some of the booking |
| Paid | Paid in full |
| Lost | Marked lost, or the booking was cancelled |

## Move leads in and out

- **Leads, Import** reads Excel, CSV or pasted rows. It recognises the usual column names of Meta, Google Ads, Zoho, HubSpot, LeadSquared and IndiaMART files, lets you correct the matches, and finds people who are already saved. An import can be taken back.
- **Leads, Export** writes files for Excel, Zoho CRM, HubSpot, Salesforce, LeadSquared, WhatsApp broadcast tools, phone contacts, Meta custom audiences and Google Ads customer match.
- Imported leads do not start follow-up plans, so old lists do not flood the team.

## Follow-ups

- **Follow-ups** lists who to call or message today, with the message already written in English or Hinglish.
- Plans add the next follow-up when an enquiry arrives, a quote is sent or a trip is booked. Change the plans and messages in **Admin, Follow-ups**.
- Nothing goes to a guest until someone taps send.

## Vendors

- **Vendors, Import** reads pasted WhatsApp messages, emails, PDFs, Word and Excel files, several packages and vendors at a time, with departure dates, seats and net rates. You check everything before it is saved. Photos and scanned PDFs need the AI key.
- Set your markup and exchange rates on the Vendors page, or the rates alone in Admin, Settings.
- While you plan a trip, the CRM shows matching vendor packages, group departures and your own earlier itineraries, and can start a quote from any of them.
- Net rates are visible only to people whose role allows it. They never appear on a PDF, guest page or message.

## Itineraries

- One type for each request: complete package, flights, hotels, cabs, activities or visa. Each has its own fields, prices and PDF.
- **Combine** joins several quotes into one itinerary by drag and drop. Tickets, vouchers and other PDFs can be dropped in too, and their pages are added at the end.
- Private trips are priced for one guest. Group tours have departure dates, seats, a tour manager and rates per sharing type. A group tour without a guest name prints as a brochure.
- Five PDF designs: Essential and Postcard (basic), Signature, Maharaja and Wilderness (premium). All use the website's own name, colours and logo.
- WhatsApp text in five lengths, in English or Hinglish.
- A private web page for the guest, who can accept or ask for changes. You see when it is opened.

### Photographs

- 695 photographs cover the 59 ready plans. Nine sights have no freely licensed photo and print without one: `tests/photos.test.ts` lists them, so upload your own for those you sell often.
- `shared/photos.json` lists the built-in photographs and the words that match each one to an activity. Files are in `public/photos`, with small versions in `public/photos/s`.
- In the editor, **Days** shows the picture for each activity. Tap one to swap it, upload your own, or search Wikimedia Commons, which covers places outside the built-in list. **Find photos** fills the gaps for a whole trip.
- Only licences that allow commercial use are offered. The photographer's credit is printed on the PDF and the guest page. The licences require it, so please leave it in.

## Bookings, invoices and feedback

- A booking holds payments, the traveller list with document checks, and what you owe each vendor by date.
- Invoices follow the GST number, address and SAC codes in **Admin, Settings** or on the website. Each website has its own number series, and an issued invoice can be cancelled but not edited. The tax rates and SAC codes are starting values, so have your CA check them first.
- Feedback forms open from a link for one guest, or from a public link and QR code for each website. A rating of 3 stars or less creates a call for the trip's owner.

## Guests who pay in another currency

- Save your rates first in Admin, Settings. Each currency has two: what you pay vendors at, and what a guest's payment brings in. **Get today's rates** fills them from the bank rate, less or plus the charges you allow for.
- A lead with a foreign phone number gets that country's currency. Change it with **Pays in**. New quotes for that lead start in the same currency.
- On any quote, open Hotels and price and choose **Change** beside Currency. Prices already entered are converted.
- PDFs, guest pages, WhatsApp messages, emails, receipts and invoices use the guest's currency. Your costs, margins, vendor bills, dashboard and CA export stay in rupees.
- When you record a foreign payment, enter the rupees your bank credited as well.
- Guests abroad never see UPI. They see bank accounts with a SWIFT code or IBAN, and payment links. Add them in Admin, Payments.
- An invoice in foreign currency also prints its rupee values and exchange rate. Ask your CA which day's rate to use, and how GST and TCS apply to a guest who lives abroad.

## Run it on your computer

```
npm install
npm run dev      # http://localhost:5173, with a built-in database in .data/
npm test
npm run build
```
