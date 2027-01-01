import { supabase } from "./supabase";
import { decodeHtmlEntities, fetchAllSupabaseRows, getJakartaToday, type FaqItem } from "./seo";

export interface CityGuideDef {
  heading: string;
  intro: string;
  highlights: Array<{ label: string; value: string }>;
  faqs: FaqItem[];
}

export const CITY_GUIDES: Record<string, CityGuideDef> = {
  cikarang: {
    heading: "Panduan Melamar Kerja di Kawasan Industri Cikarang",
    intro:
      "Cikarang (Kabupaten Bekasi, Jawa Barat) merupakan salah satu pusat manufaktur terbesar di Asia Tenggara yang menaungi ribuan pabrik otomotif, elektronik, makanan-minuman, hingga logistik di kawasan Jababeka, MM2100, EJIP, Delta Silicon, GIIC, dan Lippo Cikarang.",
    highlights: [
      { label: "Kawasan Utama", value: "Jababeka, MM2100, EJIP, Delta Silicon, GIIC, Lippo Cikarang" },
      { label: "UMK Kab. Bekasi 2027", value: "Rp6.427.656 (Kepgub Jabar 561/Kep.740-Kesra/2026)" },
      { label: "Jalur Rekrutmen Resmi", value: "Karirhub Kemnaker, Website Karier PT, & BKK Resmi (Gratis)" },
    ],
    faqs: [
      {
        question: "Berapa UMK Cikarang (Kabupaten Bekasi) tahun 2027?",
        answer:
          "Berdasarkan Keputusan Gubernur Jawa Barat Nomor 561/Kep.740-Kesra/2026, UMK Kabupaten Bekasi (mencakup Cikarang Utara, Selatan, Pusat, Barat, dan Timur) tahun 2027 ditetapkan sebesar Rp6.427.656 per bulan untuk masa kerja di bawah 1 tahun (naik dari Rp5.938.885 pada 2026).",
      },
      {
        question: "Kawasan industri apa saja yang ada di Cikarang?",
        answer:
          "Kawasan industri utama di Cikarang meliputi Kawasan Industri Jababeka, MM2100 Industrial Town (Cikarang Barat), East Jakarta Industrial Park (EJIP), Delta Silicon (Lippo Cikarang), Greenland International Industrial Center (GIIC/Deltamas), dan BIIE.",
      },
      {
        question: "Posisi apa yang paling sering dibuka PT di Cikarang?",
        answer:
          "Posisi yang rutin dibuka meliputi Operator Produksi, Operator Warehouse/Gudang, Quality Control (QC), Teknisi Maintenance, Stamping/Machining, Staff Administrasi, PPIC, hingga Engineering untuk lulusan SMA/SMK, D3, dan S1.",
      },
      {
        question: "Apakah melamar kerja di PT Cikarang dipungut biaya?",
        answer:
          "Tidak. Seluruh perusahaan resmi di kawasan industri Cikarang tidak pernah memungut biaya pendaftaran, tes, seragam, atau administrasi dalam bentuk apa pun. Selalu lamar lewat kanal resmi seperti Karirhub Kemnaker, situs karier perusahaan, atau BKK resmi.",
      },
    ],
  },
  bekasi: {
    heading: "Panduan Melamar Kerja di Bekasi",
    intro:
      "Bekasi (Kota dan Kabupaten Bekasi) menawarkan peluang karier luas di sektor manufaktur, ritel, logistik, perbankan, hingga jasa perkantoran dengan standar upah minimum tertinggi di Jawa Barat.",
    highlights: [
      { label: "UMK Kota Bekasi 2027", value: "Rp6.480.058 (Kepgub Jabar 561/Kep.740-Kesra/2026)" },
      { label: "UMK Kab. Bekasi 2027", value: "Rp6.427.656 (Cikarang, Tambun, Cibitung, Setu)" },
      { label: "Sektor Dominan", value: "Manufaktur, Gudang & Logistik, Ritel, Administrasi" },
    ],
    faqs: [
      {
        question: "Berapa UMK Bekasi tahun 2027?",
        answer:
          "Untuk tahun 2027, UMK Kota Bekasi ditetapkan sebesar Rp6.480.058 dan UMK Kabupaten Bekasi sebesar Rp6.427.656 per bulan sesuai Keputusan Gubernur Jawa Barat Nomor 561/Kep.740-Kesra/2026.",
      },
      {
        question: "Apa perbedaan halaman Loker Bekasi dan Loker Cikarang?",
        answer:
          "Halaman Loker Bekasi menampilkan seluruh lowongan aktif di wilayah Kota dan Kabupaten Bekasi, sedangkan halaman khusus Cikarang memfilter lowongan spesifik di kawasan industri Cikarang (Jababeka, MM2100, EJIP, Delta Silicon, Cibitung).",
      },
      {
        question: "Bagaimana cara memastikan lowongan kerja di Bekasi asli dan aman?",
        answer:
          "Pastikan tautan pendaftaran mengarah ke portal resmi seperti Karirhub Kemnaker atau situs karier perusahaan, cek kesesuaian alamat kantor/pabrik, dan tolak segala permintaan transfer biaya transportasi atau administrasi.",
      },
    ],
  },
  karawang: {
    heading: "Panduan Melamar Kerja di Kawasan Industri Karawang",
    intro:
      "Kabupaten Karawang dikenal sebagai basis industri otomotif, komponen mesin, elektronik, dan baterai kendaraan listrik nasional dengan kawasan industri utama seperti KIIC, Suryacipta, KIM, dan Bukit Indah City (BIC).",
    highlights: [
      { label: "Kawasan Utama", value: "KIIC, Suryacipta City of Industry, KIM, BIC" },
      { label: "UMK Karawang 2027", value: "Rp6.296.284 (Kepgub Jabar 561/Kep.740-Kesra/2026)" },
      { label: "Jalur Rekrutmen Resmi", value: "Karirhub Kemnaker, Website Karier PT, & Disnaker Karawang" },
    ],
    faqs: [
      {
        question: "Berapa UMK Kabupaten Karawang tahun 2027?",
        answer:
          "UMK Kabupaten Karawang tahun 2027 ditetapkan sebesar Rp6.296.284 per bulan (naik dari Rp5.886.853 pada 2026) berdasarkan Keputusan Gubernur Jawa Barat Nomor 561/Kep.740-Kesra/2026.",
      },
      {
        question: "Kawasan industri apa saja yang menjadi pusat lowongan PT di Karawang?",
        answer:
          "Pusat lowongan pabrik di Karawang terkonsentrasi di Karawang International Industrial City (KIIC), Suryacipta City of Industry, Kawasan Industri Mitra Karawang (KIM), dan Kota Bukit Indah (BIC).",
      },
      {
        question: "Dokumen apa yang perlu disiapkan saat melamar PT di Karawang?",
        answer:
          "Siapkan CV terbaru, ijazah & transkrip nilai/SKL, KTP, SKCK aktif, kartu kuning (AK-1) dari Disnaker, serta sertifikat keahlian pendukung (seperti K3, forklift, atau welding) dalam format PDF rapi.",
      },
    ],
  },
  tangerang: {
    heading: "Panduan Melamar Kerja di Tangerang & Kawasan Industri Banten",
    intro:
      "Wilayah Tangerang Raya (Kota Tangerang, Kabupaten Tangerang, dan Tangerang Selatan) merupakan pusat industri manufaktur, pergudangan logistik, penerbangan (Bandara Soekarno-Hatta), serta perkantoran modern di BSD dan Alam Sutera.",
    highlights: [
      { label: "UMK Kota Tangerang 2027", value: "Rp5.750.389 (Kepgub Banten No. 714 Tahun 2026)" },
      { label: "UMK Kab. Tangerang & Tangsel", value: "Rp5.580.783 (Kab.) & Rp5.556.970 (Tangsel)" },
      { label: "Kawasan Utama", value: "Cikupa, Balaraja, Jatake, Bitung, Pasar Kemis, BSD" },
    ],
    faqs: [
      {
        question: "Berapa UMK Tangerang tahun 2027?",
        answer:
          "Berdasarkan Keputusan Gubernur Banten Nomor 714 Tahun 2026, UMK 2027 untuk Kota Tangerang sebesar Rp5.750.389, Kabupaten Tangerang Rp5.580.783, dan Kota Tangerang Selatan Rp5.556.970 per bulan untuk masa kerja di bawah 1 tahun.",
      },
      {
        question: "Kawasan industri apa saja yang banyak membuka lowongan di Tangerang?",
        answer:
          "Pusat lowongan manufaktur dan gudang di Tangerang tersebar di Kawasan Industri Jatake, Cikupa Mas, Balaraja, Bitung, Pasar Kemis, serta kawasan logistik sekitar Bandara Soekarno-Hatta dan perkantoran BSD/Alam Sutera.",
      },
      {
        question: "Apakah lowongan kerja di Tangerang melalui Info Loker Kita bebas biaya?",
        answer:
          "Ya, seluruh informasi lowongan di Info Loker Kita berasal dari kanal rekrutmen resmi (Karirhub Kemnaker dan situs karier perusahaan) yang tidak memungut biaya pendaftaran, tes, maupun akomodasi.",
      },
    ],
  },
  "jakarta-pusat": {
    heading: "Panduan Melamar Kerja di Jakarta Pusat",
    intro:
      "Jakarta Pusat adalah jantung perkantoran, pemerintahan, perbankan, perhotelan, serta pusat event dan MICE (kawasan Senayan/GBK dan Kemayoran) dengan kebutuhan tenaga kerja rutin di bidang administrasi, layanan pelanggan, hospitality, ritel, dan operasional kantor.",
    highlights: [
      { label: "UMP DKI Jakarta 2027", value: "Rp6.136.941 (Kepgub DKI Jakarta No. 1270 Tahun 2026)" },
      { label: "Koridor Bisnis & Event", value: "Thamrin, Sudirman, Senayan (GBK), Menteng, Kemayoran, Gambir" },
      { label: "Sektor Dominan", value: "Perbankan, Perhotelan & MICE, Administrasi, Ritel & F&B" },
    ],
    faqs: [
      {
        question: "Berapa UMP DKI Jakarta (Jakarta Pusat) tahun 2027?",
        answer:
          "Berdasarkan Keputusan Gubernur DKI Jakarta Nomor 1270 Tahun 2026, UMP DKI Jakarta tahun 2027 ditetapkan sebesar Rp6.136.941 per bulan (naik 7,10% dari Rp5.729.876 pada 2026) dan berlaku penuh untuk seluruh wilayah Jakarta Pusat.",
      },
      {
        question: "Bidang pekerjaan apa yang paling banyak dibuka di Jakarta Pusat?",
        answer:
          "Lowongan di Jakarta Pusat banyak berasal dari sektor perbankan dan keuangan (Thamrin–Sudirman), perhotelan, F&B, dan penyelenggaraan acara/MICE (Senayan & Kemayoran), serta ritel modern dan administrasi perkantoran.",
      },
      {
        question: "Apakah melamar lowongan kerja Jakarta Pusat di Info Loker Kita gratis?",
        answer:
          "Ya, seluruh lowongan di Info Loker Kita ditautkan langsung ke kanal rekrutmen resmi perusahaan atau Karirhub Kemnaker tanpa pungutan biaya pendaftaran, tes, maupun uang jaminan.",
      },
    ],
  },
  "jakarta-selatan": {
    heading: "Panduan Melamar Kerja di Jakarta Selatan",
    intro:
      "Jakarta Selatan adalah pusat kawasan bisnis utama di DKI Jakarta—mencakup SCBD, Kuningan, Sudirman, Gatot Subroto, dan koridor TB Simatupang—dengan konsentrasi tinggi perusahaan multinasional, perbankan, teknologi, ritel, dan jasa profesional.",
    highlights: [
      { label: "UMP DKI Jakarta 2027", value: "Rp6.136.941 (Kepgub DKI Jakarta No. 1270 Tahun 2026)" },
      { label: "Koridor Bisnis Utama", value: "SCBD, Kuningan, Sudirman, TB Simatupang, Kemang" },
      { label: "Sektor Dominan", value: "Perkantoran, Teknologi & IT, Perbankan, Ritel & F&B" },
    ],
    faqs: [
      {
        question: "Berapa UMP DKI Jakarta (Jakarta Selatan) tahun 2027?",
        answer:
          "Berdasarkan Keputusan Gubernur DKI Jakarta Nomor 1270 Tahun 2026, UMP DKI Jakarta tahun 2027 ditetapkan sebesar Rp6.136.941 per bulan (naik 7,10% dari Rp5.729.876 pada tahun 2026) dan berlaku untuk seluruh wilayah administrasi Jakarta termasuk Jakarta Selatan.",
      },
      {
        question: "Posisi apa yang paling banyak dicari perusahaan di Jakarta Selatan?",
        answer:
          "Lowongan di Jakarta Selatan didominasi posisi Administrasi, Finance & Accounting, Sales/Account Executive, Customer Service, Digital Marketing, IT/Software Developer, serta operasional ritel dan F&B.",
      },
      {
        question: "Apakah lulusan SMA/SMK bisa melamar kerja di Jakarta Selatan?",
        answer:
          "Bisa. Banyak perusahaan ritel, perhotelan, logistik, administrasi operasional, dan F&B di Jakarta Selatan yang membuka lowongan untuk lulusan SMA/SMK sederajat dengan syarat dan tautan daftar resmi.",
      },
    ],
  },
  bandung: {
    heading: "Panduan Melamar Kerja di Bandung & Bandung Raya",
    intro:
      "Bandung dan kawasan Bandung Raya menawarkan ekosistem kerja yang beragam—mulai dari perusahaan teknologi dan industri kreatif di Kota Bandung hingga manufaktur tekstil, farmasi, dan makanan-minuman di Kabupaten Bandung serta Bandung Barat.",
    highlights: [
      { label: "UMK Kota Bandung 2027", value: "Rp5.075.356 (Kepgub Jabar 561/Kep.740-Kesra/2026)" },
      { label: "UMK Kab. Bandung & KBB", value: "Rp4.273.454 (Kab. Bandung) & Rp4.321.021 (KBB)" },
      { label: "Sektor Dominan", value: "IT & Kreatif, Ritel & Hospitality, Manufaktur, Farmasi" },
    ],
    faqs: [
      {
        question: "Berapa UMK Bandung tahun 2027?",
        answer:
          "Sesuai Keputusan Gubernur Jawa Barat Nomor 561/Kep.740-Kesra/2026, UMK 2027 untuk Kota Bandung ditetapkan sebesar Rp5.075.356, Kabupaten Bandung Barat Rp4.321.021, dan Kabupaten Bandung Rp4.273.454 per bulan.",
      },
      {
        question: "Sektor pekerjaan apa yang paling berkembang di Bandung?",
        answer:
          "Kota Bandung kuat di bidang teknologi informasi, agensi kreatif, perhotelan/F&B, ritel modern, dan pendidikan, sementara kawasan pinggiran (Rancaekek, Dayeuhkolot, Padalarang, Cimahi) didominasi manufaktur dan pergudangan.",
      },
      {
        question: "Bagaimana cara melamar kerja di Bandung dengan aman?",
        answer:
          "Gunakan tautan pendaftaran resmi yang tertera di halaman detail lowongan, verifikasi alamat perusahaan sebelum datang wawancara, dan hindari tawaran kerja yang meminta transfer uang jaminan atau biaya tes.",
      },
    ],
  },
};

export interface ActiveJobRow {
  slug: string;
  title: string;
  company_name: string | null;
  company_logo: string | null;
  location: string | null;
  city: string | null;
  province: string | null;
  employment_type: string | null;
  description: string | null;
  source_url: string | null;
  apply_url: string | null;
  published_at: string | null;
  updated_at: string | null;
}

export type CategoryIconName =
  | "factory"
  | "package"
  | "file-text"
  | "shopping-bag"
  | "wrench"
  | "laptop";

export interface JobCategoryDef {
  slug: string;
  name: string;
  icon: CategoryIconName;
  shortDesc: string;
  description: string;
  searchQuery: string;
  keywords: string[];
}

export const JOB_CATEGORIES: JobCategoryDef[] = [
  {
    slug: "manufaktur-pabrik",
    name: "Manufaktur & Pabrik",
    icon: "factory",
    shortDesc: "Operator, QA, Teknisi",
    description:
      "Kumpulan lowongan kerja manufaktur dan pabrik terbaru di Indonesia, mulai dari Operator Produksi, Quality Control (QC), QA, hingga Teknisi Mesin.",
    searchQuery: "Operator Produksi",
    keywords: [
      "operator",
      "produksi",
      "pabrik",
      "manufaktur",
      "quality control",
      "qc",
      "qa",
      "assembly",
      "machining",
      "welder",
      "forklift",
      "ppic",
    ],
  },
  {
    slug: "gudang-logistik",
    name: "Gudang & Logistik",
    icon: "package",
    shortDesc: "Staff Gudang, Driver",
    description:
      "Temukan lowongan kerja gudang, logistik, ekspedisi, kurir, driver, dan supply chain terbaru dari perusahaan resmi di seluruh Indonesia.",
    searchQuery: "Gudang",
    keywords: [
      "gudang",
      "warehouse",
      "logistik",
      "logistics",
      "driver",
      "supir",
      "kurir",
      "delivery",
      "ekspedisi",
      "supply chain",
      "inventory",
      "hub lead",
      "shift lead",
      "packer",
      "sorting",
    ],
  },
  {
    slug: "administrasi",
    name: "Administrasi & Perkantoran",
    icon: "file-text",
    shortDesc: "Admin, Data Entry, HR",
    description:
      "Daftar lowongan kerja administrasi, staff kantor, data entry, finance, accounting, dan HRD terbaru untuk lulusan SMA/SMK, D3, hingga S1.",
    searchQuery: "Administrasi",
    keywords: [
      "admin",
      "administrasi",
      "data entry",
      "sekretaris",
      "hrd",
      "human resource",
      "finance",
      "accounting",
      "akuntansi",
      "staff kantor",
      "resepsionis",
      "back office",
      "payroll",
    ],
  },
  {
    slug: "ritel-penjualan",
    name: "Ritel & Penjualan",
    icon: "shopping-bag",
    shortDesc: "Kasir, Pramuniaga, SPG",
    description:
      "Info lowongan kerja ritel, sales, marketing, kasir, pramuniaga, shopkeeper, SPG/SPB, dan customer service terbaru di berbagai kota Indonesia.",
    searchQuery: "Sales",
    keywords: [
      "sales",
      "kasir",
      "cashier",
      "pramuniaga",
      "spg",
      "spb",
      "retail",
      "ritel",
      "shopkeeper",
      "store",
      "marketing",
      "account executive",
      "merchandiser",
      "customer service",
      "barista",
      "host live",
    ],
  },
  {
    slug: "teknik-otomotif",
    name: "Teknik & Otomotif",
    icon: "wrench",
    shortDesc: "Mekanik, Maintenance",
    description:
      "Lowongan kerja bidang teknik, otomotif, mekanik, maintenance, listrik, sipil, dan engineering terbaru dari perusahaan terpercaya di Indonesia.",
    searchQuery: "Teknisi",
    keywords: [
      "teknisi",
      "teknik",
      "mekanik",
      "mechanic",
      "maintenance",
      "engineer",
      "engineering",
      "otomotif",
      "listrik",
      "elektro",
      "electrical",
      "sipil",
      "civil",
      "hvac",
      "bengkel",
    ],
  },
  {
    slug: "teknologi-it",
    name: "Teknologi & IT",
    icon: "laptop",
    shortDesc: "Staff IT, Developer, Desain",
    description:
      "Peluang karier bidang teknologi informasi, software developer, IT support, UI/UX, desain grafis, dan digital marketing terbaru di Indonesia.",
    searchQuery: "IT",
    keywords: [
      "developer",
      "programmer",
      "software",
      "frontend",
      "front-end",
      "backend",
      "back-end",
      "fullstack",
      "it support",
      "staff it",
      "devops",
      "data analyst",
      "ui/ux",
      "desain grafis",
      "graphic design",
      "network",
      "cyber",
      "system analyst",
    ],
  },
];

export function matchesCategory(job: ActiveJobRow, category: JobCategoryDef): boolean {
  const haystack = `${decodeHtmlEntities(job.title)} ${decodeHtmlEntities(job.description || "").slice(0, 260)}`.toLowerCase();
  return category.keywords.some((kw) => haystack.includes(kw));
}

export function slugifyCity(value: string): string {
  return decodeHtmlEntities(value)
    .toLowerCase()
    .replace(/^(kota|kabupaten|kab\.?)\s+/i, "")
    .replace(/^(adm\.?|administrasi)\s+/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function cleanCityDisplayName(value: string): string {
  const cleaned = decodeHtmlEntities(value)
    .replace(/^(kota|kabupaten|kab\.?)\s+/i, "")
    .replace(/^(adm\.?|administrasi)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  // Title-case ALL CAPS city names (e.g. "JAKARTA SELATAN" -> "Jakarta Selatan")
  if (cleaned === cleaned.toUpperCase()) {
    return cleaned
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return cleaned;
}

export interface CityBucket {
  slug: string;
  name: string;
  province: string | null;
  seoDescription?: string;
  jobs: ActiveJobRow[];
}

const INDUSTRIAL_HUBS: Array<{
  slug: string;
  name: string;
  province: string;
  seoDescription: string;
  pattern: RegExp;
}> = [
  {
    slug: "cikarang",
    name: "Cikarang",
    province: "Kab. Bekasi, Jawa Barat",
    seoDescription:
      "Daftar lowongan kerja PT Cikarang terbaru di kawasan industri Jababeka, MM2100, EJIP, Delta Silicon, dan Lippo Cikarang. Cek posisi Operator Produksi, Teknisi, Warehouse, hingga Engineering dari sumber rekrutmen resmi bebas biaya.",
    pattern: /\b(cikarang|jababeka|mm2100|ejip|delta silicon|lippo cikarang|cibitung|serang baru)\b/i,
  },
];

export function groupJobsByCity(jobs: ActiveJobRow[], minJobs = 3): CityBucket[] {
  const map = new Map<string, CityBucket>();

  for (const job of jobs) {
    const rawCity = (job.city || "").trim();
    if (!rawCity || /belum dicantumkan|tidak dicantumkan|indonesia/i.test(rawCity)) {
      continue;
    }
    const slug = slugifyCity(rawCity);
    const name = cleanCityDisplayName(rawCity);
    if (!slug || !name || slug.length < 3) continue;

    let bucket = map.get(slug);
    if (!bucket) {
      bucket = {
        slug,
        name,
        province: job.province ? decodeHtmlEntities(job.province).trim() : null,
        jobs: [],
      };
      map.set(slug, bucket);
    }
    bucket.jobs.push(job);
  }

  // Tambahkan halaman khusus kawasan industri (seperti Cikarang: Jababeka, MM2100, EJIP, Delta Silicon)
  for (const hub of INDUSTRIAL_HUBS) {
    if (map.has(hub.slug)) continue;
    const matched = jobs.filter((job) =>
      hub.pattern.test(
        `${decodeHtmlEntities(job.location || "")} ${decodeHtmlEntities(job.city || "")} ${decodeHtmlEntities(job.title || "")}`
      )
    );
    if (matched.length >= minJobs) {
      map.set(hub.slug, {
        slug: hub.slug,
        name: hub.name,
        province: hub.province,
        seoDescription: hub.seoDescription,
        jobs: matched,
      });
    }
  }

  return Array.from(map.values())
    .filter((b) => b.jobs.length >= minJobs)
    .sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
}

const logoValidityCache = new Map<string, boolean>();
let cachedActiveJobsPromise: Promise<ActiveJobRow[]> | null = null;

async function isImageUrlReachable(url: string): Promise<boolean> {
  if (logoValidityCache.has(url)) {
    return logoValidityCache.get(url)!;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timer);

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const ok = res.ok && (!contentType || contentType.startsWith("image/"));
    logoValidityCache.set(url, ok);
    return ok;
  } catch {
    logoValidityCache.set(url, false);
    return false;
  }
}

export async function sanitizeBrokenLogos<T extends { company_logo?: string | null }>(
  jobs: T[]
): Promise<T[]> {
  const uniqueUrls = Array.from(
    new Set(
      jobs
        .map((j) => (j.company_logo || "").trim())
        .filter((u) => /^https?:\/\//i.test(u))
    )
  );

  const CONCURRENCY = 20;
  for (let i = 0; i < uniqueUrls.length; i += CONCURRENCY) {
    const batch = uniqueUrls.slice(i, i + CONCURRENCY);
    await Promise.all(batch.map((url) => isImageUrlReachable(url)));
  }

  return jobs.map((job) => {
    const logo = (job.company_logo || "").trim();
    if (!logo) return job;
    if (/^https?:\/\//i.test(logo) && !logoValidityCache.get(logo)) {
      return { ...job, company_logo: null };
    }
    return job;
  });
}

export async function fetchAllActiveJobs(): Promise<ActiveJobRow[]> {
  if (cachedActiveJobsPromise) {
    return cachedActiveJobsPromise;
  }

  cachedActiveJobsPromise = (async () => {
    const todayWib = getJakartaToday();
    const rows = await fetchAllSupabaseRows<ActiveJobRow>((from, to) =>
      supabase
        .from("jobs")
        .select(
          "slug,title,company_name,company_logo,location,city,province,employment_type,description,source_url,apply_url,published_at,updated_at"
        )
        .eq("status", "published")
        .not("slug", "is", null)
        .not("published_at", "is", null)
        .not("deadline", "is", null)
        .gte("deadline", todayWib)
        .order("published_at", { ascending: false })
        .order("slug", { ascending: true })
        .range(from, to)
    );

    const seen = new Set<string>();
    const deduped = rows.filter((job) => {
      const slug = (job.slug || "").trim();
      if (!slug || seen.has(slug)) return false;
      seen.add(slug);
      return true;
    });

    return sanitizeBrokenLogos(deduped);
  })();

  return cachedActiveJobsPromise;
}
