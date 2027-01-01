export const SITE_URL = "https://infolokerkita.web.id";
export const JAKARTA_TIME_ZONE = "Asia/Jakarta";

export function getJakartaToday(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatJakartaDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    year: "numeric",
  }
): string {
  if (!value) return "Tanggal tidak tersedia";
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00+07:00`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return "Tanggal tidak tersedia";
  return new Intl.DateTimeFormat("id-ID", {
    ...options,
    timeZone: JAKARTA_TIME_ZONE,
  }).format(parsed);
}

export function decodeHtmlEntities(value: string | null | undefined): string {
  let text = value || "";
  if (!text) return "";
  for (let pass = 0; pass < 3; pass++) {
    const next = text
      .replace(/&amp;/gi, "&")
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&quot;|&#0*34;/gi, '"')
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ");
    if (next === text) break;
    text = next;
  }
  return text;
}

export function getJobDetailPath(slug: string): string {
  return `/lowongan/${encodeURIComponent(slug)}/`;
}

export function getNewsDetailPath(slug: string): string {
  return `/berita/${encodeURIComponent(slug)}/`;
}

const LOCAL_THUMBNAIL_OVERRIDES: Record<string, string> = {
  "target-pph-21-2027-naik-1054-pajak-gaji-pekerja": "/images/berita/target-pph-21-2027-naik-1054-pajak-gaji-pekerja.svg",
  "pajak-komisi-affiliate-tiktok-2027-klarifikasi-djp-pph-22": "/images/berita/pajak-komisi-affiliate-tiktok-2027-klarifikasi-djp-pph-22.svg",
  "ptkp-2027-batas-penghasilan-tidak-kena-pajak-rp45-juta": "/images/berita/ptkp-2027-batas-penghasilan-tidak-kena-pajak-rp45-juta.svg",
  "target-pajak-korporasi-2027-turun-rp25-triliun-pph-badan": "/images/berita/target-pajak-korporasi-2027-turun-rp25-triliun-pph-badan.svg",
  "pajak-digital-ppn-pmse-2026-penerimaan-netflix-1179-triliun": "/images/berita/pajak-digital-ppn-pmse-2026-penerimaan-netflix-1179-triliun.svg",
  "jadwal-layanan-aplikasi-djp-libur-natal-tahun-baru-2026": "/images/berita/jadwal-layanan-aplikasi-djp-libur-natal-tahun-baru-2026.svg",
  "klarifikasi-email-tagihan-pajak-mahfud-md-bukan-surat-resmi-djp": "/images/berita/klarifikasi-email-tagihan-pajak-mahfud-md-bukan-surat-resmi-djp.svg",
  "job-fair-sidoarjo-2026-4246-lowongan-kerja-pendaftaran-5-november": "/images/berita/job-fair-sidoarjo-2026-4246-lowongan-kerja-pendaftaran-5-november.svg",
  "hi-tech-ink-indonesia-buka-operator-produksi-cikarang-november-2026": "/images/berita/hi-tech-ink-indonesia-buka-operator-produksi-cikarang-november-2026.svg",
};

const LOCAL_WEBP_REWRITES: Record<string, string> = {
  "/images/berita/file_00000000416082078e94f694f60a3a57.png": "/images/berita/file_00000000416082078e94f694f60a3a57.webp",
  "/images/berita/kemenaker-matangkan-formula-ump-2026-kenaikan-upah-minimum-buruh.jpg": "/images/berita/kemenaker-matangkan-formula-ump-2026-kenaikan-upah-minimum-buruh.webp",
  "/images/berita/pt-hino-motor.jpg": "/images/berita/pt-hino-motor.webp",
  "/images/berita/pt-samsung.jpg": "/images/berita/pt-samsung.webp",
  "/images/berita/pt-yamaha-motor.jpg": "/images/berita/pt-yamaha-motor.webp",
};

export const ALLOWED_LOGO_HOSTS = new Set([
  "kemnaker-assets.oss-accelerate.aliyuncs.com",
  "karirhub.kemnaker.go.id",
  "api-wlkp.kemnaker.go.id",
  "wlkp-assets.kemnaker.go.id",
]);

const LEGAL_ENTITY_PREFIXES = new Set([
  "PT",
  "CV",
  "UD",
  "PD",
  "FA",
  "PERUM",
  "YAYASAN",
  "KOPERASI",
]);

export function getCompanyInitials(companyName: string | null | undefined): string {
  const cleaned = decodeHtmlEntities(companyName || "")
    .replace(/[()[\].,/&+_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "PT";

  const words = cleaned.split(" ").filter(Boolean);
  const meaningful = words.filter((w) => !LEGAL_ENTITY_PREFIXES.has(w.toUpperCase()));
  const source = meaningful.length > 0 ? meaningful : words;

  if (source.length === 1) {
    const letters = source[0].replace(/[^a-zA-Z0-9]/g, "");
    return (letters.slice(0, 2) || "PT").toUpperCase();
  }

  return source
    .slice(0, 2)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, "")[0] || "")
    .join("")
    .toUpperCase() || "PT";
}

export function getCompanyLogoTone(companyName: string | null | undefined): number {
  const key = decodeHtmlEntities(companyName || "PT").trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % 6;
}

export const COMPANY_LOGO_OVERRIDES: Array<{ pattern: RegExp; path: string }> = [
  { pattern: /\bbank tabungan negara\b|\bbtn\b/i, path: "/images/logos/btn.svg" },
  { pattern: /\bhm sampoerna\b|\bsampoerna\b/i, path: "/images/logos/sampoerna.svg" },
  { pattern: /\bdecathlon\b/i, path: "/images/logos/decathlon.svg" },
  { pattern: /\bruangguru\b|\bruang raya indonesia\b/i, path: "/images/logos/ruangguru.svg" },
  { pattern: /\bcharoen pokphand\b/i, path: "/images/logos/charoen-pokphand.svg" },
];

export const FALLBACK_LOCAL_LOGOS: Array<{ pattern: RegExp; path: string }> = [
  { pattern: /\bastra\b/i, path: "/images/logos/astra.svg" },
  { pattern: /\bmattel\b/i, path: "/images/logos/mattel.svg" },
  { pattern: /\bhyundai\b/i, path: "/images/logos/hyundai.svg" },
  { pattern: /\byamaha\b/i, path: "/images/logos/yamaha.svg" },
  { pattern: /\bdenso\b/i, path: "/images/logos/denso.svg" },
  { pattern: /\bhonda\b/i, path: "/images/logos/honda.svg" },
  { pattern: /\btoyota\b/i, path: "/images/logos/toyota.svg" },
  { pattern: /\bepson\b/i, path: "/images/logos/epson.svg" },
  { pattern: /\bpanasonic\b/i, path: "/images/logos/panasonic.svg" },
  { pattern: /\bsgmw\b|\bwuling\b/i, path: "/images/logos/sgmw.svg" },
];

export function resolveLocalCompanyLogo(
  companyName: string | null | undefined,
  includeFallback = false
): string | null {
  const clean = decodeHtmlEntities(companyName || "").trim();
  if (!clean) return null;
  for (const entry of COMPANY_LOGO_OVERRIDES) {
    if (entry.pattern.test(clean)) return entry.path;
  }
  if (includeFallback) {
    for (const entry of FALLBACK_LOCAL_LOGOS) {
      if (entry.pattern.test(clean)) return entry.path;
    }
  }
  return null;
}

export function resolveCompanyLogo(
  logoUrl: string | null | undefined,
  companyName?: string | null
): string | null {
  const localOverride = resolveLocalCompanyLogo(companyName, false);
  if (localOverride) return localOverride;

  const trimmed = (logoUrl || "").trim();
  if (!trimmed) {
    return resolveLocalCompanyLogo(companyName, true);
  }
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" && ALLOWED_LOGO_HOSTS.has(parsed.hostname)) {
      return `/api/logo?u=${encodeURIComponent(parsed.href)}`;
    }
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return resolveLocalCompanyLogo(companyName, true);
  }
  return resolveLocalCompanyLogo(companyName, true);
}

export function resolveNewsThumbnail(
  slug: string | null | undefined,
  imageUrl: string | null | undefined
): string | null {
  const cleanSlug = (slug || "").trim();
  if (cleanSlug && LOCAL_THUMBNAIL_OVERRIDES[cleanSlug]) {
    return LOCAL_THUMBNAIL_OVERRIDES[cleanSlug];
  }
  const trimmed = (imageUrl || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return LOCAL_WEBP_REWRITES[trimmed] || trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      if (parsed.hostname === "infolokerkita.web.id" && LOCAL_WEBP_REWRITES[parsed.pathname]) {
        return LOCAL_WEBP_REWRITES[parsed.pathname];
      }
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}
