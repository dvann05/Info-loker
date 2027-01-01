import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";

interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHAT_ID: string;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const ALLOWED_LOGO_HOSTS = new Set([
  "kemnaker-assets.oss-accelerate.aliyuncs.com",
  "karirhub.kemnaker.go.id",
  "api-wlkp.kemnaker.go.id",
  "wlkp-assets.kemnaker.go.id",
]);

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_CACHE_CONTROL = "public, max-age=604800, immutable";
const OG_CACHE_CONTROL = "public, max-age=604800, immutable";

let resvgInitPromise: Promise<void> | null = null;
let ogFontsPromise: Promise<Uint8Array[]> | null = null;

function ensureResvgReady(): Promise<void> {
  if (!resvgInitPromise) {
    resvgInitPromise = initWasm(resvgWasm).catch((err) => {
      resvgInitPromise = null;
      throw err;
    });
  }
  return resvgInitPromise;
}

function loadOgFonts(env: Env): Promise<Uint8Array[]> {
  if (!ogFontsPromise) {
    ogFontsPromise = Promise.all([
      env.ASSETS.fetch(new Request("https://infolokerkita.web.id/fonts/og-sans-regular.ttf")),
      env.ASSETS.fetch(new Request("https://infolokerkita.web.id/fonts/og-sans-bold.ttf")),
    ])
      .then(async ([regRes, boldRes]) => {
        if (!regRes.ok || !boldRes.ok) {
          throw new Error("Failed to load OG fonts from ASSETS");
        }
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        return [new Uint8Array(regBuf), new Uint8Array(boldBuf)];
      })
      .catch((err) => {
        ogFontsPromise = null;
        throw err;
      });
  }
  return ogFontsPromise;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        current = word;
      } else if (lines.length >= maxLines) {
        break;
      } else {
        current = word;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const consumed = lines.join(" ").length;
    if (consumed < text.replace(/\s+/g, " ").trim().length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] =
        last.length >= maxCharsPerLine - 1
          ? `${last.slice(0, Math.max(0, maxCharsPerLine - 2)).trimEnd()}…`
          : `${last}…`;
    }
  }
  return lines;
}

function buildJobOgSvg(title: string, company: string, location: string, jobType: string): string {
  const titleLines = wrapLines(title || "Lowongan Kerja Terbaru", 30, 2);
  const companyLine = wrapLines(company || "Info Loker Kita", 42, 1)[0] || "Info Loker Kita";
  const locationLine = wrapLines(location || "Indonesia", 34, 1)[0] || "Indonesia";
  const typeLine = wrapLines(jobType || "Full-time", 22, 1)[0] || "Full-time";

  const titleStartY = titleLines.length === 1 ? 255 : 230;
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="72" y="${titleStartY + idx * 66}" font-family="Plus Jakarta Sans" font-weight="700" font-size="52" fill="#0f172a">${escapeXml(line)}</text>`
    )
    .join("");

  const companyY = titleLines.length === 1 ? 320 : 356;
  const pillsY = companyY + 54;
  const locPillWidth = Math.min(580, Math.max(200, locationLine.length * 13 + 74));
  const typePillX = 72 + locPillWidth + 18;
  const typePillWidth = Math.min(340, Math.max(150, typeLine.length * 13 + 56));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#ffffff"/>
  <rect x="0" y="0" width="1200" height="12" fill="#0d5bbd"/>
  <rect x="72" y="54" width="44" height="44" rx="10" fill="#0d5bbd"/>
  <text x="94" y="84" text-anchor="middle" font-family="Plus Jakarta Sans" font-weight="700" font-size="22" fill="#ffffff">IL</text>
  <text x="130" y="84" font-family="Plus Jakarta Sans" font-weight="700" font-size="26" fill="#0f172a">Info Loker Kita</text>
  <rect x="854" y="54" width="274" height="44" rx="22" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="1.5"/>
  <text x="991" y="83" text-anchor="middle" font-family="Plus Jakarta Sans" font-weight="700" font-size="18" fill="#047857">SUMBER RESMI • GRATIS</text>
  <line x1="72" y1="126" x2="1128" y2="126" stroke="#e2e8f0" stroke-width="1.5"/>
  <text x="72" y="168" font-family="Plus Jakarta Sans" font-weight="700" font-size="20" fill="#0d5bbd">LOWONGAN KERJA TERVERIFIKASI</text>
  ${titleSvg}
  <text x="72" y="${companyY}" font-family="Plus Jakarta Sans" font-weight="700" font-size="30" fill="#0d5bbd">${escapeXml(companyLine)}</text>
  <rect x="72" y="${pillsY}" width="${locPillWidth}" height="48" rx="10" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="96" y="${pillsY + 31}" font-family="Plus Jakarta Sans" font-weight="400" font-size="21" fill="#334155">Lokasi: ${escapeXml(locationLine)}</text>
  <rect x="${typePillX}" y="${pillsY}" width="${typePillWidth}" height="48" rx="10" fill="#eff6ff" stroke="#bfdbfe" stroke-width="1.5"/>
  <text x="${typePillX + 24}" y="${pillsY + 31}" font-family="Plus Jakarta Sans" font-weight="700" font-size="21" fill="#0d5bbd">${escapeXml(typeLine)}</text>
  <line x1="72" y1="536" x2="1128" y2="536" stroke="#e2e8f0" stroke-width="1.5"/>
  <text x="72" y="582" font-family="Plus Jakarta Sans" font-weight="700" font-size="22" fill="#0f172a">infolokerkita.web.id</text>
  <text x="1128" y="582" text-anchor="end" font-family="Plus Jakarta Sans" font-weight="400" font-size="21" fill="#475569">Cek syarat lengkap &amp; link daftar resmi</text>
</svg>`;
}

async function handleDynamicOg(
  request: Request,
  url: URL,
  env: Env,
  ctx?: WorkerExecutionContext
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const title = (url.searchParams.get("title") || "Lowongan Kerja Terbaru").trim().slice(0, 100);
  const company = (url.searchParams.get("company") || "Info Loker Kita").trim().slice(0, 80);
  const location = (url.searchParams.get("location") || "Indonesia").trim().slice(0, 60);
  const jobType = (url.searchParams.get("type") || "Full-time").trim().slice(0, 35);

  const edgeCache = (caches as unknown as { default?: Cache }).default;
  const normalizedKey = new URL("https://infolokerkita.web.id/api/og");
  normalizedKey.searchParams.set("title", title);
  normalizedKey.searchParams.set("company", company);
  normalizedKey.searchParams.set("location", location);
  normalizedKey.searchParams.set("type", jobType);
  const cacheKey = new Request(normalizedKey.href, { method: "GET" });

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      return request.method === "HEAD"
        ? new Response(null, { status: cached.status, headers: cached.headers })
        : cached;
    }
  }

  try {
    const [, fontBuffers] = await Promise.all([ensureResvgReady(), loadOgFonts(env)]);
    const svg = buildJobOgSvg(title, company, location, jobType);
    const resvg = new Resvg(svg, {
      fitTo: { mode: "width", value: 1200 },
      font: {
        fontBuffers,
        defaultFontFamily: "Plus Jakarta Sans",
      },
    });
    const pngData = resvg.render().asPng();
    const body = new Uint8Array(pngData).buffer;

    const headers = new Headers({
      "Content-Type": "image/png",
      "Cache-Control": OG_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    });

    const response = new Response(body, { status: 200, headers });
    if (edgeCache && ctx) {
      ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
    }

    return request.method === "HEAD"
      ? new Response(null, { status: 200, headers })
      : response;
  } catch {
    return env.ASSETS.fetch(new Request("https://infolokerkita.web.id/og-image.png"));
  }
}

async function handleLogoProxy(
  request: Request,
  url: URL,
  ctx?: WorkerExecutionContext
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawTarget = (url.searchParams.get("u") || "").trim();
  if (!rawTarget) {
    return new Response("Missing u parameter", { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(rawTarget);
  } catch {
    return new Response("Invalid URL", { status: 400 });
  }

  if (target.protocol !== "https:" || !ALLOWED_LOGO_HOSTS.has(target.hostname)) {
    return new Response("Forbidden host", { status: 403 });
  }

  const edgeCache = (caches as unknown as { default?: Cache }).default;
  const cacheKey = new Request(
    `https://infolokerkita.web.id/api/logo?u=${encodeURIComponent(target.href)}`,
    { method: "GET" }
  );

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      return request.method === "HEAD"
        ? new Response(null, { status: cached.status, headers: cached.headers })
        : cached;
    }
  }

  try {
    const upstream = await fetch(target.href, {
      method: "GET",
      redirect: "follow",
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
      },
    });

    if (!upstream.ok) {
      return new Response("Logo not found", {
        status: 404,
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    }

    const contentType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) {
      return new Response("Invalid image type", {
        status: 404,
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    }

    const contentLength = Number(upstream.headers.get("content-length") || "0");
    if (contentLength > MAX_LOGO_BYTES) {
      return new Response("Image too large", { status: 413 });
    }

    const body = await upstream.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_LOGO_BYTES) {
      return new Response("Invalid image size", { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": contentType,
      "Cache-Control": LOGO_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    });

    const response = new Response(body, { status: 200, headers });

    if (edgeCache && ctx) {
      ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
    }

    return request.method === "HEAD"
      ? new Response(null, { status: 200, headers })
      : response;
  } catch {
    return new Response("Upstream fetch failed", { status: 502 });
  }
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: WorkerExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/logo") {
      return handleLogoProxy(request, url, ctx);
    }

    if (url.pathname === "/api/og") {
      return handleDynamicOg(request, url, env, ctx);
    }

    if (url.pathname !== "/api/visit") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", {
        status: 405
      });
    }

    if (request.headers.get("Origin") !== "https://infolokerkita.web.id") {
      return new Response("Forbidden", {
        status: 403
      });
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
      return new Response("Configuration missing", {
        status: 500
      });
    }

    try {
      const data = await request.json() as {
        path?: string;
        referrer?: string;
        device?: string;
      };

      const path = (data.path || "/")
        .split("?")[0]
        .split("#")[0]
        .slice(0, 150);

      let referrer = "Langsung";

      try {
        if (data.referrer) {
          referrer = new URL(data.referrer).hostname;
        }
      } catch {}

      const device = ["Mobile", "Tablet", "Desktop"]
        .includes(data.device || "")
        ? data.device!
        : "Tidak diketahui";

      const time = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "long",
        timeStyle: "medium"
      }).format(new Date());

      const escape = (value: string) =>
        value.replace(/[&<>"']/g, (char) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
          })[char] || char
        );

      const message = [
        "🔔 <b>Pengunjung Baru InfoLokerKita</b>",
        "",
        `📄 Halaman: <code>${escape(path)}</code>`,
        `🌐 Sumber: ${escape(referrer)}`,
        `📱 Perangkat: ${escape(device)}`,
        `🕒 Waktu: ${escape(time)}`,
        "",
        "Website: infolokerkita.web.id"
      ].join("\n");

      const response = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            chat_id: env.TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: "HTML"
          })
        }
      );

      if (!response.ok) {
        return new Response("Telegram failed", {
          status: 502
        });
      }

      return new Response("OK");

    } catch {
      return new Response("Invalid request", {
        status: 400
      });
    }
  }
};
