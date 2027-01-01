#!/usr/bin/env node
/**
 * Audit and clean up confirmed broken (HTTP 404/410/403 or non-image) `company_logo`
 * URLs in Supabase `jobs` table so CSR search on `/lowongan/` never triggers 404 requests.
 *
 * Safe by design:
 *   - Only clears URLs that definitively return HTTP 404, 410, 403, or non-image Content-Type.
 *   - Never clears URLs on transient network errors, timeouts, or 5xx responses.
 *
 * Usage:
 *   node tools/cleanup-broken-logos.mjs --dry-run
 *   PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/cleanup-broken-logos.mjs
 */

const DRY_RUN = process.argv.includes("--dry-run");
const CONCURRENCY = 20;
const USER_AGENT = "Mozilla/5.0 (compatible; InfoLokerKitaBot/1.0; +https://infolokerkita.web.id)";

const SUPABASE_URL = (process.env.PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const SUPABASE_ANON_KEY = (process.env.PUBLIC_SUPABASE_ANON_KEY || "").trim();

function getTodayWib() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());
}

async function fetchActiveJobsWithLogos(readKey) {
  const todayWib = getTodayWib();
  const rows = [];
  const pageSize = 500;
  for (let from = 0; from < 5000; from += pageSize) {
    const url =
      `${SUPABASE_URL}/rest/v1/jobs?select=slug,company_name,company_logo` +
      `&status=eq.published&deadline=gte.${encodeURIComponent(todayWib)}` +
      `&company_logo=not.is.null&order=published_at.desc`;
    const res = await fetch(url, {
      headers: {
        apikey: readKey,
        Authorization: `Bearer ${readKey}`,
        Range: `${from}-${from + pageSize - 1}`,
      },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch jobs (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

async function checkLogoDefinitivelyBroken(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(trimmed, {
      method: "HEAD",
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 404 || res.status === 410) {
      return true;
    }
    if (res.ok) {
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) {
        return true;
      }
    }
    return false;
  } catch {
    // Transient timeout/network error: do NOT clear
    return false;
  }
}

async function clearBrokenLogosBySlugs(slugs) {
  let cleared = 0;
  for (let i = 0; i < slugs.length; i += 40) {
    const chunk = slugs.slice(i, i + 40);
    const filter = `in.(${chunk.map((s) => `"${s.replace(/"/g, "")}"`).join(",")})`;
    const url = `${SUPABASE_URL}/rest/v1/jobs?slug=${encodeURIComponent(filter)}`;
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ company_logo: null }),
    });
    if (!res.ok) {
      throw new Error(`Supabase PATCH failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    cleared += chunk.length;
  }
  return cleared;
}

async function main() {
  const readKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !readKey) {
    console.log("[cleanup-broken-logos] Skipping: Supabase credentials not set.");
    return;
  }

  const jobs = await fetchActiveJobsWithLogos(readKey);
  const uniqueUrls = Array.from(
    new Set(
      jobs
        .map((j) => String(j.company_logo || "").trim())
        .filter((u) => /^https?:\/\//i.test(u))
    )
  );

  console.log(
    `[cleanup-broken-logos] Checking ${uniqueUrls.length} unique logo URL(s) across ${jobs.length} active job(s)...`
  );

  const brokenUrlSet = new Set();
  for (let i = 0; i < uniqueUrls.length; i += CONCURRENCY) {
    const batch = uniqueUrls.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (u) => ({ u, broken: await checkLogoDefinitivelyBroken(u) }))
    );
    for (const r of results) {
      if (r.broken) brokenUrlSet.add(r.u);
    }
  }

  const affectedJobs = jobs.filter((j) => brokenUrlSet.has(String(j.company_logo || "").trim()));
  console.log(
    `[cleanup-broken-logos] Found ${brokenUrlSet.size} definitively broken URL(s) affecting ${affectedJobs.length} job(s).`
  );

  if (affectedJobs.length === 0) return;

  if (DRY_RUN) {
    console.log("[cleanup-broken-logos] [DRY RUN] Sample affected jobs:");
    for (const j of affectedJobs.slice(0, 15)) {
      console.log(`  - ${j.company_name} (${j.slug})`);
    }
    return;
  }

  if (!SUPABASE_SERVICE_KEY) {
    console.log("[cleanup-broken-logos] Skipping write: SUPABASE_SERVICE_ROLE_KEY not set.");
    return;
  }

  const cleared = await clearBrokenLogosBySlugs(affectedJobs.map((j) => j.slug));
  console.log(`[cleanup-broken-logos] Cleared company_logo=null for ${cleared} job(s) in Supabase.`);
}

main().catch((err) => {
  console.error("[cleanup-broken-logos] Error:", err);
  process.exit(1);
});
