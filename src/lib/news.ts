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
}

export type NewsSummary = Omit<NewsArticle, "content">;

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
    });
  }

  return sortByPublishedDesc(items);
}

export async function getAllMergedNews(includeContent = false): Promise<NewsArticle[]> {
  const markdownArticles = await getMarkdownNews();
  const markdownSlugs = new Set(markdownArticles.map((a) => a.slug));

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
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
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
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Gagal mengambil berita dari Supabase, menggunakan artikel lokal:", message);
  }

  return sortByPublishedDesc([...markdownArticles, ...dbArticles]);
}
