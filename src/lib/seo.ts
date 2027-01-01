import {
  SITE_URL,
  JAKARTA_TIME_ZONE,
  getJakartaToday,
  formatJakartaDate,
  decodeHtmlEntities,
  getJobDetailPath,
  getNewsDetailPath,
  getCompanyInitials,
  getCompanyLogoTone,
  resolveCompanyLogo,
  resolveNewsThumbnail,
} from "./client-utils";

export {
  SITE_URL,
  JAKARTA_TIME_ZONE,
  getJakartaToday,
  formatJakartaDate,
  decodeHtmlEntities,
  getJobDetailPath,
  getNewsDetailPath,
  getCompanyInitials,
  getCompanyLogoTone,
  resolveCompanyLogo,
  resolveNewsThumbnail,
};

export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

export function toIsoOrUndefined(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
    ? `${value.trim()}T00:00:00+07:00`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function cleanMetaText(value: string | null | undefined, maxLength = 160): string {
  const cleaned = decodeHtmlEntities(value)
    .replace(/\\r\\n|\\n|\r|\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLength) return cleaned;
  const sliced = cleaned.slice(0, Math.max(0, maxLength - 1));
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

export function formatSeoTitle(
  mainText: string | null | undefined,
  suffix = "Info Loker Kita",
  maxLength = 60
): string {
  const cleanMain = cleanMetaText(mainText, 200);
  const cleanSuffix = cleanMetaText(suffix, 60);
  if (!cleanMain) return cleanSuffix || "Info Loker Kita";
  if (cleanSuffix) {
    const withDash = `${cleanMain} — ${cleanSuffix}`;
    if (withDash.length <= maxLength) return withDash;
    const withPipe = `${cleanMain} | ${cleanSuffix}`;
    if (withPipe.length <= maxLength) return withPipe;
  }
  if (cleanMain.length < 32) {
    const withBrand = `${cleanMain} | Info Loker Kita`;
    if (withBrand.length <= maxLength) return withBrand;
    if (cleanSuffix) {
      const remaining = maxLength - cleanMain.length - 3;
      if (remaining >= 10) {
        return `${cleanMain} — ${cleanMetaText(cleanSuffix, remaining)}`;
      }
    }
  }
  if (cleanMain.length <= maxLength) return cleanMain;
  return cleanMetaText(cleanMain, maxLength);
}

export function ensureMinMetaDescription(
  raw: string | null | undefined,
  fallbackSuffix: string,
  maxLength = 155,
  minLength = 110
): string {
  const base = cleanMetaText(raw, maxLength);
  if (base.length >= minLength) return base;
  const combined = base ? `${base.replace(/[.…]+$/, "")}. ${fallbackSuffix.trim()}` : fallbackSuffix.trim();
  return cleanMetaText(combined, maxLength);
}

export function toCanonicalUrl(pathname: string): string {
  const cleanPath = (pathname || "/").split("?")[0].split("#")[0];
  const hasFileExtension = /\.[a-z0-9]{1,8}$/i.test(cleanPath);
  let normalized = cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`;
  if (normalized !== "/" && !hasFileExtension && !normalized.endsWith("/")) {
    normalized = `${normalized}/`;
  }
  return new URL(normalized, SITE_URL).href;
}

export function toAbsoluteUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) {
    return `${SITE_URL}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Google Rich Results (NewsArticle, JobPosting) dan Open Graph tidak mendukung format SVG.
 * Gunakan hanya URL gambar raster (PNG, JPEG, WebP, GIF, AVIF, dll).
 */
export function toRasterImageUrl(value: string | null | undefined): string | undefined {
  const absolute = toAbsoluteUrl(value);
  if (!absolute) return undefined;
  try {
    const parsed = new URL(absolute);
    if (/\.svg$/i.test(parsed.pathname)) {
      return undefined;
    }
    return parsed.href;
  } catch {
    return undefined;
  }
}

export function mapEmploymentType(raw: string | null | undefined): string {
  const text = (raw || "").trim().toLowerCase();
  if (!text || text === "tidak dicantumkan") return "FULL_TIME";
  if (text.includes("full") || text.includes("penuh") || text.includes("tetap") || text.includes("permanen")) {
    return "FULL_TIME";
  }
  if (text.includes("part") || text.includes("paruh")) {
    return "PART_TIME";
  }
  if (text.includes("kontrak") || text.includes("contract") || text.includes("pkwt") || text.includes("freelance") || text.includes("lepas")) {
    return "CONTRACTOR";
  }
  if (text.includes("magang") || text.includes("intern") || text.includes("praktik")) {
    return "INTERN";
  }
  if (text.includes("sementara") || text.includes("temporary") || text.includes("musiman")) {
    return "TEMPORARY";
  }
  if (text.includes("relawan") || text.includes("volunteer")) {
    return "VOLUNTEER";
  }
  if (text.includes("harian") || text.includes("per diem")) {
    return "PER_DIEM";
  }
  return "OTHER";
}

export interface JobSchemaInput {
  slug: string;
  title: string;
  company_name?: string | null;
  company_logo?: string | null;
  location?: string | null;
  city?: string | null;
  province?: string | null;
  employment_type?: string | null;
  description?: string | null;
  requirements?: string[] | null;
  benefits?: string | null;
  salary_min?: number | string | null;
  salary_max?: number | string | null;
  apply_url?: string | null;
  published_at?: string | null;
  deadline?: string | null;
}

function parsePositiveSalary(value: number | string | null | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/[^\d.,]/g, "");
    if (!cleaned) return null;
    const normalized = cleaned.includes(".") && !cleaned.includes(",")
      ? cleaned.replace(/\.(?=\d{3}(?:\D|$))/g, "")
      : cleaned.replace(/\./g, "").replace(/,/g, ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }
  return null;
}

function extractIdrSalaryFromText(text: string): { min: number | null; max: number | null } {
  if (!text) return { min: null, max: null };
  const matches: number[] = [];
  const regex = /(?:rp\.?|idr)\s*(\d{1,3}(?:[.,]\d{3})+|\d{6,9})(?:\s*(?:juta|jt))?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const digits = match[1].replace(/[.,]/g, "");
    const amount = Number(digits);
    if (Number.isFinite(amount) && amount >= 500_000 && amount <= 200_000_000) {
      matches.push(Math.round(amount));
    }
  }
  if (matches.length === 0) return { min: null, max: null };
  if (matches.length === 1) return { min: matches[0], max: null };
  return { min: Math.min(matches[0], matches[1]), max: Math.max(matches[0], matches[1]) };
}

export function buildJobPostingJsonLd(job: JobSchemaInput): Record<string, unknown> {
  const rawMin = parsePositiveSalary(job.salary_min);
  const rawMax = parsePositiveSalary(job.salary_max);
  let minSalary = rawMin;
  let maxSalary = rawMax;
  if (minSalary === null && maxSalary === null) {
    const extracted = extractIdrSalaryFromText(`${job.description || ""}\n${job.benefits || ""}`);
    minSalary = extracted.min;
    maxSalary = extracted.max;
  }
  if (minSalary !== null && maxSalary !== null && minSalary > maxSalary) {
    [minSalary, maxSalary] = [maxSalary, minSalary];
  }

  let salaryValue: Record<string, unknown> | undefined;
  if (minSalary !== null && maxSalary !== null) {
    salaryValue =
      minSalary === maxSalary
        ? { "@type": "QuantitativeValue", value: minSalary, unitText: "MONTH" }
        : { "@type": "QuantitativeValue", minValue: minSalary, maxValue: maxSalary, unitText: "MONTH" };
  } else if (minSalary !== null) {
    salaryValue = { "@type": "QuantitativeValue", value: minSalary, unitText: "MONTH" };
  } else if (maxSalary !== null) {
    salaryValue = { "@type": "QuantitativeValue", value: maxSalary, unitText: "MONTH" };
  }

  const baseSalary = salaryValue
    ? {
        "@type": "MonetaryAmount",
        currency: "IDR",
        value: salaryValue,
      }
    : undefined;

  let datePosted = toIsoOrUndefined(job.published_at) || new Date().toISOString();

  const parsedValidThrough =
    job.deadline && /^\d{4}-\d{2}-\d{2}$/.test(job.deadline.trim())
      ? `${job.deadline.trim()}T23:59:59+07:00`
      : toIsoOrUndefined(job.deadline);

  // Google Search Console mewajibkan validThrough untuk lowongan yang memiliki batas waktu;
  // sediakan fallback +30 hari dari datePosted agar kolom validThrough tidak pernah hilang.
  const validThrough =
    parsedValidThrough ||
    new Date(Date.parse(datePosted) + 30 * 24 * 60 * 60 * 1000).toISOString();

  // Pastikan datePosted tidak lebih baru dari validThrough agar valid di Google Jobs
  const postedMs = Date.parse(datePosted);
  const validMs = Date.parse(validThrough);
  if (!Number.isNaN(postedMs) && !Number.isNaN(validMs) && postedMs > validMs) {
    datePosted = new Date(validMs).toISOString();
  }

  const escapeHtml = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const htmlParts: string[] = [];
  const mainDesc = decodeHtmlEntities(job.description || "").replace(/\\n/g, "\n").trim();
  if (mainDesc) {
    const paragraphs = mainDesc
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n/g, "<br />").trim())
      .filter(Boolean);
    for (const p of paragraphs) {
      htmlParts.push(`<p>${escapeHtml(p).replace(/&lt;br \/&gt;/g, "<br />")}</p>`);
    }
  }
  const reqList = Array.isArray(job.requirements)
    ? job.requirements.map((item) => decodeHtmlEntities(item).trim()).filter(Boolean)
    : [];
  if (reqList.length > 0) {
    htmlParts.push(
      `<h3>Persyaratan &amp; Keahlian</h3><ul>${reqList.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    );
  }
  if (job.benefits && job.benefits.trim()) {
    htmlParts.push(`<h3>Benefit &amp; Fasilitas</h3><p>${escapeHtml(decodeHtmlEntities(job.benefits).trim())}</p>`);
  }
  const jobTitle = decodeHtmlEntities(job.title || "Lowongan Kerja").replace(/\s+/g, " ").trim();
  const companyName = decodeHtmlEntities(job.company_name || "Perusahaan").replace(/\s+/g, " ").trim();
  const fullDescription =
    htmlParts.join("") || `<p>Informasi lowongan kerja ${escapeHtml(jobTitle)} di ${escapeHtml(companyName)}.</p>`;

  const logoUrl = toRasterImageUrl(job.company_logo);

  const normalizePlace = (val: string | null | undefined): string => {
    const cleaned = decodeHtmlEntities(val || "").replace(/\s+/g, " ").trim();
    if (!cleaned || /belum dicantumkan|tidak dicantumkan/i.test(cleaned)) {
      return "";
    }
    return cleaned;
  };
  const rawLocation = normalizePlace(job.location);
  const locality = normalizePlace(job.city) || rawLocation || "Indonesia";
  const region = normalizePlace(job.province) || normalizePlace(job.city) || "Indonesia";
  const streetAddress =
    rawLocation ||
    [locality, region]
      .filter((part, idx, arr) => Boolean(part) && part !== "Indonesia" && arr.indexOf(part) === idx)
      .join(", ") ||
    locality;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: jobTitle,
    description: fullDescription,
    identifier: {
      "@type": "PropertyValue",
      name: "Info Loker Kita",
      value: job.slug,
    },
    url: `${SITE_URL}${getJobDetailPath(job.slug)}`,
    datePosted,
    validThrough,
    employmentType: mapEmploymentType(job.employment_type),
    directApply: Boolean(job.apply_url),
    hiringOrganization: {
      "@type": "Organization",
      name: companyName,
      ...(logoUrl ? { logo: logoUrl } : {}),
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        streetAddress,
        addressLocality: locality,
        addressRegion: region,
        addressCountry: "ID",
      },
    },
    ...(baseSalary ? { baseSalary } : {}),
  };

  return schema;
}

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

function stripInlineMarkdown(text: string): string {
  return decodeHtmlEntities(text)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractFaqItemsFromMarkdown(rawContent: string | null | undefined): FaqItem[] {
  if (!rawContent) return [];

  const lines = rawContent
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .split("\n");

  const startIdx = lines.findIndex((line) =>
    /^#{2,3}\s+(?:faq\b|pertanyaan\s+yang\s+sering\s+muncul|tanya\s+jawab)/i.test(line.trim())
  );
  if (startIdx === -1) return [];

  const startLevel = (lines[startIdx].trim().match(/^#+/)?.[0].length ?? 2);
  const items: FaqItem[] = [];
  let currentQuestion = "";
  let answerLines: string[] = [];

  const flush = () => {
    const question = stripInlineMarkdown(currentQuestion).replace(/^\d+\.\s*/, "").trim();
    const answer = stripInlineMarkdown(answerLines.join(" "));
    if (question.length >= 8 && answer.length >= 15) {
      items.push({ question, answer });
    }
    currentQuestion = "";
    answerLines = [];
  };

  for (let i = startIdx + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    // Stop when reaching a sibling or higher heading, horizontal rule, or source/disclaimer footer
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      if (level <= startLevel) {
        break;
      }
      flush();
      currentQuestion = headingMatch[2];
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*Sumber\b/i.test(trimmed) || /^\*Artikel disusun\b/i.test(trimmed)) {
      break;
    }

    // Standalone bold question line (e.g. "**Apakah pajak gaji naik?**")
    const boldQuestionMatch = trimmed.match(/^\*\*([^*\n]+\?)\*\*$/);
    if (boldQuestionMatch) {
      flush();
      currentQuestion = boldQuestionMatch[1];
      continue;
    }

    if (currentQuestion && trimmed) {
      answerLines.push(trimmed.replace(/^[-*]\s+/, ""));
    }
  }

  flush();
  return items;
}

export function buildFaqPageJsonLd(items: FaqItem[]): Record<string, unknown> | null {
  if (!items.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url.startsWith("http") ? item.url : toCanonicalUrl(item.url),
    })),
  };
}

export function buildItemListJsonLd(
  name: string,
  items: Array<{ name: string; url: string }>
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: decodeHtmlEntities(item.name).replace(/\s+/g, " ").trim(),
      url: item.url.startsWith("http") ? item.url : toCanonicalUrl(item.url),
    })),
  };
}

export function serializeJsonLd(schema: unknown): string {
  return JSON.stringify(schema).replace(/</g, "\\u003c");
}

/**
 * Mengambil seluruh baris dari Supabase dengan paginasi 1.000 baris per batch
 * agar getStaticPaths dan sitemap.xml tidak terpotong batas default PostgREST.
 */
export async function fetchAllSupabaseRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  batchSize = 1000
): Promise<T[]> {
  const allRows: T[] = [];
  let from = 0;

  while (true) {
    const to = from + batchSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      throw new Error(error.message);
    }
    const batch = data ?? [];
    allRows.push(...batch);
    if (batch.length < batchSize) {
      break;
    }
    from += batchSize;
  }

  return allRows;
}
