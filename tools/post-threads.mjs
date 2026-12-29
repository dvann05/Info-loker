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

const SITE_ORIGIN = "https://infolokerkita.web.id";
const THREADS_API_BASE = "https://graph.threads.net/v1.0";
const QUEUE_FILE = path.resolve(process.cwd(), ".threads-queue.json");

const DRY_RUN = process.argv.includes("--dry-run");
const USE_LATEST = process.argv.includes("--latest");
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

function buildMainPostText(job) {
  const title = cleanText(job.title, 75);
  const company = cleanText(job.company_name, 75);
  const location = cleanText(job.city || job.location || "Indonesia", 60);
  const education = cleanText(job.education || "SMA/SMK – S1", 45);
  const empType = cleanText(job.employment_type || "Full Time", 35);
  const deadlineText = formatDeadlineId(job.deadline);

  const lines = [
    `Info loker resmi terbaru: ${company} sedang buka posisi ${title}.`,
    "",
    `Penempatan: ${location}`,
    `Pendidikan: ${education}`,
    `Tipe kerja: ${empType}`,
  ];
  if (deadlineText) {
    lines.push(`Batas lamar: ${deadlineText}`);
  }
  lines.push(
    "",
    "Rekrutmen resmi gratis (tanpa pungutan biaya). Syarat lengkap & link daftar aku taruh di kolom balas ya 👇",
    "",
    "Lagi incar loker PT di daerah mana nih? Tulis di balas biar kubantu pantau."
  );

  const text = lines.join("\n");
  // Threads limit is 500 characters
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
}

function buildReplyText(job, utmUrl) {
  const company = cleanText(job.company_name, 65);
  const text = [
    `Syarat lengkap & tautan lamar resmi ${company} bisa langsung cek di Info Loker Kita:`,
    utmUrl,
    "",
    "Tips: siapkan CV PDF terbaru & pastikan melamar lewat kanal resmi perusahaan/Karirhub Kemnaker.",
  ].join("\n");
  return text.length <= 495 ? text : `${text.slice(0, 492).trimEnd()}…`;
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
    `${url}/rest/v1/jobs?select=slug,title,company_name,location,city,province,education,employment_type,deadline` +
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
  await sleep(3000);
  const mainPostId = await publishThreadsContainer(mainContainerId);
  console.log(`[post-threads] Published main post ${mainPostId} for ${job.slug}`);

  // 2. Wait briefly then reply with UTM link attachment
  await sleep(4000);
  const replyContainerId = await createThreadsContainer({
    text: replyText,
    reply_to_id: mainPostId,
    link_attachment: utmUrl,
  });
  await sleep(3000);
  const replyPostId = await publishThreadsContainer(replyContainerId);
  console.log(`[post-threads] Published reply ${replyPostId} with link ${utmUrl}`);
}

async function main() {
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
