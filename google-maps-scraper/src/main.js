import { Actor } from "apify";
import { PlaywrightCrawler, Dataset } from "crawlee";
import { chromium } from "playwright";

await Actor.init();

const input = await Actor.getInput() ?? {};
const {
  searchQueries = ["restaurants Manchester UK"],
  maxResultsPerQuery = 100,
  extractEmail = true,
  noWebsiteOnly = false,
  minRating = 0,
  includeOpeningHours = false,
  language = "en",
} = input;

// ─── Email extractor from website ─────────────────────────────────────────────
async function extractEmailFromWebsite(websiteUrl, browser) {
  let page;
  try {
    page = await browser.newPage();
    await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
    await page.goto(websiteUrl, { waitUntil: "domcontentloaded", timeout: 15000 });

    const content = await page.content();
    const emails = content.match(/[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}/g) || [];

    const filtered = [...new Set(emails)].filter(
      (e) =>
        !e.includes("example") &&
        !e.includes("domain") &&
        !e.includes("sentry") &&
        !e.includes("wixpress") &&
        !e.includes("squarespace") &&
        e.length < 80
    );

    if (filtered.length > 0) return filtered[0];

    // Try contact page if homepage had no email
    const contactLinks = await page.$$eval("a", (links) =>
      links
        .filter((l) => /contact|about|reach|enquir/i.test(l.href + l.textContent))
        .map((l) => l.href)
        .slice(0, 2)
    );

    for (const link of contactLinks) {
      try {
        await page.goto(link, { waitUntil: "domcontentloaded", timeout: 10000 });
        const contactContent = await page.content();
        const contactEmails = contactContent.match(/[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}/g) || [];
        const contactFiltered = [...new Set(contactEmails)].filter(
          (e) => !e.includes("example") && !e.includes("domain") && e.length < 80
        );
        if (contactFiltered.length > 0) return contactFiltered[0];
      } catch (_) {}
    }

    return null;
  } catch (_) {
    return null;
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

// ─── Detect if business is likely newly registered ────────────────────────────
function isLikelyNew(reviewCount, reviewText = "") {
  if (reviewCount === 0) return true;
  if (reviewCount <= 5) return true;
  if (/new|newly|opened recently|just opened/i.test(reviewText)) return true;
  return false;
}

// ─── Scrape a single Google Maps search query ─────────────────────────────────
async function scrapeQuery(query, maxResults, browser, extractEmailFlag, includeHours) {
  const results = [];
  const page = await browser.newPage();

  try {
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=${language}`;
    await page.goto(searchUrl, { waitUntil: "networkidle", timeout: 30000 });

    // Accept cookie consent if it appears
    try {
      await page.click('button[aria-label*="Accept"]', { timeout: 3000 });
      await page.waitForTimeout(1000);
    } catch (_) {}

    // Wait for results panel
    await page.waitForSelector('[role="feed"]', { timeout: 15000 });
    await page.waitForTimeout(2000);

    // Scroll to load all results up to maxResults
    let previousCount = 0;
    let scrollAttempts = 0;
    const maxScrolls = Math.ceil(maxResults / 7) + 5;

    while (scrollAttempts < maxScrolls) {
      const currentItems = await page.$$('[role="feed"] > div[jsaction]');
      if (currentItems.length >= maxResults) break;
      if (currentItems.length === previousCount) {
        scrollAttempts++;
        if (scrollAttempts > 3) break;
      } else {
        scrollAttempts = 0;
      }
      previousCount = currentItems.length;

      // Scroll the feed panel
      await page.evaluate(() => {
        const feed = document.querySelector('[role="feed"]');
        if (feed) feed.scrollTop += 800;
      });
      await page.waitForTimeout(1500);

      // Check for "end of results" marker
      const endText = await page.$eval(
        '[role="feed"]',
        (el) => el.textContent,
      ).catch(() => "");
      if (/you.ve reached the end|no more results/i.test(endText)) break;
    }

    // Get all listing elements
    const listings = await page.$$('[role="feed"] > div[jsaction]');
    const toProcess = listings.slice(0, maxResults);

    console.log(`Found ${toProcess.length} listings for: "${query}"`);

    for (let i = 0; i < toProcess.length; i++) {
      try {
        // Click the listing to open detail panel
        await toProcess[i].click();
        await page.waitForTimeout(2000);

        // Wait for detail panel to load
        await page.waitForSelector('h1[class*="DUwDvf"], h1[class*="fontHeadlineLarge"]', {
          timeout: 8000,
        });

        // ── Extract business data ──
        const businessName = await page
          .$eval('h1[class*="DUwDvf"], h1[class*="fontHeadlineLarge"]', (el) =>
            el.textContent.trim()
          )
          .catch(() => null);

        if (!businessName) continue;

        const category = await page
          .$eval(
            'button[jsaction*="category"], [class*="DkEaL"], [class*="mgr77e"] button',
            (el) => el.textContent.trim()
          )
          .catch(() => null);

        const address = await page
          .$eval(
            '[data-item-id="address"] [class*="Io6YTe"], [data-tooltip="Copy address"] [class*="Io6YTe"]',
            (el) => el.textContent.trim()
          )
          .catch(() => null);

        const phone = await page
          .$eval(
            '[data-item-id^="phone:tel"] [class*="Io6YTe"], [data-tooltip="Copy phone number"] [class*="Io6YTe"]',
            (el) => el.textContent.trim()
          )
          .catch(() => null);

        const websiteEl = await page
          .$('[data-item-id="authority"] a, [data-tooltip="Open website"] a, a[data-item-id*="authority"]')
          .catch(() => null);

        const website = websiteEl
          ? await websiteEl.getAttribute("href").catch(() => null)
          : null;

        const hasWebsite = !!website;

        const ratingText = await page
          .$eval(
            '[class*="F7nice"] span[aria-hidden="true"], [class*="MW4etd"]',
            (el) => el.textContent.trim()
          )
          .catch(() => null);

        const rating = ratingText ? parseFloat(ratingText) : null;

        const reviewCountText = await page
          .$eval(
            '[class*="F7nice"] span[aria-label*="review"], [class*="UY7F9"]',
            (el) => el.getAttribute("aria-label") || el.textContent.trim()
          )
          .catch(() => null);

        const reviewCount = reviewCountText
          ? parseInt(reviewCountText.replace(/[^\d]/g, ""), 10) || 0
          : 0;

        // Opening hours
        let openingHours = null;
        if (includeHours) {
          openingHours = await page
            .$$eval(
              '[class*="t39EBf"] tr, [class*="y0skZc"] tr',
              (rows) =>
                rows.map((r) => ({
                  day: r.querySelector("td:first-child")?.textContent?.trim(),
                  hours: r.querySelector("td:last-child")?.textContent?.trim(),
                }))
            )
            .catch(() => null);
        }

        // Google Maps URL
        const googleMapsUrl = page.url();

        // Plus code
        const plusCode = await page
          .$eval(
            '[data-item-id="oloc"] [class*="Io6YTe"]',
            (el) => el.textContent.trim()
          )
          .catch(() => null);

        // Check if it looks newly established
        const likelyNew = isLikelyNew(reviewCount);

        // Apply filters
        if (minRating > 0 && rating !== null && rating < minRating) continue;
        if (noWebsiteOnly && hasWebsite) continue;

        // Build lead record
        const lead = {
          businessName,
          category: category || "Unknown",
          address: address || null,
          phone: phone || null,
          website: website || null,
          hasWebsite,
          websiteOpportunity: !hasWebsite,
          email: null,
          rating: rating || null,
          reviewCount,
          isLikelyNew: likelyNew,
          plusCode: plusCode || null,
          openingHours: openingHours || null,
          googleMapsUrl,
          searchQuery: query,
          scrapedAt: new Date().toISOString(),
          notes: !hasWebsite
            ? "No website — potential web design / digital marketing client"
            : likelyNew
            ? "Newly established business — potential client for digital services"
            : null,
        };

        results.push(lead);
        console.log(
          `[${i + 1}/${toProcess.length}] ${businessName} | ${hasWebsite ? "Has website" : "NO WEBSITE ⚡"} | ${phone || "no phone"}`
        );
      } catch (err) {
        console.warn(`Skipped listing ${i + 1}: ${err.message}`);
      }
    }
  } catch (err) {
    console.error(`Failed query "${query}": ${err.message}`);
  } finally {
    await page.close().catch(() => {});
  }

  return results;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
});

try {
  const allLeads = [];

  for (const query of searchQueries) {
    console.log(`\n🔍 Searching: "${query}"`);
    const leads = await scrapeQuery(
      query,
      maxResultsPerQuery,
      browser,
      extractEmail,
      includeOpeningHours
    );
    allLeads.push(...leads);
  }

  // Extract emails from websites (second pass, parallel batches)
  if (extractEmail) {
    console.log(`\n📧 Extracting emails from ${allLeads.filter((l) => l.hasWebsite).length} websites...`);

    const BATCH_SIZE = 5;
    for (let i = 0; i < allLeads.length; i += BATCH_SIZE) {
      const batch = allLeads.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (lead) => {
          if (!lead.hasWebsite || !lead.website) return;
          lead.email = await extractEmailFromWebsite(lead.website, browser);
          if (lead.email) {
            console.log(`  ✉ ${lead.businessName}: ${lead.email}`);
          }
        })
      );
    }
  }

  // Summary stats
  const withEmail = allLeads.filter((l) => l.email).length;
  const withPhone = allLeads.filter((l) => l.phone).length;
  const noWebsite = allLeads.filter((l) => !l.hasWebsite).length;
  const likelyNew = allLeads.filter((l) => l.isLikelyNew).length;

  console.log(`\n✅ Done!`);
  console.log(`   Total businesses: ${allLeads.length}`);
  console.log(`   With email:       ${withEmail}`);
  console.log(`   With phone:       ${withPhone}`);
  console.log(`   No website:       ${noWebsite} ← web design opportunities`);
  console.log(`   Likely new:       ${likelyNew}`);

  // Push to Apify dataset
  await Dataset.pushData(allLeads);

  // Save summary
  await Actor.setValue("SUMMARY", {
    totalBusinesses: allLeads.length,
    withEmail,
    withPhone,
    noWebsite,
    likelyNew,
    searchQueries,
    completedAt: new Date().toISOString(),
  });

} finally {
  await browser.close();
  await Actor.exit();
}
