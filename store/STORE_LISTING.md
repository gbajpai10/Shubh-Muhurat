# Shubh Muhurat: Google Play listing kit

Everything to paste into Play Console. Graphics are in this folder.

## App details

| Field | Value |
|---|---|
| App name (max 30) | **Shubh Muhurat Wedding Planner** |
| Package name | `com.shubhmuhurat.app` (can't be changed after the first upload) |
| Default language | English (India), en-IN |
| App or game | App |
| Free or paid | Free |
| Category | Lifestyle |
| Tags | Wedding planning, Event planner, Organizer |
| Contact email | bajpaigovind1998@gmail.com (shown publicly on the listing, so you may prefer a separate address) |
| Website | https://gbajpai10.github.io/Shubh-Muhurat/ |
| Privacy policy | https://gbajpai10.github.io/Shubh-Muhurat/privacy.html |
| Account deletion URL | https://gbajpai10.github.io/Shubh-Muhurat/privacy.html#delete |

## Short description (max 80)

Plan your Indian wedding with family: rivaaz, guests, WhatsApp invites, RSVPs.

## Full description (max 4000)

Shubh Muhurat is a wedding planner made for Indian weddings, with every function, every rasam and both families in one place.

PLAN EVERY FUNCTION
• Roka, Tilak, Haldi, Mehendi, Sangeet, Baraat & Phere, Vidaai and Reception are ready to go, or add your own
• Date, time, venue, map link and dress code for each function
• A day plan for each function: the rivaaz steps in order, with timings

RIVAAZ FOR BOTH SIDES
• Write down each step, whose custom it is (ladkewale, ladkiwale or both) and who does it: mama, bua, jija, bhabhi
• See both families' customs side by side, and mark what still needs discussing
• A "things needed" checklist for every step, showing who is bringing what
• Lena-dena for each function: milni, shagun and clothes, so both sides agree in advance

GUESTS, INVITES AND RSVP
• Import guests from your contacts, or paste a list
• Organise them by side, family group and food choice (veg, Jain, non-veg)
• Send personal WhatsApp invitations one family at a time, each with its own RSVP link
• Guests reply Yes, Maybe or No for each function, without installing anything
• Live headcounts and food counts for your caterer
• Reminders for each function, with venue, timing and map
• Rooms and pickups for outstation guests
• A QR entry pass for each guest and quick check-in at the venue

MONEY
• Total budget, money booked, paid and still to pay
• Vendors and expenses with every payment: advance, instalments, cash/UPI/bank, receipt photos
• See what ladkewale and ladkiwale have each paid
• Upcoming payments show up on your home screen

GIFTS AND SHAGUN
• Record every gift at the venue: take a photo, pick the guest, note the cash or item
• Cash totals by side and by function, plus a thank-you tracker
• A lena-dena register, so you know what to return at their family's functions

PLAN TOGETHER
• Invite your family with a code. Everyone sees the same plan, updated live
• Your wedding is private to your family

Free to use. Built with love for shaadi planners everywhere.

## Graphics (this folder)

| Asset | File | Play requirement |
|---|---|---|
| App icon | `play-icon-512.png` | 512×512 PNG |
| Feature graphic | `feature-graphic.png` | 1024×500 |
| Phone screenshots | `screenshot-1.png` … `screenshot-8.png` | 1080×1920, 2–8 images |

The screenshots show a made-up demo wedding (Aarav & Meera), not real people.

## Content rating questionnaire

Category: **Utility, productivity, communication or other**. Answer **No** to violence, sexual content, profanity, drugs, gambling and similar. User interaction: users can share content with the family members they invite (answer Yes to "users can interact or exchange content"). Expected rating: **Everyone / 3+**.

## Target audience

18 and over. The app isn't designed for children.

## Data safety form

**Does the app collect or share user data?** Yes, it collects data. It shares none (Google Firebase is a service provider, and that doesn't count as sharing).

| Data type | Collected | Purpose | Optional? |
|---|---|---|---|
| Personal info → Name | Yes | App functionality, Account management | Required |
| Personal info → Email address | Yes | Account management | Required |
| Personal info → Phone number | Yes (guests' numbers entered by the couple) | App functionality | Optional |
| Personal info → Other info (guest names, relations, food choice, stay details) | Yes | App functionality | Optional |
| Financial info → Other financial info (vendor payments, gift amounts the user records) | Yes | App functionality | Optional |
| Photos | Yes (gift and receipt photos the user takes) | App functionality | Optional |
| Contacts | Yes, only the contacts the user picks to import | App functionality | Optional |
| App activity → Other user-generated content (rivaaz notes, tasks) | Yes | App functionality | Optional |
| Device or other IDs → User IDs | Yes (account ID) | Account management | Required |

- Data is encrypted in transit: **Yes** (HTTPS).
- Users can request that data be deleted: **Yes**, in the app (Settings → Delete this wedding / Delete my account) and at the deletion URL above.
- Is the data processed ephemerally? **No.**

## Release checklist

1. Play Console account created and identity verified ($25).
2. Android package built with PWABuilder (Trusted Web Activity), package `com.shubhmuhurat.app`.
3. `assetlinks.json` published at `https://gbajpai10.github.io/.well-known/assetlinks.json`. This needs a repo named `gbajpai10.github.io`, so the app opens without a browser bar.
4. Closed testing track with at least 12 testers opted in for 14 days in a row.
5. Store listing, content rating, target audience and data safety filled in from this file.
6. Apply for production access, then roll out.
