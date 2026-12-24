interface NewsArticle {
  slug: string;
  title: string;
  excerpt: string | null;
  category: string;
  source_name: string | null;
  source_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  image_url: string | null;
  image_alt: string | null;
  content: string;
}

const files = import.meta.glob("../content/news/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

function parseValue(value: string): string | null {
  const v = value.trim();
  if (v === "null" || v === "") return null;

  try {
    return JSON.parse(v);
  } catch {
    return v.replace(/^["']|["']$/g, "");
  }
}

function parseArticle(raw: string): NewsArticle {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);

  if (!match) {
    throw new Error("Format Markdown berita tidak valid.");
  }

  const metadata: Record<string, string | null> = {};

  for (const line of match[1].split("\n")) {
    const separator = line.indexOf(":");
    if (separator < 1) continue;

    const key = line.slice(0, separator).trim();
    metadata[key] = parseValue(line.slice(separator + 1));
  }

  return {
    slug: metadata.slug || "",
    title: metadata.title || "",
    excerpt: metadata.excerpt || null,
    category: metadata.category || "Berita",
    source_name: metadata.source_name || null,
    source_url: metadata.source_url || null,
    published_at: metadata.published_at || null,
    updated_at: metadata.updated_at || metadata.published_at || null,
    image_url: metadata.image_url || null,
    image_alt: metadata.image_alt || null,
    content: match[2].trim(),
  };
}

export function getLocalNews(): NewsArticle[] {
  return Object.values(files)
    .map(parseArticle)
    .filter((article) => article.slug && article.title)
    .sort((a, b) =>
      (b.published_at || "").localeCompare(a.published_at || "")
    );
}
