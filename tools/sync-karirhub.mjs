#!/usr/bin/env node
/**
 * Daily auto-sync of verified active job listings from Karirhub Kemnaker RI
 * into Supabase `jobs` table. Runs in GitHub Actions before `npm run build`.
 *
 * Usage:
 *   node tools/sync-karirhub.mjs --dry-run
 *   PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/sync-karirhub.mjs
 */

const BASE_URL = "https://karirhub.kemnaker.go.id";
const USER_AGENT = "Mozilla/5.0 (compatible; InfoLokerKitaBot/1.0; +https://infolokerkita.web.id)";
const DRY_RUN = process.argv.includes("--dry-run");
const MAX_PAGES = Math.max(1, Math.min(10, Number(process.env.SYNC_MAX_PAGES || "3")));
const MAX_NEW_JOBS = Math.max(1, Math.min(150, Number(process.env.SYNC_MAX_JOBS || "45")));
const CONCURRENCY = 4;

const SUPABASE_URL = (process.env.PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

function decodeEntities(input) {
  let text = String(input || "");
  for (let i = 0; i < 3; i++) {
    const next = text
      .replace(/&amp;/gi, "&")
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&quot;|&#0*34;/gi, '"')
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ")
      .replace(/&bull;/gi, "•")
      .replace(/&ndash;/gi, "–")
      .replace(/&mdash;/gi, "—");
    if (next === text) break;
    text = next;
  }
  return text;
}

function htmlToPlainText(html) {
  if (!html) return "";
  const normalized = String(html)
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(normalized)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractRequirementsList(html) {
  if (!html) return [];
  const raw = String(html).replace(/\\r\\n|\\n|\\r/g, "\n").replace(/\\t/g, " ");
  const liMatches = [...raw.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((m) => htmlToPlainText(m[1]).replace(/^[-•*]\s*/, "").trim())
    .filter((s) => s.length >= 6 && s.length <= 320);
  if (liMatches.length > 0) {
    return Array.from(new Set(liMatches)).slice(0, 15);
  }
  return htmlToPlainText(raw)
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*\d.)]+\s*/, "").trim())
    .filter((s) => s.length >= 8 && s.length <= 320)
    .slice(0, 12);
}

function slugify(value, maxLen = 60) {
  return decodeEntities(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/, "");
}

function extractBalancedJson(text, startIdx) {
  const openCh = text[startIdx];
  const closeCh = openCh === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === openCh) {
      depth++;
    } else if (ch === closeCh) {
      depth--;
      if (depth === 0) {
        return text.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

async function fetchText(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function parseListPage(html) {
  const unesc = html.replace(/\\"/g, '"');
  const marker = '"initialData":{"data":[';
  const idx = unesc.indexOf(marker);
  if (idx === -1) return { items: [], hrefMap: new Map() };

  const arrayStart = idx + marker.length - 1;
  const jsonText = extractBalancedJson(unesc, arrayStart);
  if (!jsonText) return { items: [], hrefMap: new Map() };

  let items = [];
  try {
    items = JSON.parse(jsonText);
  } catch {
    return { items: [], hrefMap: new Map() };
  }

  const hrefMap = new Map();
  const linkRegex = /href="(\/lowongan-dalam-negeri\/lowongan\/[^"]+)"/g;
  for (const m of html.matchAll(linkRegex)) {
    const href = decodeEntities(m[1]);
    const uuidMatch = href.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (uuidMatch) {
      hrefMap.set(uuidMatch[1].toLowerCase(), href);
    }
  }

  return { items, hrefMap };
}

function parseDetailPage(html, id) {
  const unesc = html.replace(/\\"/g, '"');
  const needle = `"id":"${id}"`;
  let searchPos = 0;

  while (searchPos < unesc.length) {
    const idx = unesc.indexOf(needle, searchPos);
    if (idx === -1) return null;
    const objStart = unesc.lastIndexOf("{", idx);
    if (objStart !== -1) {
      const raw = extractBalancedJson(unesc, objStart);
      if (raw && raw.includes('"employer"') && raw.includes('"description"')) {
        try {
          return JSON.parse(raw);
        } catch {}
      }
    }
    searchPos = idx + needle.length;
  }
  return null;
}

function toIsoDate(value) {
  if (!value) return null;
  if (typeof value === "number") {
    const d = new Date(value * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    const d = new Date(str.replace(" ", "T") + "+07:00");
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toDateOnly(value) {
  const iso = toIsoDate(value);
  return iso ? iso.slice(0, 10) : null;
}

function buildJobRow(listItem, detail, detailHref) {
  const id = String(listItem.id || "").trim();
  const title = decodeEntities(detail?.title || listItem.title || "").replace(/\s+/g, " ").trim();
  const companyName = decodeEntities(
    detail?.employer?.name || listItem.companyName || ""
  ).replace(/\s+/g, " ").trim();

  if (!id || !title || !companyName) return null;

  const slug = `${slugify(title, 55)}-${slugify(companyName, 45)}-${id}`.replace(/^-+/, "");

  // Location extraction
  const regionName = decodeEntities(detail?.region?.name || "").trim();
  let city = decodeEntities(detail?.region?.regionable?.name || listItem.cityName || "").trim();
  let province = "";
  if (regionName.includes(",")) {
    const parts = regionName.split(",").map((p) => p.trim()).filter(Boolean);
    if (!city && parts[0]) city = parts[0];
    if (parts.length >= 2) province = parts[parts.length - 1];
  }
  const location = regionName || city || "Indonesia";

  // Description & Requirements
  const rawDesc = htmlToPlainText(detail?.description || "");
  const requirements = extractRequirementsList(detail?.qualification || "");
  const fallbackDesc =
    `${companyName} membuka lowongan kerja untuk posisi ${title}` +
    (location !== "Indonesia" ? ` di ${location}` : "") +
    (listItem.industryName ? ` (sektor ${decodeEntities(listItem.industryName)})` : "") +
    ".";

  const description = rawDesc.length >= 30 ? rawDesc : fallbackDesc;
  if (rawDesc.length < 20 && requirements.length === 0) {
    return null;
  }

  // Dates
  const publishedAt =
    toIsoDate(listItem.createdAt) ||
    toIsoDate(listItem.publishedAt) ||
    toIsoDate(detail?.publishedAt) ||
    new Date().toISOString();
  const deadline = toDateOnly(detail?.expiresAt || listItem.expiresAt);
  const todayWib = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  if (!deadline || deadline < todayWib) return null;

  // Salary
  const showSalary = detail?.showSalary ?? listItem.showSalary ?? false;
  const minSal = Number(detail?.minSalaryAmount ?? listItem.minSalaryAmount ?? 0);
  const maxSal = Number(detail?.maxSalaryAmount ?? listItem.maxSalaryAmount ?? 0);
  const salaryMin = showSalary && minSal >= 500_000 ? Math.round(minSal) : null;
  const salaryMax = showSalary && maxSal >= 500_000 ? Math.round(maxSal) : null;

  // Experience & Education
  const minYears = detail?.minYearExperience;
  const experience =
    typeof minYears === "number" && minYears > 0
      ? `Minimal ${minYears} tahun pengalaman`
      : "Terbuka untuk lulusan baru / berpengalaman";
  const education = decodeEntities(detail?.minEducation?.name || "SMA/SMK / Sederajat").trim();
  const employmentType = decodeEntities(
    detail?.jobType?.name || listItem.jobTypeName || "Full time"
  ).trim();

  const karirhubUrl = detailHref ? `${BASE_URL}${detailHref}` : `${BASE_URL}/`;
  const applyUrl =
    (detail?.platformLink || listItem.platformLink || "").trim() || karirhubUrl;
  const companyLogo =
    (detail?.employer?.logoUrl || listItem.companyLogoUri || "").trim() || null;

  return {
    slug,
    title,
    company_name: companyName,
    company_logo: companyLogo,
    location,
    province: province || null,
    city: city || null,
    district: null,
    employment_type: employmentType,
    education,
    experience,
    salary_min: salaryMin,
    salary_max: salaryMax,
    description,
    requirements: requirements.length > 0 ? requirements : null,
    benefits: null,
    source_url: karirhubUrl,
    apply_url: applyUrl,
    published_at: publishedAt,
    deadline,
    status: "published",
    updated_at: new Date().toISOString(),
  };
}

async function fetchExistingSlugs(slugs) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || slugs.length === 0) {
    return new Set();
  }
  const existing = new Set();
  for (let i = 0; i < slugs.length; i += 40) {
    const chunk = slugs.slice(i, i + 40);
    const filter = `in.(${chunk.map((s) => `"${s.replace(/"/g, "")}"`).join(",")})`;
    const url = `${SUPABASE_URL}/rest/v1/jobs?select=slug&slug=${encodeURIComponent(filter)}`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
      },
    });
    if (res.ok) {
      const rows = await res.json();
      for (const r of rows) {
        if (r.slug) existing.add(r.slug);
      }
    }
  }
  return existing;
}

async function upsertJobs(rows) {
  let saved = 0;
  for (let i = 0; i < rows.length; i += 20) {
    const batch = rows.slice(i, i + 20);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/jobs?on_conflict=slug`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase upsert failed (${res.status}): ${errText.slice(0, 300)}`);
    }
    saved += batch.length;
  }
  return saved;
}

async function main() {
  if (!DRY_RUN && (!SUPABASE_URL || !SUPABASE_SERVICE_KEY)) {
    console.log(
      "[sync-karirhub] Skipping sync: PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set."
    );
    return;
  }

  console.log(
    `[sync-karirhub] Fetching ${MAX_PAGES} latest page(s) from Karirhub Kemnaker (${DRY_RUN ? "DRY RUN" : "LIVE"})...`
  );

  const nowSec = Math.floor(Date.now() / 1000);
  const candidates = [];
  const seenIds = new Set();

  for (let page = 1; page <= MAX_PAGES; page++) {
    try {
      const html = await fetchText(
        `${BASE_URL}/lowongan-dalam-negeri/lowongan?page=${page}`
      );
      const { items, hrefMap } = parseListPage(html);
      for (const item of items) {
        const id = String(item?.id || "").trim().toLowerCase();
        if (!id || seenIds.has(id)) continue;
        if (typeof item.expiresAt === "number" && item.expiresAt <= nowSec) continue;
        seenIds.add(id);
        candidates.push({
          item,
          href: hrefMap.get(id) || null,
          expectedSlug: `${slugify(item.title, 55)}-${slugify(item.companyName, 45)}-${item.id}`.replace(/^-+/, ""),
        });
      }
    } catch (err) {
      console.warn(`[sync-karirhub] Page ${page} fetch failed:`, err.message);
    }
  }

  console.log(`[sync-karirhub] Active candidates collected: ${candidates.length}`);
  if (candidates.length === 0) return;

  const existingSlugs = DRY_RUN
    ? new Set()
    : await fetchExistingSlugs(candidates.map((c) => c.expectedSlug));

  const toProcess = candidates
    .filter((c) => !existingSlugs.has(c.expectedSlug))
    .slice(0, DRY_RUN ? 5 : MAX_NEW_JOBS);

  console.log(
    `[sync-karirhub] Existing in DB: ${existingSlugs.size} | New to fetch details: ${toProcess.length}`
  );

  if (toProcess.length === 0) {
    console.log("[sync-karirhub] All latest jobs are already in Supabase.");
    return;
  }

  const readyRows = [];
  for (let i = 0; i < toProcess.length; i += CONCURRENCY) {
    const batch = toProcess.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (entry) => {
        let detail = null;
        if (entry.href) {
          try {
            const detailHtml = await fetchText(`${BASE_URL}${entry.href}`, 12000);
            detail = parseDetailPage(detailHtml, entry.item.id);
          } catch {}
        }
        return buildJobRow(entry.item, detail, entry.href);
      })
    );
    for (const row of results) {
      if (row) readyRows.push(row);
    }
  }

  console.log(`[sync-karirhub] Valid high-quality jobs prepared: ${readyRows.length}`);

  if (DRY_RUN) {
    for (const row of readyRows) {
      console.log(
        `  - [${row.deadline}] ${row.title} @ ${row.company_name} (${row.location}) | edu=${row.education} | reqs=${row.requirements?.length || 0} | desc=${row.description.length}c`
      );
    }
    return;
  }

  if (readyRows.length > 0) {
    const count = await upsertJobs(readyRows);
    console.log(`[sync-karirhub] Successfully upserted ${count} new jobs to Supabase.`);
  }
}

main().catch((err) => {
  console.error("[sync-karirhub] Fatal error:", err);
  process.exit(1);
});
