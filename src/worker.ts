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
  "image-service-cdn.seek.com.au",
  "karirhub.kemnaker.go.id",
]);

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_CACHE_CONTROL = "public, max-age=604800, immutable";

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
