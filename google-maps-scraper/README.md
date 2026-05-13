# Google Maps Lead Scraper — Email, Phone & Website Status

The only Google Maps scraper that tells you **whether a business has a website or not** — making it the perfect prospecting tool for web design agencies, digital marketing firms, and IT consultancies.

## What Makes This Different

Every other Google Maps scraper just gives you NAP data (Name, Address, Phone). This one adds:

- ✅ **hasWebsite** — true/false flag on every record
- ✅ **websiteOpportunity** — flags businesses with no online presence
- ✅ **email** — extracted directly from the business website
- ✅ **isLikelyNew** — detects newly established businesses (low/no reviews)
- ✅ **notes** — plain English label on every opportunity

## Output Per Business

```json
{
  "businessName": "Joe's Plumbing Services",
  "category": "Plumber",
  "address": "45 High Street, Manchester, M1 1AB",
  "phone": "+44 161 234 5678",
  "website": null,
  "hasWebsite": false,
  "websiteOpportunity": true,
  "email": null,
  "rating": 4.1,
  "reviewCount": 3,
  "isLikelyNew": true,
  "googleMapsUrl": "https://www.google.com/maps/place/...",
  "searchQuery": "plumbers Manchester UK",
  "scrapedAt": "2026-05-13T10:30:00Z",
  "notes": "No website — potential web design / digital marketing client"
}
```

## Input Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `searchQueries` | string[] | — | e.g. `["restaurants Manchester", "dentists London"]` |
| `maxResultsPerQuery` | integer | 100 | Max businesses per search (up to 500) |
| `extractEmail` | boolean | true | Visit each website and extract email |
| `noWebsiteOnly` | boolean | false | Return ONLY businesses with no website |
| `minRating` | number | 0 | Filter by minimum Google rating |
| `includeOpeningHours` | boolean | false | Extract opening hours |

## Use Cases

**Web Design Agency**
Run `noWebsiteOnly: true` for any city + industry. Every result is a business without a website — your perfect cold outreach list.

**Digital Marketing Agency**
Find businesses with low review counts in competitive niches. Offer review management and local SEO services.

**IT Consultancy**
Target newly established businesses (`isLikelyNew: true`) who need to set up their entire tech stack.

**General Lead Generation**
Get verified phone + email for any business type in any location.

## Example Queries

```json
{
  "searchQueries": [
    "restaurants Birmingham UK",
    "hair salons Leeds UK",
    "electricians Bristol UK",
    "solicitors Liverpool UK"
  ],
  "maxResultsPerQuery": 200,
  "extractEmail": true,
  "noWebsiteOnly": true
}
```

## How to Deploy on Apify

```bash
npm install -g apify-cli
apify login
apify push
```

Then go to your Apify Console → Actors → Run.

## Pricing Suggestion (if publishing to Apify Store)

- Pay per result: **$1.00 per 100 businesses**
- Monthly rental: **$49/month** for unlimited runs
- Free tier: 50 results to try it

## Local Development

```bash
npm install
npx apify run
```
