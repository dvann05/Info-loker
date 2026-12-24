import { defineCollection } from "astro:content";

export const collections = {
  news: defineCollection({
    type: "content",
  }),
};
