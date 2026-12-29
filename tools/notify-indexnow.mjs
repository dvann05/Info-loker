#!/usr/bin/env node
/**
 * Notify IndexNow (Bing, Yandex, DuckDuckGo, Naver, Seznam, Yep) for newly published
 * or updated news articles (/berita/) and job listings (/lowongan/).
 * Zero external dependencies — uses Node.js native `fetch` and `child_process`.
 *
 * Usage:
 *   node tools/notify-indexnow.mjs
 *   node tools/notify-indexnow.mjs --dry-run
 *   node tools/notify-indexnow.mjs --url https://infolokerkita.web.id/berita/slug-anda/
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SITE_HOST = "infolokerkita.web.id";
const SITE_ORIGIN = `https://${SITE_HOST}`;
const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || "4f8e2c91a6b34d7091e5c82f3a6d4b19").trim();
const KEY_LOCATION = `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`;
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const QUEUE_FILE = path.resolve(process.cwd(), ".indexing-queue.json");
const DRY_RUN = process.argv.includes("--dry-run");

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function collectChangedNewsUrls() {
  const urls = [];
  try {
    const out = execSync("git diff-tree --no-commit-id --name-only -r HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    for (const line of out.split(/\r?\n/)) {
      const m = line.trim().match(/^src\/content\/news\/([^/]+)\.md$/);
      if (m) {
        urls.push(`${SITE_ORIGIN}/berita/${m[1]}/`);
      }
    }
  } catch {
    // Ignore if git history is unavailable
  }
  return urls;
}

function collectQueuedJobUrls() {
  if (!fs.existsSync(QUEUE_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
    return [
      ...(Array.isArray(raw.updated) ? raw.updated : []),
      ...(Array.isArray(raw.deleted) ? raw.deleted : []),
    ];
  } catch {
    return [];
  }
}

function buildUrlList() {
  const cliUrl = getArgValue("--url");
  if (cliUrl) {
    return [cliUrl];
  }

  const newsUrls = collectChangedNewsUrls();
  const jobUrls = collectQueuedJobUrls();
  const urls = new Set([...newsUrls, ...jobUrls]);

  if (newsUrls.length > 0) {
    urls.add(`${SITE_ORIGIN}/`);
    urls.add(`${SITE_ORIGIN}/berita/`);
  }
  if (jobUrls.length > 0) {
    urls.add(`${SITE_ORIGIN}/`);
    urls.add(`${SITE_ORIGIN}/lowongan/`);
  }

  return Array.from(urls).filter((u) => {
    try {
      return new URL(u).origin === SITE_ORIGIN;
    } catch {
      return false;
    }
  });
}

async function main() {
  const urlList = buildUrlList();
  if (urlList.length === 0) {
    console.log("[indexnow] No new or updated berita/lowongan URLs detected. Skipping.");
    return;
  }

  if (DRY_RUN) {
    console.log(`[indexnow] [DRY RUN] Would submit ${urlList.length} URL(s) to IndexNow:`);
    for (const u of urlList) console.log(`  - ${u}`);
    return;
  }

  const payload = {
    host: SITE_HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  };

  console.log(`[indexnow] Submitting ${urlList.length} URL(s) to ${INDEXNOW_ENDPOINT}...`);
  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });

  if (res.ok || res.status === 202) {
    console.log(`[indexnow] Accepted (HTTP ${res.status}):`);
    for (const u of urlList) console.log(`  ✓ ${u}`);
  } else {
    const body = await res.text();
    throw new Error(`IndexNow failed (HTTP ${res.status}): ${body.slice(0, 240)}`);
  }
}

main().catch((err) => {
  console.error("[indexnow] Error:", err.message);
  process.exit(1);
});
