#!/usr/bin/env node
/**
 * Auto-post new verified job listings to Meta Threads (Organic-First Pattern):
 *   1. Main post WITHOUT external link (hook + ringkasan loker + pemicu diskusi + topic_tag)
 *   2. Immediate auto-reply WITH official UTM link (triggers Dynamic OG Card preview)
 *
 * Zero external dependencies — uses Node.js native `fetch`.
 *
 * Usage:
 *   # Automatic mode in GitHub Actions (reads `.threads-queue.json` from sync-karirhub.mjs):
 *   THREADS_USER_ID=... THREADS_ACCESS_TOKEN=... node tools/post-threads.mjs
 *
 *   # Dry-run / copy-paste draft generator from latest active jobs in Supabase:
 *   node tools/post-threads.mjs --latest --dry-run
 *
 *   # Custom dry-run using .threads-queue.json:
 *   node tools/post-threads.mjs --dry-run
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const SITE_ORIGIN = "https://infolokerkita.web.id";
const THREADS_API_BASE = "https://graph.threads.net/v1.0";
const QUEUE_FILE = path.resolve(process.cwd(), ".threads-queue.json");
const NEWS_DIR = path.resolve(process.cwd(), "src/content/news");

const DRY_RUN = process.argv.includes("--dry-run");
const USE_LATEST = process.argv.includes("--latest");
const MODE_NEWS_DIFF = process.argv.includes("--news");
const MODE_LATEST_NEWS = process.argv.includes("--latest-news");
const NEWS_SLUG_IDX = process.argv.indexOf("--news-slug");
const NEWS_SLUG_ARG =
  NEWS_SLUG_IDX !== -1 && process.argv[NEWS_SLUG_IDX + 1]
    ? process.argv[NEWS_SLUG_IDX + 1].trim()
    : "";
const MAX_POSTS = Math.max(1, Math.min(3, Number(process.env.THREADS_MAX_POSTS || "2")));

const THREADS_USER_ID = (process.env.THREADS_USER_ID || "").trim();
const THREADS_ACCESS_TOKEN = (process.env.THREADS_ACCESS_TOKEN || "").trim();
const SUPABASE_URL = (process.env.PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (process.env.PUBLIC_SUPABASE_ANON_KEY || "").trim();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanText(value, maxLen = 120) {
  const s = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function formatDeadlineId(deadline) {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(String(deadline).trim())) return "";
  try {
    const d = new Date(`${String(deadline).trim()}T00:00:00+07:00`);
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(d);
  } catch {
    return String(deadline).trim();
  }
}

function pickTopicTag(job) {
  const haystack = `${job.location || ""} ${job.city || ""} ${job.province || ""}`.toLowerCase();
  if (/\b(cikarang|jababeka|mm2100|ejip|delta silicon|cibitung)\b/.test(haystack)) {
    return "Loker Cikarang";
  }
  if (/\bkarawang\b/.test(haystack)) return "Loker Karawang";
  if (/\bbekasi\b/.test(haystack)) return "Loker Bekasi";
  if (/\btangerang\b/.test(haystack)) return "Loker Tangerang";
  if (/\bjakarta\b/.test(haystack)) return "Loker Jakarta";
  if (/\bbandung\b/.test(haystack)) return "Loker Bandung";
  return "Info Loker";
}

function buildUtmUrl(job) {
  const base = job.url || `${SITE_ORIGIN}/lowongan/${job.slug}/`;
  const url = new URL(base);
  url.searchParams.set("utm_source", "threads");
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", "auto_loker");
  return url.toString();
}

const PRESERVE_ACRONYMS = new Set([
  "PT", "CV", "TBK", "BUMN", "IT", "HR", "HRD", "QC", "QA", "PPIC", "CNC", "PLC",
  "B2B", "B2C", "F&B", "SPG", "SPB", "UI", "UX", "SEO", "SEM", "K3", "HSE", "CS",
  "GA", "PR", "R&D", "ERP", "SAP", "SQL", "API", "SMA", "SMK", "D3", "S1", "S2",
  "DKI", "SCBD", "EJIP", "KIIC", "MM2100", "GIIC", "BIC", "CCTV", "HVAC", "PIC",
]);

function normalizeJobTitle(raw, maxLen = 85) {
  const cleaned = cleanText(raw, maxLen);
  if (!cleaned) return "";
  const letters = cleaned.replace(/[^A-Za-z]/g, "");
  const isMostlyUpper =
    letters.length >= 6 &&
    letters.replace(/[^A-Z]/g, "").length / letters.length >= 0.85;
  if (!isMostlyUpper) return cleaned;

  return cleaned
    .toLowerCase()
    .replace(/\b([a-z0-9&]+)\b/gi, (word) => {
      const upper = word.toUpperCase();
      if (PRESERVE_ACRONYMS.has(upper)) {
        return upper === "TBK" ? "Tbk" : upper;
      }
      if (/^(dan|di|ke|dari|untuk|atau|yang)$/i.test(word)) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .replace(/^[a-z]/, (ch) => ch.toUpperCase());
}

function formatSalaryIdr(minVal, maxVal) {
  const min = Number(minVal);
  const max = Number(maxVal);
  const validMin = Number.isFinite(min) && min >= 500_000 ? Math.round(min) : null;
  const validMax = Number.isFinite(max) && max >= 500_000 ? Math.round(max) : null;
  if (!validMin && !validMax) return "";
  const fmt = (n) => `Rp${n.toLocaleString("id-ID")}`;
  if (validMin && validMax && validMin !== validMax) {
    const low = Math.min(validMin, validMax);
    const high = Math.max(validMin, validMax);
    return `${fmt(low)} – ${fmt(high)}/bulan`;
  }
  return `${fmt(validMin || validMax)}/bulan`;
}

function buildMainPostText(job) {
  const title = normalizeJobTitle(job.title, 85);
  const company = cleanText(job.company_name, 80);
  const location = cleanText(job.city || job.location || "Indonesia", 65);
  const education = cleanText(job.education || "SMA/SMK – S1", 55);
  const empType = cleanText(job.employment_type || "Full-time", 35);
  const salaryText = formatSalaryIdr(job.salary_min, job.salary_max);
  const deadlineText = formatDeadlineId(job.deadline);

  const lines = [
    `LOWONGAN KERJA — ${company}`,
    "",
    `Posisi: ${title}`,
    `Lokasi: ${location}`,
    `Pendidikan: ${education}`,
    `Tipe Kerja: ${empType}`,
  ];
  if (salaryText) {
    lines.push(`Gaji: ${salaryText}`);
  }
  if (deadlineText) {
    lines.push(`Batas Lamar: ${deadlineText}`);
  }
  lines.push(
    "",
    "Rekrutmen resmi tanpa pungutan biaya.",
    "Syarat lengkap dan tautan pendaftaran: cek Reply."
  );

  const text = lines.join("\n");
  // Threads limit is 500 characters
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
}

function buildReplyText(job, utmUrl) {
  const company = cleanText(job.company_name, 75);
  const text = [
    `Tautan pendaftaran resmi ${company}:`,
    utmUrl,
  ].join("\n");
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
}

function parseMarkdownFrontmatter(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    meta[kv[1]] = val;
  }
  const fallbackSlug = path.basename(filePath, ".md");
  return {
    slug: meta.slug || fallbackSlug,
    title: meta.title || "",
    excerpt: meta.excerpt || "",
    category: meta.category || "Berita",
    published_at: meta.published_at || "",
    url: `${SITE_ORIGIN}/berita/${meta.slug || fallbackSlug}/`,
  };
}

function loadAddedNewsFromGit() {
  try {
    const out = execSync(
      "git diff-tree --no-commit-id --name-only --diff-filter=A -r HEAD",
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    const files = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("src/content/news/") && s.endsWith(".md"));
    const items = [];
    for (const rel of files) {
      const abs = path.resolve(process.cwd(), rel);
      if (fs.existsSync(abs)) {
        const parsed = parseMarkdownFrontmatter(abs);
        if (parsed && parsed.title) items.push(parsed);
      }
    }
    return items;
  } catch {
    return [];
  }
}

function loadNewsBySlug(slug) {
  const cleanSlug = slug.replace(/\.md$/, "").replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(NEWS_DIR, `${cleanSlug}.md`);
  if (!fs.existsSync(filePath)) return [];
  const parsed = parseMarkdownFrontmatter(filePath);
  return parsed && parsed.title ? [parsed] : [];
}

function loadLatestNewsMarkdown(limit = 1) {
  if (!fs.existsSync(NEWS_DIR)) return [];
  const files = fs
    .readdirSync(NEWS_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseMarkdownFrontmatter(path.join(NEWS_DIR, f)))
    .filter((item) => item && item.title)
    .sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")));
  return files.slice(0, limit);
}

function pickNewsTopicTag(news) {
  const hay = `${news.category || ""} ${news.title || ""} ${news.excerpt || ""}`.toLowerCase();
  if (/\b(umk|ump|gaji|upah|kawasan industri|cikarang|karawang)\b/.test(hay)) return "Info Loker";
  if (/\b(umkm|cuan|usaha|bisnis|ekonomi)\b/.test(hay)) return "Berita Ekonomi";
  if (/\b(pajak|djp|pph|ppn|ptkp)\b/.test(hay)) return "Info Pajak";
  return "Berita Terkini";
}

function buildNewsUtmUrl(news) {
  const url = new URL(news.url || `${SITE_ORIGIN}/berita/${news.slug}/`);
  url.searchParams.set("utm_source", "threads");
  url.searchParams.set("utm_medium", "social");
  url.searchParams.set("utm_campaign", "auto_berita");
  return url.toString();
}

function buildNewsMainPostText(news) {
  const category = cleanText(news.category || "Berita", 25).toUpperCase();
  const title = cleanText(news.title, 130);
  const excerpt = cleanText(news.excerpt, 240);

  const lines = [
    `BERITA ${category} — Info Loker Kita`,
    "",
    title,
  ];
  if (excerpt) {
    lines.push("", excerpt);
  }
  lines.push("", "Baca ulasan lengkap dan rincian datanya: cek Reply.");

  const text = lines.join("\n");
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
}

function buildNewsReplyText(utmUrl) {
  const text = [
    "Baca berita selengkapnya di Info Loker Kita:",
    utmUrl,
  ].join("\n");
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
}

async function postNewsWithReply(news) {
  const mainText = buildNewsMainPostText(news);
  const topicTag = pickNewsTopicTag(news);
  const utmUrl = buildNewsUtmUrl(news);
  const replyText = buildNewsReplyText(utmUrl);

  if (DRY_RUN) {
    console.log("========================================");
    console.log(`[DRY RUN NEWS] Topic Tag: ${topicTag}`);
    console.log("--- POST UTAMA (tanpa link) ---");
    console.log(mainText);
    console.log("--- REPLY PERTAMA (link ber-UTM) ---");
    console.log(replyText);
    console.log("========================================");
    return;
  }

  const mainContainerId = await createThreadsContainer({
    text: mainText,
    topic_tag: topicTag,
  });
  const mainPostId = await publishContainerWithWait(mainContainerId, "news main");
  console.log(`[post-threads] Published news main post ${mainPostId} for ${news.slug}`);

  const replyPostId = await publishReplyRobust(mainPostId, replyText, utmUrl, `news:${news.slug}`);
  console.log(`[post-threads] Published news reply ${replyPostId} with link ${utmUrl}`);
}

async function loadJobsFromQueue() {
  if (!fs.existsSync(QUEUE_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
    return Array.isArray(raw.jobs) ? raw.jobs : [];
  } catch (err) {
    console.warn("[post-threads] Failed to read .threads-queue.json:", err.message);
    return [];
  }
}

async function loadLatestJobsFromSupabase(limit = 2) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    // Try reading .env locally if present
    const envPath = path.resolve(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const envText = fs.readFileSync(envPath, "utf8");
      const urlMatch = envText.match(/^PUBLIC_SUPABASE_URL=(.+)$/m);
      const keyMatch = envText.match(/^PUBLIC_SUPABASE_ANON_KEY=(.+)$/m);
      if (urlMatch && keyMatch) {
        return fetchLatestSupabase(
          urlMatch[1].trim().replace(/^["']|["']$/g, "").replace(/\/+$/, ""),
          keyMatch[1].trim().replace(/^["']|["']$/g, ""),
          limit
        );
      }
    }
    return [];
  }
  return fetchLatestSupabase(SUPABASE_URL, SUPABASE_ANON_KEY, limit);
}

async function fetchLatestSupabase(url, key, limit) {
  const todayWib = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const endpoint =
    `${url}/rest/v1/jobs?select=slug,title,company_name,location,city,province,education,employment_type,salary_min,salary_max,deadline` +
    `&status=eq.published&deadline=gte.${encodeURIComponent(todayWib)}` +
    `&order=published_at.desc&limit=${limit}`;

  const res = await fetch(endpoint, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) {
    throw new Error(`Supabase fetch failed (${res.status})`);
  }
  const rows = await res.json();
  return Array.isArray(rows)
    ? rows.map((r) => ({ ...r, url: `${SITE_ORIGIN}/lowongan/${r.slug}/` }))
    : [];
}

async function createThreadsContainer(params) {
  const body = new URLSearchParams({
    media_type: "TEXT",
    access_token: THREADS_ACCESS_TOKEN,
    ...params,
  });

  const res = await fetch(`${THREADS_API_BASE}/${encodeURIComponent(THREADS_USER_ID)}/threads`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Threads create container failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = JSON.parse(text);
  if (!data.id) {
    throw new Error(`Threads container response missing id: ${text.slice(0, 200)}`);
  }
  return data.id;
}

async function publishThreadsContainer(creationId) {
  const body = new URLSearchParams({
    creation_id: creationId,
    access_token: THREADS_ACCESS_TOKEN,
  });

  const res = await fetch(
    `${THREADS_API_BASE}/${encodeURIComponent(THREADS_USER_ID)}/threads_publish`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    }
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Threads publish failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = JSON.parse(text);
  if (!data.id) {
    throw new Error(`Threads publish response missing id: ${text.slice(0, 200)}`);
  }
  return data.id;
}

async function getThreadsContainerStatus(containerId) {
  const url = new URL(`${THREADS_API_BASE}/${encodeURIComponent(containerId)}`);
  url.searchParams.set("fields", "status,error_message");
  url.searchParams.set("access_token", THREADS_ACCESS_TOKEN);

  const res = await fetch(url.toString(), { method: "GET" });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Threads status check failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return JSON.parse(text);
}

async function waitForContainerReady(containerId, label = "container", maxAttempts = 12, intervalMs = 3000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await sleep(intervalMs);
    try {
      const info = await getThreadsContainerStatus(containerId);
      const status = String(info.status || "").toUpperCase();
      if (status === "FINISHED" || status === "PUBLISHED") {
        return status;
      }
      if (status === "ERROR" || status === "EXPIRED") {
        throw new Error(
          `Threads ${label} container ${containerId} failed (${status}): ${info.error_message || "unknown error"}`
        );
      }
      if (attempt === 1 || attempt % 3 === 0) {
        console.log(`[post-threads] Waiting for ${label} container ${containerId} (status=${status || "UNKNOWN"}, attempt ${attempt}/${maxAttempts})...`);
      }
    } catch (err) {
      if (/failed \((ERROR|EXPIRED)\)/.test(err.message)) {
        throw err;
      }
      console.warn(`[post-threads] Status poll warning for ${label} (${attempt}/${maxAttempts}): ${err.message}`);
    }
  }
  throw new Error(`Threads ${label} container ${containerId} timed out waiting for FINISHED status`);
}

async function publishContainerWithWait(containerId, label = "post") {
  const status = await waitForContainerReady(containerId, label);
  if (status === "PUBLISHED") {
    return containerId;
  }
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await publishThreadsContainer(containerId);
    } catch (err) {
      lastErr = err;
      console.warn(`[post-threads] Publish attempt ${attempt}/3 failed for ${label}: ${err.message}`);
      if (attempt < 3) {
        await sleep(4000);
      }
    }
  }
  throw lastErr;
}

function isPermissionError(err) {
  const msg = String(err?.message || "");
  return /permission|not authorized|threads_manage_replies|"code":\s*(10|190|200)\b/i.test(msg);
}

async function createReplyContainerWithRetry(params, label) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await createThreadsContainer(params);
    } catch (err) {
      lastErr = err;
      if (isPermissionError(err)) {
        throw err;
      }
      console.warn(`[post-threads] Create reply container attempt ${attempt}/3 failed (${label}): ${err.message}`);
      if (attempt < 3) {
        await sleep(5000);
      }
    }
  }
  throw lastErr;
}

async function publishReplyRobust(mainPostId, replyText, utmUrl, label) {
  // Give Meta Threads enough time to index the newly published parent post
  await sleep(6000);
  const parentId = String(mainPostId);

  // Attempt 1: Reply with explicit link_attachment for rich OG preview card
  try {
    const replyContainerId = await createReplyContainerWithRetry(
      {
        text: replyText,
        reply_to_id: parentId,
        link_attachment: utmUrl,
      },
      `${label}:with-link-attachment`
    );
    return await publishContainerWithWait(replyContainerId, `${label} reply`);
  } catch (err) {
    if (isPermissionError(err)) {
      console.error(
        "[post-threads] HINT: Reply ditolak karena izin token. Pastikan token Meta Threads memiliki scope threads_basic, threads_content_publish, dan threads_manage_replies."
      );
      throw err;
    }
    console.warn(
      `[post-threads] Reply with link_attachment failed for ${label} (${err.message}). Retrying plain text reply without link_attachment...`
    );
  }

  // Attempt 2 (Fallback): Plain text reply (URL is already inside replyText)
  await sleep(3000);
  const fallbackContainerId = await createReplyContainerWithRetry(
    {
      text: replyText,
      reply_to_id: parentId,
    },
    `${label}:plain-fallback`
  );
  return await publishContainerWithWait(fallbackContainerId, `${label} reply fallback`);
}

async function postJobWithReply(job) {
  const mainText = buildMainPostText(job);
  const topicTag = pickTopicTag(job);
  const utmUrl = buildUtmUrl(job);
  const replyText = buildReplyText(job, utmUrl);

  if (DRY_RUN) {
    console.log("========================================");
    console.log(`[DRY RUN] Topic Tag: ${topicTag}`);
    console.log("--- POST UTAMA (tanpa link) ---");
    console.log(mainText);
    console.log("--- REPLY PERTAMA (link ber-UTM) ---");
    console.log(replyText);
    console.log("========================================");
    return;
  }

  // 1. Create & publish main post (no link for better organic reach)
  const mainContainerId = await createThreadsContainer({
    text: mainText,
    topic_tag: topicTag,
  });
  const mainPostId = await publishContainerWithWait(mainContainerId, `job:${job.slug} main`);
  console.log(`[post-threads] Published main post ${mainPostId} for ${job.slug}`);

  // 2. Wait for parent indexing, poll status until FINISHED, with fallback without link_attachment
  const replyPostId = await publishReplyRobust(mainPostId, replyText, utmUrl, `job:${job.slug}`);
  console.log(`[post-threads] Published reply ${replyPostId} with link ${utmUrl}`);
}

async function main() {
  const isNewsMode = MODE_NEWS_DIFF || MODE_LATEST_NEWS || Boolean(NEWS_SLUG_ARG);

  if (isNewsMode) {
    let newsList = [];
    if (NEWS_SLUG_ARG && NEWS_SLUG_ARG.toLowerCase() !== "latest") {
      newsList = loadNewsBySlug(NEWS_SLUG_ARG);
    } else if (MODE_LATEST_NEWS || NEWS_SLUG_ARG.toLowerCase() === "latest") {
      newsList = loadLatestNewsMarkdown(1);
    } else {
      newsList = loadAddedNewsFromGit();
    }

    if (newsList.length === 0) {
      console.log("[post-threads] No new news article to post to Threads. Skipping.");
      return;
    }

    if (!DRY_RUN && (!THREADS_USER_ID || !THREADS_ACCESS_TOKEN)) {
      console.log(
        "[post-threads] Skipping live news publish: THREADS_USER_ID or THREADS_ACCESS_TOKEN secret is not configured."
      );
      return;
    }

    const selectedNews = newsList.slice(0, 1);
    console.log(`[post-threads] Processing ${selectedNews.length} news article(s) (dryRun=${DRY_RUN})...`);
    for (const item of selectedNews) {
      try {
        await postNewsWithReply(item);
      } catch (err) {
        console.error(`[post-threads] Failed for news ${item.slug}:`, err.message);
      }
    }
    return;
  }

  let jobs = USE_LATEST ? await loadLatestJobsFromSupabase(MAX_POSTS) : await loadJobsFromQueue();
  if (jobs.length === 0 && DRY_RUN) {
    jobs = await loadLatestJobsFromSupabase(MAX_POSTS);
  }

  if (jobs.length === 0) {
    console.log("[post-threads] No new jobs queued for Threads. Skipping.");
    return;
  }

  if (!DRY_RUN && (!THREADS_USER_ID || !THREADS_ACCESS_TOKEN)) {
    console.log(
      "[post-threads] Skipping live publish: THREADS_USER_ID or THREADS_ACCESS_TOKEN secret is not configured. Run with `--dry-run --latest` locally to generate ready-to-copy drafts."
    );
    return;
  }

  const selected = jobs.slice(0, MAX_POSTS);
  console.log(`[post-threads] Processing ${selected.length} job(s) (dryRun=${DRY_RUN})...`);

  for (let i = 0; i < selected.length; i++) {
    try {
      await postJobWithReply(selected[i]);
      if (!DRY_RUN && i < selected.length - 1) {
        await sleep(5000);
      }
    } catch (err) {
      console.error(`[post-threads] Failed for ${selected[i].slug}:`, err.message);
    }
  }
}

main().catch((err) => {
  console.error("[post-threads] Fatal error:", err);
  process.exit(1);
});
