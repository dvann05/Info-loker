import { getAllMergedNews } from "../lib/news";
import { JOB_CATEGORIES, fetchAllActiveJobs, groupJobsByCity } from "../lib/job-taxonomies";
import {
  SITE_URL,
  getJobDetailPath,
  getNewsDetailPath,
  toIsoOrUndefined,
} from "../lib/seo";

export const prerender = true;

interface SitemapRow {
  slug: string | null;
  published_at: string | null;
  updated_at: string | null;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function latestIso(dates: Array<string | null | undefined>, fallback: string): string {
  let latestMs = 0;
  for (const d of dates) {
    if (!d) continue;
    const ms = Date.parse(d);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
    }
  }
  return latestMs > 0 ? new Date(latestMs).toISOString() : fallback;
}

export async function GET() {
  const buildNowIso = new Date().toISOString();

  let validJobs: Awaited<ReturnType<typeof fetchAllActiveJobs>>;
  let validNews: Array<SitemapRow & { slug: string }>;

  try {
    // Filter disinkronkan persis dengan src/pages/lowongan/[slug].astro agar tidak ada URL 404 di sitemap
    validJobs = await fetchAllActiveJobs();

    validNews = (await getAllMergedNews()).map((item) => ({
      slug: item.slug,
      published_at: item.published_at,
      updated_at: item.updated_at,
    }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Gagal mengambil data untuk sitemap:", message);
    return new Response("Gagal membuat sitemap", { status: 500 });
  }

  const cityBuckets = groupJobsByCity(validJobs, 3);
  const categoryUrls = JOB_CATEGORIES.map((cat) => ({
    loc: `${SITE_URL}/lowongan/kategori/${cat.slug}/`,
    priority: "0.8",
    lastmod: latestIso(
      validJobs.map((j) => j.updated_at || j.published_at),
      buildNowIso
    ),
  }));
  const cityUrls = cityBuckets.map((city) => ({
    loc: `${SITE_URL}/lowongan/kota/${city.slug}/`,
    priority: "0.8",
    lastmod: latestIso(
      city.jobs.map((j) => j.updated_at || j.published_at),
      buildNowIso
    ),
  }));

  const latestJobMod = latestIso(
    validJobs.map((j) => j.updated_at || j.published_at),
    buildNowIso
  );
  const latestNewsMod = latestIso(
    validNews.map((n) => n.updated_at || n.published_at),
    buildNowIso
  );
  const latestSiteMod = latestIso([latestJobMod, latestNewsMod], buildNowIso);

  const totalJobPages = Math.max(1, Math.ceil(validJobs.length / 18));
  const totalNewsPages = Math.max(1, Math.ceil(validNews.length / 12));

  const jobPaginationUrls = Array.from({ length: Math.max(0, totalJobPages - 1) }, (_, idx) => ({
    loc: `${SITE_URL}/lowongan/page/${idx + 2}/`,
    priority: "0.6",
    lastmod: latestJobMod,
  }));

  const newsPaginationUrls = Array.from({ length: Math.max(0, totalNewsPages - 1) }, (_, idx) => ({
    loc: `${SITE_URL}/berita/page/${idx + 2}/`,
    priority: "0.6",
    lastmod: latestNewsMod,
  }));

  const urls: Array<{ loc: string; priority: string; lastmod?: string }> = [
    {
      loc: `${SITE_URL}/`,
      priority: "1.0",
      lastmod: latestSiteMod,
    },
    {
      loc: `${SITE_URL}/tentang/`,
      priority: "0.5",
      lastmod: latestSiteMod,
    },
    {
      loc: `${SITE_URL}/kebijakan-privasi/`,
      priority: "0.4",
      lastmod: latestSiteMod,
    },
    {
      loc: `${SITE_URL}/disclaimer/`,
      priority: "0.4",
      lastmod: latestSiteMod,
    },
    {
      loc: `${SITE_URL}/kontak/`,
      priority: "0.5",
      lastmod: latestSiteMod,
    },
    {
      loc: `${SITE_URL}/lowongan/`,
      priority: "0.9",
      lastmod: latestJobMod,
    },
    ...categoryUrls,
    ...cityUrls,
    ...jobPaginationUrls,
    {
      loc: `${SITE_URL}/berita/`,
      priority: "0.9",
      lastmod: latestNewsMod,
    },
    ...newsPaginationUrls,
    ...validJobs.map((job) => ({
      loc: `${SITE_URL}${getJobDetailPath(job.slug)}`,
      priority: "0.8",
      lastmod: toIsoOrUndefined(job.updated_at || job.published_at),
    })),
    ...validNews.map((article) => ({
      loc: `${SITE_URL}${getNewsDetailPath(article.slug)}`,
      priority: "0.7",
      lastmod: toIsoOrUndefined(article.updated_at || article.published_at),
    })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map((url) => {
    const lines = [
      "  <url>",
      `    <loc>${escapeXml(url.loc)}</loc>`,
    ];
    if (url.lastmod) {
      lines.push(`    <lastmod>${escapeXml(url.lastmod)}</lastmod>`);
    }
    lines.push(`    <priority>${url.priority}</priority>`);
    lines.push("  </url>");
    return lines.join("\n");
  })
  .join("\n")}
</urlset>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}
