import { getAllMergedNews, isIndexableNewsArticle } from "../lib/news";
import { SITE_URL, getNewsDetailPath, toIsoOrUndefined } from "../lib/seo";

export const prerender = true;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const nowMs = Date.now();
  const windowMs = 48 * 60 * 60 * 1000; // Standar Google News Sitemap: 48 jam terakhir

  let articles: Awaited<ReturnType<typeof getAllMergedNews>>;
  try {
    articles = (await getAllMergedNews(true)).filter(isIndexableNewsArticle);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Gagal mengambil data untuk news-sitemap:", message);
    return new Response("Gagal membuat news sitemap", { status: 500 });
  }

  const recentArticles = articles
    .filter((item) => {
      const iso = toIsoOrUndefined(item.published_at || item.updated_at);
      if (!iso) return false;
      const pubMs = Date.parse(iso);
      return !Number.isNaN(pubMs) && nowMs - pubMs <= windowMs && pubMs <= nowMs + 60_000;
    })
    .slice(0, 1000);

  const entries = recentArticles
    .map((item) => {
      const loc = `${SITE_URL}${getNewsDetailPath(item.slug)}`;
      const pubDate = toIsoOrUndefined(item.published_at || item.updated_at) || new Date().toISOString();
      return [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        "    <news:news>",
        "      <news:publication>",
        "        <news:name>Info Loker Kita</news:name>",
        "        <news:language>id</news:language>",
        "      </news:publication>",
        `      <news:publication_date>${escapeXml(pubDate)}</news:publication_date>`,
        `      <news:title>${escapeXml(item.title)}</news:title>`,
        "    </news:news>",
        "  </url>",
      ].join("\n");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${entries}
</urlset>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}
