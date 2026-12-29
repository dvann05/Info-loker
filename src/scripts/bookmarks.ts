export interface SavedJobItem {
  slug: string;
  title: string;
  company_name: string;
  location: string;
  employment_type: string;
  saved_at: string;
}

const STORAGE_KEY = "ilk_saved_jobs_v1";
const MAX_SAVED = 60;

export function getSavedJobs(): SavedJobItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.slug === "string" && item.slug.trim());
  } catch {
    return [];
  }
}

function writeSavedJobs(items: SavedJobItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_SAVED)));
  } catch {}
}

export function isJobSaved(slug: string): boolean {
  return getSavedJobs().some((item) => item.slug === slug);
}

export function toggleSavedJob(job: Omit<SavedJobItem, "saved_at">): boolean {
  const current = getSavedJobs();
  const exists = current.some((item) => item.slug === job.slug);
  if (exists) {
    writeSavedJobs(current.filter((item) => item.slug !== job.slug));
    return false;
  }
  const next: SavedJobItem[] = [
    { ...job, saved_at: new Date().toISOString() },
    ...current,
  ];
  writeSavedJobs(next);
  return true;
}

export function syncBookmarkButtons(root: ParentNode = document): void {
  const savedSet = new Set(getSavedJobs().map((item) => item.slug));
  root.querySelectorAll<HTMLButtonElement>("[data-bookmark-slug]").forEach((btn) => {
    const slug = btn.dataset.bookmarkSlug || "";
    const active = savedSet.has(slug);
    btn.classList.toggle("is-saved", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.setAttribute("aria-label", active ? "Hapus dari tersimpan" : "Simpan lowongan");
    const label = btn.querySelector<HTMLElement>("[data-bookmark-label]");
    if (label) {
      label.textContent = active ? "Tersimpan" : "Simpan";
    }
  });

  const savedCount = savedSet.size;
  document.querySelectorAll<HTMLElement>("[data-saved-count]").forEach((el) => {
    el.textContent = String(savedCount);
  });
}

let bound = false;

export function initJobBookmarks(onChange?: (saved: SavedJobItem[]) => void): void {
  syncBookmarkButtons();

  if (bound) return;
  bound = true;

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>("[data-bookmark-slug]");
    if (!btn) return;

    event.preventDefault();
    const slug = (btn.dataset.bookmarkSlug || "").trim();
    if (!slug) return;

    toggleSavedJob({
      slug,
      title: btn.dataset.bookmarkTitle || "Lowongan Kerja",
      company_name: btn.dataset.bookmarkCompany || "Perusahaan",
      location: btn.dataset.bookmarkLocation || "Indonesia",
      employment_type: btn.dataset.bookmarkType || "Penuh Waktu",
    });

    syncBookmarkButtons();
    if (onChange) onChange(getSavedJobs());
    window.dispatchEvent(new CustomEvent("ilk:bookmarks-changed"));
  });
}
