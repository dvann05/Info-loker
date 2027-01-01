import { getCollection } from "astro:content";
import { supabase } from "./supabase";
import { fetchAllSupabaseRows } from "./seo";

export interface NewsArticle {
  slug: string;
  title: string;
  content: string;
  excerpt: string | null;
  image_url: string | null;
  image_alt: string | null;
  category: string;
  source_name: string | null;
  source_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  keywords?: string | null;
  isLocalMarkdown?: boolean;
}

export type NewsSummary = Omit<NewsArticle, "content">;

function normalizeNewsTitle(title: string | null | undefined): string {
  return (title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countNewsWords(content: string | null | undefined): number {
  if (!content) return 0;
  const plain = content
    .replace(/\\r\\n|\\n/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_`>\[\]()|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain ? plain.split(" ").length : 0;
}

/**
 * Menentukan apakah artikel berita layak diindeks Google dan masuk sitemap.
 * Artikel editorial lokal (Markdown) selalu layak indeks; artikel sindikasi DB
 * harus memiliki panjang memadai (>= 300 kata, atau >= 400 kata jika berslug impor angka).
 */
export function isIndexableNewsArticle(article: NewsArticle): boolean {
  if (article.isLocalMarkdown) return true;
  const words = countNewsWords(article.content);
  if (words < 300) return false;
  if (/-\d{4,6}$/.test(article.slug) && words < 400) return false;
  return true;
}

function sortByPublishedDesc<T extends { published_at: string | null; slug: string }>(
  items: T[]
): T[] {
  return items.sort((a, b) => {
    const diff = (Date.parse(b.published_at || "") || 0) - (Date.parse(a.published_at || "") || 0);
    if (diff !== 0) return diff;
    return a.slug.localeCompare(b.slug);
  });
}

export async function getMarkdownNews(): Promise<NewsArticle[]> {
  const entries = await getCollection("news");
  const seen = new Set<string>();
  const items: NewsArticle[] = [];

  for (const entry of entries) {
    const slug = (entry.data.slug || entry.id.replace(/\.md$/i, "")).trim();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    items.push({
      slug,
      title: entry.data.title,
      content: entry.body ?? "",
      excerpt: entry.data.excerpt ?? null,
      image_url: entry.data.image_url ?? null,
      image_alt: entry.data.image_alt ?? entry.data.title,
      category: entry.data.category || "Berita",
      source_name: entry.data.source_name ?? null,
      source_url: entry.data.source_url ?? null,
      published_at: entry.data.published_at ?? null,
      updated_at: entry.data.updated_at ?? entry.data.published_at ?? null,
      keywords: entry.data.keywords ?? null,
      isLocalMarkdown: true,
    });
  }

  return sortByPublishedDesc(items);
}

export async function getAllMergedNews(includeContent = false): Promise<NewsArticle[]> {
  const markdownArticles = await getMarkdownNews();
  const markdownSlugs = new Set(markdownArticles.map((a) => a.slug));
  const seenTitles = new Set(
    markdownArticles.map((a) => normalizeNewsTitle(a.title)).filter(Boolean)
  );

  let dbArticles: NewsArticle[] = [];

  try {
    const rows = await fetchAllSupabaseRows<Partial<NewsArticle>>((from, to) => {
      const base = includeContent
        ? supabase
            .from("news")
            .select(
              "slug,title,content,excerpt,image_url,image_alt,category,source_name,source_url,published_at,updated_at"
            )
        : supabase
            .from("news")
            .select(
              "slug,title,excerpt,image_url,image_alt,category,source_name,source_url,published_at,updated_at"
            );

      return base
        .eq("status", "published")
        .not("slug", "is", null)
        .order("published_at", { ascending: false })
        .order("slug", { ascending: true })
        .range(from, to);
    });

    const seen = new Set<string>(markdownSlugs);
    for (const row of rows) {
      const slug = (row.slug || "").trim();
      const normTitle = normalizeNewsTitle(row.title);
      if (!slug || seen.has(slug)) continue;
      if (normTitle && seenTitles.has(normTitle)) continue;
      seen.add(slug);
      if (normTitle) seenTitles.add(normTitle);
      dbArticles.push({
        slug,
        title: row.title || "",
        content: row.content || "",
        excerpt: row.excerpt ?? null,
        image_url: row.image_url ?? null,
        image_alt: row.image_alt ?? row.title ?? null,
        category: row.category || "Berita",
        source_name: row.source_name ?? null,
        source_url: row.source_url ?? null,
        published_at: row.published_at ?? null,
        updated_at: row.updated_at ?? row.published_at ?? null,
        isLocalMarkdown: false,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Gagal mengambil berita dari Supabase, menggunakan artikel lokal:", message);
  }

  return sortByPublishedDesc([...markdownArticles, ...dbArticles]);
}
