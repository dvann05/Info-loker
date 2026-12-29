#!/usr/bin/env node
/**
 * Notify Google Indexing API for JobPosting (/lowongan/) URLs.
 * Zero external dependencies — uses Node.js built-in `node:crypto` (RS256 JWT) & `fetch`.
 *
 * Official Google policy: Indexing API is strictly for pages with JobPosting or BroadcastEvent
 * structured data. This script enforces the `/lowongan/` path prefix on `infolokerkita.web.id`.
 *
 * Usage:
 *   # Automatic mode (reads `.indexing-queue.json` written by tools/sync-karirhub.mjs):
 *   GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON='...' node tools/notify-google-indexing.mjs
 *
 *   # Manual / single URL test:
 *   node tools/notify-google-indexing.mjs --url https://infolokerkita.web.id/lowongan/slug-anda/ --type URL_UPDATED --dry-run
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SITE_ORIGIN = "https://infolokerkita.web.id";
const QUEUE_FILE = path.resolve(process.cwd(), ".indexing-queue.json");
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const INDEXING_ENDPOINT = "https://indexing.googleapis.com/v3/urlNotifications:publish";
const INDEXING_SCOPE = "https://www.googleapis.com/auth/indexing";
const MAX_PER_RUN = Math.max(1, Math.min(180, Number(process.env.GOOGLE_INDEXING_MAX || "50")));
const DRY_RUN = process.argv.includes("--dry-run");

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function isValidJobUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.origin === SITE_ORIGIN &&
      parsed.pathname.startsWith("/lowongan/") &&
      parsed.pathname !== "/lowongan/" &&
      !parsed.pathname.startsWith("/lowongan/detail") &&
      !parsed.pathname.startsWith("/lowongan/page/") &&
      !parsed.pathname.startsWith("/lowongan/kategori/") &&
      !parsed.pathname.startsWith("/lowongan/kota/")
    );
  } catch {
    return false;
  }
}

function parseServiceAccount(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  let jsonText = trimmed;
  if (!trimmed.startsWith("{")) {
    try {
      jsonText = Buffer.from(trimmed, "base64").toString("utf8");
    } catch {
      throw new Error("GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON is neither valid JSON nor base64.");
    }
  }
  const parsed = JSON.parse(jsonText);
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("Service account JSON missing required client_email or private_key.");
  }
  return {
    clientEmail: String(parsed.client_email),
    privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
  };
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function createSignedJwt(clientEmail, privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: INDEXING_SCOPE,
      aud: TOKEN_ENDPOINT,
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  return `${unsigned}.${signature}`;
}

async function getAccessToken(serviceAccount) {
  const assertion = createSignedJwt(serviceAccount.clientEmail, serviceAccount.privateKey);
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = JSON.parse(text);
  if (!data.access_token) {
    throw new Error("OAuth response did not include access_token.");
  }
  return data.access_token;
}

async function publishNotification(accessToken, url, type) {
  const res = await fetch(INDEXING_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url, type }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 240)}`);
  }
  return JSON.parse(text);
}

function loadTasks() {
  const cliUrl = getArgValue("--url");
  if (cliUrl) {
    const cliType = (getArgValue("--type") || "URL_UPDATED").toUpperCase();
    if (cliType !== "URL_UPDATED" && cliType !== "URL_DELETED") {
      throw new Error(`Invalid --type "${cliType}". Use URL_UPDATED or URL_DELETED.`);
    }
    return [{ url: cliUrl, type: cliType }];
  }

  if (!fs.existsSync(QUEUE_FILE)) {
    return [];
  }

  const raw = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
  const tasks = [];
  const seen = new Set();

  for (const url of Array.isArray(raw.updated) ? raw.updated : []) {
    if (!seen.has(`U:${url}`)) {
      seen.add(`U:${url}`);
      tasks.push({ url, type: "URL_UPDATED" });
    }
  }
  for (const url of Array.isArray(raw.deleted) ? raw.deleted : []) {
    if (!seen.has(`D:${url}`)) {
      seen.add(`D:${url}`);
      tasks.push({ url, type: "URL_DELETED" });
    }
  }
  return tasks;
}

async function main() {
  const allTasks = loadTasks();
  const validTasks = allTasks.filter((t) => isValidJobUrl(t.url)).slice(0, MAX_PER_RUN);

  if (validTasks.length === 0) {
    console.log("[google-indexing] No valid JobPosting (/lowongan/) URLs queued. Skipping.");
    return;
  }

  if (DRY_RUN) {
    console.log(`[google-indexing] [DRY RUN] Would publish ${validTasks.length} notification(s):`);
    for (const t of validTasks) {
      console.log(`  - ${t.type}: ${t.url}`);
    }
    return;
  }

  const serviceAccount = parseServiceAccount(process.env.GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON);
  if (!serviceAccount) {
    console.log(
      `[google-indexing] Skipping ${validTasks.length} queued JobPosting URL(s): GOOGLE_INDEXING_SERVICE_ACCOUNT_JSON secret is not configured.`
    );
    return;
  }

  console.log(
    `[google-indexing] Authenticating as ${serviceAccount.clientEmail} for ${validTasks.length} JobPosting URL(s)...`
  );
  const accessToken = await getAccessToken(serviceAccount);

  let okCount = 0;
  let failCount = 0;

  for (const task of validTasks) {
    try {
      await publishNotification(accessToken, task.url, task.type);
      okCount++;
      console.log(`  ✓ ${task.type}: ${task.url}`);
    } catch (err) {
      failCount++;
      console.warn(`  ✗ ${task.type} failed for ${task.url}: ${err.message}`);
    }
  }

  console.log(`[google-indexing] Completed: ${okCount} succeeded, ${failCount} failed.`);

  if (!getArgValue("--url") && fs.existsSync(QUEUE_FILE)) {
    try {
      fs.unlinkSync(QUEUE_FILE);
    } catch {}
  }
}

main().catch((err) => {
  console.error("[google-indexing] Error:", err.message);
  process.exit(1);
});
