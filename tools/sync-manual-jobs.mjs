#!/usr/bin/env node
/**
 * Sync curated manual job listings from `data/manual-jobs.json` into Supabase `jobs` table.
 * Merges newly inserted jobs into `.indexing-queue.json` and `.threads-queue.json`
 * so Google Indexing API, IndexNow, and Threads auto-post pick them up automatically.
 *
 * Usage:
 *   node tools/sync-manual-jobs.mjs --dry-run
 *   PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node tools/sync-manual-jobs.mjs
 */

import fs from "node:fs";
import path from "node:path";

const SITE_ORIGIN = "https://infolokerkita.web.id";
const MANUAL_JOBS_FILE = path.resolve(process.cwd(), "data/manual-jobs.json");
const INDEXING_QUEUE_FILE = path.resolve(process.cwd(), ".indexing-queue.json");
const THREADS_QUEUE_FILE = path.resolve(process.cwd(), ".threads-queue.json");
const DRY_RUN = process.argv.includes("--dry-run");

const SUPABASE_URL = (process.env.PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

function loadManualJobs() {
  if (!fs.existsSync(MANUAL_JOBS_FILE)) return [];
  const raw = JSON.parse(fs.readFileSync(MANUAL_JOBS_FILE, "utf8"));
  if (!Array.isArray(raw)) {
    throw new Error("data/manual-jobs.json must be a JSON array.");
  }
  return raw;
}

function validateJob(job, idx) {
  const required = ["slug", "title", "company_name", "location", "apply_url", "published_at", "deadline"];
  for (const field of required) {
    if (!job || typeof job[field] !== "string" || !job[field].trim()) {
      throw new Error(`Invalid manual job at index ${idx}: missing required field "${field}"`);
    }
  }
  return {
    slug: job.slug.trim(),
    title: job.title.trim(),
    company_name: job.company_name.trim(),
    company_logo: job.company_logo || null,
    location: job.location.trim(),
    province: job.province || null,
    city: job.city || null,
    district: job.district || null,
    employment_type: job.employment_type || "Full-time",
    education: job.education || null,
    experience: job.experience || null,
    salary_min: typeof job.salary_min === "number" ? job.salary_min : null,
    salary_max: typeof job.salary_max === "number" ? job.salary_max : null,
    description: typeof job.description === "string" ? job.description.trim() : "",
    requirements: Array.isArray(job.requirements) && job.requirements.length > 0 ? job.requirements : null,
    benefits: job.benefits || null,
    source_url: (job.source_url || job.apply_url).trim(),
    apply_url: job.apply_url.trim(),
    published_at: job.published_at.trim(),
    deadline: job.deadline.trim(),
    status: job.status || "published",
    updated_at: new Date().toISOString(),
  };
}

async function fetchExistingSlugs(slugs) {
  const existing = new Set();
  if (slugs.length === 0) return existing;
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

function mergeIndexingQueue(newSlugs) {
  if (newSlugs.length === 0) return;
  let existing = { updated: [], deleted: [] };
  if (fs.existsSync(INDEXING_QUEUE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(INDEXING_QUEUE_FILE, "utf8"));
      existing = {
        updated: Array.isArray(parsed.updated) ? parsed.updated : [],
        deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
      };
    } catch {
      // ignore malformed queue
    }
  }
  const newUrls = newSlugs.map((slug) => `${SITE_ORIGIN}/lowongan/${slug}/`);
  const mergedUpdated = Array.from(new Set([...newUrls, ...existing.updated]));
  fs.writeFileSync(
    INDEXING_QUEUE_FILE,
    JSON.stringify(
      {
        updated: mergedUpdated,
        deleted: existing.deleted,
        generatedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
  console.log(
    `[sync-manual-jobs] Queued ${newUrls.length} new manual job URL(s) in .indexing-queue.json.`
  );
}

function mergeThreadsQueue(newRows) {
  if (newRows.length === 0) return;
  let existingJobs = [];
  if (fs.existsSync(THREADS_QUEUE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(THREADS_QUEUE_FILE, "utf8"));
      existingJobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
    } catch {
      // ignore malformed queue
    }
  }
  const mappedNew = newRows.map((row) => ({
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
  const seen = new Set(mappedNew.map((j) => j.slug));
  const merged = [...mappedNew, ...existingJobs.filter((j) => j?.slug && !seen.has(j.slug))];
  fs.writeFileSync(
    THREADS_QUEUE_FILE,
    JSON.stringify({ jobs: merged, generatedAt: new Date().toISOString() }, null, 2)
  );
  console.log(
    `[sync-manual-jobs] Queued ${mappedNew.length} new manual job(s) in .threads-queue.json.`
  );
}

async function main() {
  const rawJobs = loadManualJobs();
  if (rawJobs.length === 0) {
    console.log("[sync-manual-jobs] No manual jobs found in data/manual-jobs.json.");
    return;
  }

  const todayWib = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  const validated = rawJobs.map(validateJob);
  const activeJobs = validated.filter(
    (job) => job.status === "published" && job.deadline >= todayWib
  );

  if (activeJobs.length === 0) {
    console.log(`[sync-manual-jobs] No active manual jobs (deadline >= ${todayWib}).`);
    return;
  }

  if (DRY_RUN) {
    console.log(`[sync-manual-jobs] [DRY RUN] Validated ${activeJobs.length} active manual job(s):`);
    for (const job of activeJobs) {
      console.log(`  - ${job.title} | ${job.company_name} | ${job.location} | deadline ${job.deadline} | /lowongan/${job.slug}/`);
    }
    return;
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.log(
      "[sync-manual-jobs] Skipping sync: PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set."
    );
    return;
  }

  const existingSlugs = await fetchExistingSlugs(activeJobs.map((j) => j.slug));
  const newlyAdded = activeJobs.filter((j) => !existingSlugs.has(j.slug));

  const saved = await upsertJobs(activeJobs);
  console.log(
    `[sync-manual-jobs] Upserted ${saved} active manual job(s) to Supabase (${newlyAdded.length} newly added).`
  );

  if (newlyAdded.length > 0) {
    mergeIndexingQueue(newlyAdded.map((j) => j.slug));
    mergeThreadsQueue(newlyAdded);
  }
}

main().catch((err) => {
  console.error("[sync-manual-jobs] Fatal error:", err);
  process.exit(1);
});
