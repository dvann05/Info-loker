import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

export const collections = {
  news: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/news" }),
    schema: z.object({
      title: z.string(),
      excerpt: z.string().nullable().optional(),
      category: z.string().default("Berita"),
      source_name: z.string().nullable().optional(),
      source_url: z.string().nullable().optional(),
      published_at: z.string().nullable().optional(),
      updated_at: z.string().nullable().optional(),
      image_url: z.string().nullable().optional(),
      image_alt: z.string().nullable().optional(),
      slug: z.string().optional(),
      keywords: z.string().nullable().optional(),
    }),
  }),
};
