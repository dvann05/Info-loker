#!/usr/bin/env node
/**
 * Daily auto-sync of verified active job listings from Karirhub Kemnaker RI
 * into Supabase `jobs` table. Runs in GitHub Actions before `npm run build`.
 *
 * Usage:
 *   node tools/sync-karirhub.mjs --dry-run
 *   PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/sync-karirhub.mjs
 */

import fs from "node:fs";
import path from "node:path";

const BASE_URL = "https://karirhub.kemnaker.go.id";
const SITE_ORIGIN = "https://infolokerkita.web.id";
const INDEXING_QUEUE_FILE = path.resolve(process.cwd(), ".indexing-queue.json");
const THREADS_QUEUE_FILE = path.resolve(process.cwd(), ".threads-queue.json");
const USER_AGENT = "Mozilla/5.0 (compatible; InfoLokerKitaBot/1.0; +https://infolokerkita.web.id)";
const DRY_RUN = process.argv.includes("--dry-run");
const MAX_PAGES = Math.max(1, Math.min(12, Number(process.env.SYNC_MAX_PAGES || "8")));
const MAX_NEW_JOBS = Math.max(1, Math.min(10, Number(process.env.SYNC_MAX_JOBS || "2")));
const EXPIRED_CLEANUP_DAYS = Math.max(7, Number(process.env.EXPIRED_CLEANUP_DAYS || "30"));
const CONCURRENCY = 4;

const PRIORITY_AREA_REGEX =
  /\b(cikarang|karawang|bekasi|jababeka|mm2100|ejip|kiic|suryacipta|jakarta|bogor|depok|tangerang|tangerang selatan|dki jakarta)\b/i;

const BONAFIDE_BRANDS = [
  "tbk", "persero", "perum", "bumn", "bank ", "astra", "telkom", "pertamina",
  "mandiri", "bca", "bri", "bni", "bsi", "btn", "danamon", "cimb", "ocbc", "permata",
  "indofood", "unilever", "mayora", "kalbe", "sinar mas", "djarum", "gudang garam",
  "ruangguru", "gojek", "goto", "tokopedia", "shopee", "grab", "traveloka", "tiket.com",
  "wings", "paragon", "alfamart", "alfaria", "indomaret", "indomarco", "erajaya",
  "mitra adiperkasa", "siloam", "hermina", "kimia farma", "bio farma", "dexa", "sanbe",
  "honda", "toyota", "yamaha", "suzuki", "hyundai", "mitsubishi", "daihatsu", "hino", "isuzu", "kawasaki",
  "denso", "aisin", "panasonic", "epson", "canon", "hitachi", "komatsu", "bridgestone", "gajah tunggal",
  "yazaki", "sumitomo", "toshiba", "sharp", "daikin", "samsung", "lg ", "mattel", "nutrifood", "otsuka",
  "ykk", "kayaba", "showa", "musashi", "sugity", "surya toto", "jababeka", "l'oreal", "loreal",
  "wijaya karya", "adhi karya", "hutama karya", "waskita", "pln", "kai", "pelindo",
  "angkasa pura", "garuda indonesia", "pegadaian", "bpjs", "ciputra", "summarecon",
  "pakuwon", "lippo", "agung sedayu", "podomoro", "jne", "j&t", "sicepat", "pos indonesia",
  "nestle", "danone", "frisian flag", "garudafood", "sari roti", "nippon indosari",
  "ultra jaya", "sidomuncul", "tempo scan", "kompas gramedia", "emtek", "mnc", "transmedia",
  "deloitte", "pwc", "kpmg", "ey ", "accenture", "ibm", "microsoft", "google", "amazon",
];

const EXCLUDED_SMALL_ENTITY =
  /\b(warung|mie ayam|bakso|kedai|warkop|angkringan|barbershop|salon|laundry|counter|konter|toko|kios|depot|catering rumahan|bimbel|les privat|kumon|cv\.?|ud\.?|pd\.?|fa\.?|kopi kenangan outlet)\b/i;

function isBonafideCompanyName(name) {
  const clean = decodeEntities(name || "").trim();
  if (clean.length < 4) return false;
  if (EXCLUDED_SMALL_ENTITY.test(clean)) return false;

  const lower = clean.toLowerCase();
  if (BONAFIDE_BRANDS.some((b) => lower.includes(b))) return true;

  // Resmi berbadan hukum PT (Perseroan Terbatas)
  if (/^pt\.?\s+[a-z0-9]/i.test(clean) || /\bpt\.?\s+[a-z]{3,}/i.test(clean)) {
    return true;
  }
  return false;
}

function isPriorityArea(text) {
  return PRIORITY_AREA_REGEX.test(decodeEntities(text || ""));
}

function scoreJobQuality(row, detail) {
  let score = 0;
  const lowerComp = row.company_name.toLowerCase();
  const areaText = `${row.location} ${row.city || ""} ${row.province || ""} ${row.title}`;
  if (/\b(cikarang|karawang|bekasi|jababeka|mm2100|ejip|kiic|suryacipta)\b/i.test(areaText)) {
    score += 75;
  } else if (isPriorityArea(areaText)) {
    score += 35;
  }
  if (BONAFIDE_BRANDS.some((b) => lowerComp.includes(b))) score += 40;
  if (/\btbk\b|\bpersero\b|\bgroup\b|\bindonesia\b/i.test(row.company_name)) score += 20;
  if (detail?.employer?.status === "verified") score += 15;
  if (row.description.length >= 400) score += 15;
  else if (row.description.length >= 200) score += 8;
  if ((row.requirements?.length || 0) >= 5) score += 15;
  else if ((row.requirements?.length || 0) >= 3) score += 8;
  if (row.salary_min || row.salary_max) score += 10;
  if (row.company_logo) score += 5;
  if (row.province && row.city) score += 10;
  return score;
}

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

function parseHomepageJobLinks(html) {
  const links = [];
  const seen = new Set();
  const linkRegex = /href="(\/lowongan-dalam-negeri\/lowongan\/[^"]+)"/g;
  for (const m of html.matchAll(linkRegex)) {
    const href = decodeEntities(m[1]);
    const uuidMatch = href.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (!uuidMatch) continue;
    const id = uuidMatch[1].toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    links.push({ id, href });
  }
  return links;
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

function extractRscText(html) {
  const chunks = [];
  const regex = /self\.__next_f\.push\(\[\s*1\s*,\s*("(?:\\.|[^"\\])*")\s*\]\)/g;
  for (const m of html.matchAll(regex)) {
    try {
      chunks.push(JSON.parse(m[1]));
    } catch {}
  }
  return chunks.length > 0 ? chunks.join("\n") : html.replace(/\\"/g, '"');
}

function parseDetailPage(html, id) {
  const unesc = extractRscText(html);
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
          const parsed = JSON.parse(raw);
          // Resolve RSC $xx reference for description/qualification if present
          for (const field of ["description", "qualification"]) {
            if (typeof parsed[field] === "string" && /^\$[0-9a-f]+$/i.test(parsed[field])) {
              const refId = parsed[field].slice(1);
              const refMatch = unesc.match(new RegExp(`(?:^|\\n)${refId}:T[0-9a-f]+,([\\s\\S]*?)(?=\\n[0-9a-f]+:|$)`));
              if (refMatch) parsed[field] = refMatch[1];
            }
          }
          return parsed;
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
  let city = decodeEntities(listItem.cityName || "").trim();
  let province = "";
  if (regionName.includes(",")) {
    const parts = regionName.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      province = parts[parts.length - 1];
      if (!city) city = parts[parts.length - 2];
    } else if (!city && parts[0]) {
      city = parts[0];
    }
  }
  if (!city) {
    city = decodeEntities(detail?.region?.regionable?.name || "").trim();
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
  // Filter ketat: hanya PT bonafit di Cikarang/Karawang/Jabodetabek dengan deskripsi & syarat berbobot
  if (!isBonafideCompanyName(companyName)) {
    return null;
  }
  const hasRichContent =
    (rawDesc.length >= 100 && requirements.length >= 2) || rawDesc.length >= 250;
  if (!hasRichContent) {
    return null;
  }
  if (!city || !province) {
    return null;
  }
  if (!isPriorityArea(`${location} ${city} ${province} ${title}`)) {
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
    (detail?.employer?.logoUrl || detail?.employer?.logoUri || listItem.companyLogoUri || "").trim() || null;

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

async function cleanupExpiredJobs(cutoffDate) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return [];
  try {
    const url = `${SUPABASE_URL}/rest/v1/jobs?deadline=lt.${encodeURIComponent(cutoffDate)}`;
    const res = await fetch(url, {
      method: "DELETE",
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        Prefer: "return=representation",
      },
    });
    if (!res.ok) {
      console.warn(`[sync-karirhub] Cleanup expired jobs warning (${res.status})`);
      return [];
    }
    const deleted = await res.json();
    if (!Array.isArray(deleted)) return [];
    return deleted.map((r) => r?.slug).filter(Boolean);
  } catch (err) {
    console.warn("[sync-karirhub] Cleanup expired jobs failed:", err.message);
    return [];
  }
}

function writeIndexingQueue(updatedSlugs, deletedSlugs) {
  const updated = updatedSlugs.map((slug) => `${SITE_ORIGIN}/lowongan/${slug}/`);
  const deleted = deletedSlugs.map((slug) => `${SITE_ORIGIN}/lowongan/${slug}/`);
  if (updated.length === 0 && deleted.length === 0) return;
  try {
    fs.writeFileSync(
      INDEXING_QUEUE_FILE,
      JSON.stringify({ updated, deleted, generatedAt: new Date().toISOString() }, null, 2)
    );
    console.log(
      `[sync-karirhub] Queued ${updated.length} updated & ${deleted.length} deleted JobPosting URL(s) for Google Indexing API.`
    );
  } catch (err) {
    console.warn("[sync-karirhub] Failed to write indexing queue:", err.message);
  }
}

function writeThreadsQueue(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const jobs = rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    company_name: row.company_name,
    location: row.location,
    city: row.city,
    province: row.province,
    education: row.education,
    employment_type: row.employment_type,
    salary_min: row.salary_min ?? null,
    salary_max: row.salary_max ?? null,
    deadline: row.deadline,
    url: `${SITE_ORIGIN}/lowongan/${row.slug}/`,
  }));
  try {
    fs.writeFileSync(
      THREADS_QUEUE_FILE,
      JSON.stringify({ jobs, generatedAt: new Date().toISOString() }, null, 2)
    );
    console.log(`[sync-karirhub] Queued ${jobs.length} new job(s) for Threads auto-post.`);
  } catch (err) {
    console.warn("[sync-karirhub] Failed to write Threads queue:", err.message);
  }
}

async function countJobsAddedToday(todayWib) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return 0;
  try {
    const startIso = `${todayWib}T00:00:00+07:00`;
    const url = `${SUPABASE_URL}/rest/v1/jobs?select=slug&created_at=gte.${encodeURIComponent(startIso)}`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
      },
    });
    if (!res.ok) return 0;
    const rows = await res.json();
    return Array.isArray(rows) ? rows.length : 0;
  } catch {
    return 0;
  }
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

async function verifyLogoUrl(url) {
  const trimmed = String(url || "").trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(trimmed, {
      method: "HEAD",
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timer);
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && (!contentType || contentType.startsWith("image/"))) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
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

  const todayWib = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  // 1. Auto-cleanup lowongan kadaluarsa > 30 hari dari deadline
  const cutoffDate = new Date(Date.now() - EXPIRED_CLEANUP_DAYS * 86400 * 1000)
    .toISOString()
    .slice(0, 10);
  let deletedSlugs = [];
  if (DRY_RUN) {
    console.log(
      `[sync-karirhub] [DRY RUN] Would cleanup expired jobs with deadline < ${cutoffDate} (>${EXPIRED_CLEANUP_DAYS} days old).`
    );
  } else {
    deletedSlugs = await cleanupExpiredJobs(cutoffDate);
    console.log(
      `[sync-karirhub] Auto-cleanup expired jobs (deadline < ${cutoffDate}): ${deletedSlugs.length} deleted.`
    );
  }

  let remainingQuota = MAX_NEW_JOBS;
  if (!DRY_RUN) {
    const addedToday = await countJobsAddedToday(todayWib);
    remainingQuota = Math.max(0, MAX_NEW_JOBS - addedToday);
    if (remainingQuota === 0) {
      console.log(
        `[sync-karirhub] Daily quota reached (${addedToday}/${MAX_NEW_JOBS} jobs added today ${todayWib}). Skipping.`
      );
      writeIndexingQueue([], deletedSlugs);
      return;
    }
    console.log(
      `[sync-karirhub] Daily quota: ${addedToday}/${MAX_NEW_JOBS} used, remaining ${remainingQuota} for ${todayWib}.`
    );
  }

  console.log(
    `[sync-karirhub] Fetching ${MAX_PAGES} latest page(s) from Karirhub Kemnaker (${DRY_RUN ? "DRY RUN" : "LIVE"})...`
  );

  const nowSec = Math.floor(Date.now() / 1000);
  const candidates = [];
  const seenIds = new Set();

  // 0. Ambil lowongan unggulan dari beranda Karirhub (sering memuat PT manufaktur besar Cikarang/Bekasi)
  try {
    const homeHtml = await fetchText(`${BASE_URL}/`);
    const homeLinks = parseHomepageJobLinks(homeHtml);
    for (const { id, href } of homeLinks) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      candidates.push({
        item: { id, title: "", companyName: "" },
        href,
        expectedSlug: "",
        fromHomepage: true,
      });
    }
  } catch (err) {
    console.warn("[sync-karirhub] Homepage fetch failed:", err.message);
  }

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
    : await fetchExistingSlugs(candidates.map((c) => c.expectedSlug).filter(Boolean));

  const bonafideCandidates = candidates
    .filter(
      (c) =>
        c.fromHomepage ||
        (!existingSlugs.has(c.expectedSlug) && isBonafideCompanyName(c.item.companyName))
    )
    .sort((a, b) => {
      const aHome = a.fromHomepage ? 2 : 0;
      const bHome = b.fromHomepage ? 2 : 0;
      const aPrio = isPriorityArea(`${a.item.cityName || ""} ${a.item.title || ""}`) ? 1 : 0;
      const bPrio = isPriorityArea(`${b.item.cityName || ""} ${b.item.title || ""}`) ? 1 : 0;
      return bHome + bPrio - (aHome + aPrio);
    });
  const toProcess = bonafideCandidates.slice(0, 36);

  console.log(
    `[sync-karirhub] Existing in DB: ${existingSlugs.size} | Bonafide candidates to inspect (strict Cikarang/Karawang/Jabodetabek): ${toProcess.length}`
  );

  if (toProcess.length === 0) {
    console.log("[sync-karirhub] No new bonafide PT jobs found in latest pages.");
    return;
  }

  const scoredRows = [];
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
        const row = buildJobRow(entry.item, detail, entry.href);
        if (!row) return null;
        return { row, score: scoreJobQuality(row, detail) };
      })
    );
    for (const item of results) {
      if (item) scoredRows.push(item);
    }
  }

  // Deduplikasi slug hasil detail (terutama untuk kandidat dari beranda)
  const resolvedExisting = DRY_RUN
    ? new Set()
    : await fetchExistingSlugs(scoredRows.map((x) => x.row.slug));

  // Ambil maksimal MAX_NEW_JOBS (default 2) terbaik & hindari perusahaan yang sama dalam 1 run
  scoredRows.sort((a, b) => b.score - a.score);
  const readyRows = [];
  const usedCompanies = new Set();
  for (const { row, score } of scoredRows) {
    if (resolvedExisting.has(row.slug)) continue;
    const compKey = row.company_name.toLowerCase();
    if (usedCompanies.has(compKey)) continue;
    usedCompanies.add(compKey);
    readyRows.push({ row, score });
    if (readyRows.length >= remainingQuota) break;
  }

  // Validasi URL logo (HEAD) agar URL 404/non-image dari Karirhub tidak disimpan ke Supabase
  for (const entry of readyRows) {
    if (entry.row.company_logo) {
      const validLogo = await verifyLogoUrl(entry.row.company_logo);
      if (!validLogo) {
        console.log(
          `[sync-karirhub] Cleared broken/404 logo for ${entry.row.company_name}.`
        );
      }
      entry.row.company_logo = validLogo;
    }
  }

  console.log(
    `[sync-karirhub] Qualified bonafide jobs: ${scoredRows.length} | Selected top ${readyRows.length} (daily quota remaining ${remainingQuota})`
  );

  if (DRY_RUN) {
    for (const { row, score } of readyRows) {
      console.log(
        `  - [score=${score} | dl=${row.deadline}] ${row.title} @ ${row.company_name} (${row.location}) | edu=${row.education} | reqs=${row.requirements?.length || 0} | desc=${row.description.length}c`
      );
    }
    return;
  }

  const updatedSlugs = [];
  if (readyRows.length > 0) {
    const rowsToSave = readyRows.map((x) => x.row);
    const count = await upsertJobs(rowsToSave);
    for (const r of rowsToSave) updatedSlugs.push(r.slug);
    writeThreadsQueue(rowsToSave);
    console.log(`[sync-karirhub] Successfully upserted ${count} top bonafide job(s) to Supabase.`);
  }
  writeIndexingQueue(updatedSlugs, deletedSlugs);
}

main().catch((err) => {
  console.error("[sync-karirhub] Fatal error:", err);
  process.exit(1);
});
