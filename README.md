# TravDeals CRM

One CRM for every travel website you run: leads, follow-ups, itineraries (PDF, web page and WhatsApp), bookings, payments, campaigns and admin controls.

## Put it on Netlify

1. In Netlify choose **Add new project**, then **Import an existing project**, and pick this repository. The build settings come from `netlify.toml`.
2. Before the first visit, open **Project configuration, Environment variables** and add `SETUP_CODE` with any secret word. Without it, whoever opens the site first can create the admin account.
3. Connect a database:
   - **Netlify Database**: the package is already installed, so a database is created on deploy. It needs one of Netlify's credit-based plans.
   - **Any other Postgres** (Neon, Supabase and so on): add its connection string as `DATABASE_URL`.
4. Deploy, open the site, enter your setup code and create the admin account. Tables are created on the first request.

| Variable | Needed | What it does |
| --- | --- | --- |
| `SETUP_CODE` | Strongly advised | Asked once, when the first admin account is created |
| `DATABASE_URL` | Only for your own Postgres | Used instead of Netlify Database |
| `ANTHROPIC_API_KEY` | No | Turns on the AI itinerary writer and lead reader. Netlify's AI Gateway may set it for you |
| `AI_MODEL` | No | Overrides the AI model |

## First hour

1. **Admin, Websites**: set each site's colours, logo, phone and terms. **Add websites** takes a pasted list, so the other 20 can go in at once.
2. **Admin, Payments**: add bank accounts, UPI IDs, payment links and other options. Every website shows all of them unless you tick specific ones in its **Contact and payment** tab. Changes are written to the audit log.
3. **Admin, Users**: add your team. Each person gets a temporary password that must be changed at first sign-in. **Roles** decides what each person can see and do, and the server enforces it.
4. **Admin, Settings**: check GST and TCS, reply-time goal and quote validity. The tax rates are starting values, so confirm them with your CA. You can load sample data here and remove it again with one click.

## Bring in leads from your websites

Each website has its own key in **Admin, Websites, Leads**, with ready-to-copy code.

- **Form on a page**: `<script src="https://YOUR-CRM/embed.js" data-key="KEY" async></script>`
- **Floating button**: add `data-mode="popup"`.
- **Form you already have**: add `data-form="#my-form"`. The CRM gets a copy and your form carries on as before.
- **Google Ads lead forms**: paste the webhook address and key into the lead form's webhook settings.
- **Meta lead ads, IndiaMART, WordPress and others**: send a POST to the same address from Zapier, Make or Pabbly. JSON and normal form posts both work.

Campaign tags (`utm_source`, `utm_campaign`, `gclid`, `fbclid`) are remembered while the visitor browses. Campaigns match a lead when the `utm_campaign` values are the same.

## Itineraries

- Five PDF designs: Essential and Postcard (basic), Signature, Maharaja and Wilderness (premium). All use the website's own name, colours and logo.
- WhatsApp text in five lengths, in English or Hinglish.
- A private web page for the guest, who can accept or ask for changes. You see when it is opened.

### Photographs

- `shared/photos.json` lists the built-in photographs and the words that match each one to an activity. Files are in `public/photos`, with small versions in `public/photos/s`.
- In the editor, **Days** shows the picture for each activity. Tap one to swap it, upload your own, or search Wikimedia Commons, which covers places outside the built-in list. **Find photos** fills the gaps for a whole trip.
- Only licences that allow commercial use are offered. The photographer's credit is printed on the PDF and the guest page. The licences require it, so please leave it in.

## Run it on your computer

```
npm install
npm run dev      # http://localhost:5173, with a built-in database in .data/
npm test
npm run build
```
