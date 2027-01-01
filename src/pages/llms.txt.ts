import { supabase } from "../lib/supabase";
import { getAllMergedNews, isIndexableNewsArticle } from "../lib/news";
import { JOB_CATEGORIES, fetchAllActiveJobs, groupJobsByCity } from "../lib/job-taxonomies";
import {
  SITE_URL,
  cleanMetaText,
  formatJakartaDate,
  getJakartaToday,
  getJobDetailPath,
  getNewsDetailPath,
} from "../lib/seo";

export const prerender = true;

interface JobLlmsRow {
  slug: string | null;
  title: string | null;
  company_name: string | null;
  location: string | null;
  employment_type: string | null;
  deadline: string | null;
}

interface NewsLlmsRow {
  slug: string | null;
  title: string | null;
  excerpt: string | null;
  category: string | null;
}

function escapeMarkdownLinkText(value: string): string {
  return value.replace(/[\[\]]/g, "\\$&").replace(/\s+/g, " ").trim();
}

export async function GET() {
  const todayWib = getJakartaToday();
  let latestJobs: Array<JobLlmsRow & { slug: string }> = [];
  let latestNews: Array<NewsLlmsRow & { slug: string }> = [];
  let topCities: Array<{ slug: string; name: string; count: number }> = [];

  try {
    const [jobsRes, mergedNews, allActiveJobs] = await Promise.all([
      supabase
        .from("jobs")
        .select("slug, title, company_name, location, employment_type, deadline")
        .eq("status", "published")
        .not("slug", "is", null)
        .not("published_at", "is", null)
        .not("deadline", "is", null)
        .gte("deadline", todayWib)
        .order("published_at", { ascending: false })
        .order("slug", { ascending: true })
        .limit(25),
      getAllMergedNews(true),
      fetchAllActiveJobs(),
    ]);

    if (!jobsRes.error && jobsRes.data) {
      latestJobs = jobsRes.data.filter(
        (j): j is JobLlmsRow & { slug: string } => Boolean(j.slug && j.slug.trim())
      );
    }

    latestNews = mergedNews
      .filter(isIndexableNewsArticle)
      .slice(0, 15)
      .map((n) => ({
      slug: n.slug,
      title: n.title,
      excerpt: n.excerpt,
      category: n.category,
    }));

    topCities = groupJobsByCity(allActiveJobs, 3)
      .slice(0, 10)
      .map((c) => ({ slug: c.slug, name: c.name, count: c.jobs.length }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Gagal mengambil data dinamis untuk llms.txt, menggunakan konten inti:", message);
  }

  const lines: string[] = [
    "# Info Loker Kita",
    "",
    "> Info Loker Kita (infolokerkita.web.id) adalah portal informasi lowongan kerja resmi dan berita dunia kerja di Indonesia yang menyajikan referensi rekrutmen terverifikasi, transparan, dan 100% bebas pungutan biaya.",
    "",
    "Informasi lowongan bersumber dari portal resmi rekrutmen perusahaan dan Karirhub Kemnaker. Pengguna dapat mencari lowongan berdasarkan posisi, perusahaan, provinsi, kota/kabupaten, dan kecamatan. Info Loker Kita bukan penyalur tenaga kerja dan tidak pernah memungut biaya apapun dari pelamar.",
    "",
    `- Domain resmi: ${SITE_URL}/`,
    "- Bahasa: Bahasa Indonesia (id-ID)",
    `- Pembaruan terakhir: ${todayWib} (WIB)`,
    "",
    "## Halaman Utama",
    "",
    `- [Beranda Utama](${SITE_URL}/): Pencarian lowongan kerja berdasarkan posisi, perusahaan, dan wilayah Indonesia serta lowongan terbaru.`,
    `- [Daftar Lowongan Kerja](${SITE_URL}/lowongan/): Direktori lengkap lowongan kerja aktif di Indonesia dengan filter kata kunci dan lokasi (\`${SITE_URL}/lowongan/?q=kata+kunci\`).`,
    `- [Berita Dunia Kerja](${SITE_URL}/berita/): Artikel berita dunia kerja, rekrutmen BUMN, perkembangan industri, dan tips karier.`,
    `- [Panduan Anti-Penipuan](${SITE_URL}/#panduan): Panduan mengenali ciri-ciri penipuan rekrutmen dan cara melamar kerja secara aman.`,
    "",
    "## Kategori Lowongan Populer",
    "",
    ...JOB_CATEGORIES.map(
      (cat) => `- [Lowongan ${cat.name}](${SITE_URL}/lowongan/kategori/${cat.slug}/): ${cat.shortDesc}`
    ),
  ];

  if (topCities.length > 0) {
    lines.push("", "## Lowongan Berdasarkan Kota Populer", "");
    for (const city of topCities) {
      lines.push(
        `- [Lowongan Kerja ${city.name}](${SITE_URL}/lowongan/kota/${city.slug}/): ${city.count} lowongan aktif`
      );
    }
  }

  if (latestJobs.length > 0) {
    lines.push("", "## Lowongan Kerja Aktif Terbaru", "");
    for (const job of latestJobs) {
      const title = escapeMarkdownLinkText(cleanMetaText(job.title || "Lowongan Kerja", 100));
      const company = cleanMetaText(job.company_name || "", 60);
      const location = cleanMetaText(job.location || "", 50);
      const label = company ? `${title} — ${escapeMarkdownLinkText(company)}` : title;
      const url = `${SITE_URL}${getJobDetailPath(job.slug.trim())}`;

      const details: string[] = [];
      if (location) details.push(`Lokasi: ${location}`);
      if (job.employment_type && !/tidak dicantumkan/i.test(job.employment_type)) {
        details.push(`Tipe: ${cleanMetaText(job.employment_type, 40)}`);
      }
      if (job.deadline) {
        details.push(`Batas lamaran: ${formatJakartaDate(job.deadline)}`);
      }

      const suffix = details.length > 0 ? `: ${details.join(" | ")}` : "";
      lines.push(`- [${label}](${url})${suffix}`);
    }
  }

  if (latestNews.length > 0) {
    lines.push("", "## Berita Dunia Kerja Terbaru", "");
    for (const article of latestNews) {
      const title = escapeMarkdownLinkText(cleanMetaText(article.title || "Berita Dunia Kerja", 110));
      const url = `${SITE_URL}${getNewsDetailPath(article.slug.trim())}`;
      const excerpt = cleanMetaText(article.excerpt || "", 140);
      const category = cleanMetaText(article.category || "", 40);
      const meta = [category, excerpt].filter(Boolean).join(" — ");
      const suffix = meta ? `: ${meta}` : "";
      lines.push(`- [${title}](${url})${suffix}`);
    }
  }

  lines.push(
    "",
    "## Informasi & Legalitas",
    "",
    `- [Tentang Kami](${SITE_URL}/tentang/): Profil, misi, dan komitmen Info Loker Kita bebas pungutan biaya.`,
    `- [Kebijakan Privasi](${SITE_URL}/kebijakan-privasi/): Penjelasan pengelolaan data dan privasi pengunjung situs.`,
    `- [Disclaimer](${SITE_URL}/disclaimer/): Batasan tanggung jawab informasi lowongan dan verifikasi sumber resmi.`,
    `- [Kontak & Laporan](${SITE_URL}/kontak/): Formulir dan saluran resmi untuk melaporkan lowongan mencurigakan atau menghubungi pengelola.`,
    "",
    "## Optional",
    "",
    `- [Sitemap XML](${SITE_URL}/sitemap.xml): Daftar lengkap seluruh URL lowongan aktif, berita, dan halaman statis.`,
    `- [Robots.txt](${SITE_URL}/robots.txt): Kebijakan akses crawler mesin pencari dan AI.`
  );

  const body = `${lines.join("\n")}\n`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
