import { initJobBookmarks } from "./bookmarks";

const canonical = document.querySelector<HTMLLinkElement>(
  'link[rel="canonical"]'
);

const currentPath = location.pathname.replace(/\/+$/, "");

if (currentPath === "/lowongan/detail") {
  const slug = (new URLSearchParams(location.search).get("slug") || "").trim();

  if (slug) {
    const canonicalHref = new URL(
      `/lowongan/${encodeURIComponent(slug)}/`,
      location.origin
    ).href;

    canonical?.setAttribute("href", canonicalHref);

    document
      .querySelector('meta[property="og:url"]')
      ?.setAttribute("content", canonicalHref);
  }
}

const VISIT_COOLDOWN_MS = 60_000;
const VISITED_PATHS_KEY = "ilk_visited_paths";
const LAST_PING_KEY = "ilk_last_visit_ping";

const shouldSendVisit = (path: string): boolean => {
  try {
    const now = Date.now();
    const lastPing = Number(sessionStorage.getItem(LAST_PING_KEY) || "0");
    if (lastPing && now - lastPing < VISIT_COOLDOWN_MS) {
      return false;
    }

    const raw = sessionStorage.getItem(VISITED_PATHS_KEY);
    const visited: string[] = raw ? JSON.parse(raw) : [];
    if (visited.includes(path)) {
      return false;
    }

    visited.push(path);
    sessionStorage.setItem(VISITED_PATHS_KEY, JSON.stringify(visited.slice(-30)));
    sessionStorage.setItem(LAST_PING_KEY, String(now));
    return true;
  } catch {
    return true;
  }
};

const sendVisit = () => {
  try {
    if (navigator.webdriver) return;
    const normalizedPath = location.pathname || "/";
    if (!shouldSendVisit(normalizedPath)) return;

    const ua = navigator.userAgent;
    const device = /tablet|ipad/i.test(ua)
      ? "Tablet"
      : /mobile|android|iphone/i.test(ua)
        ? "Mobile"
        : "Desktop";

    void fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: normalizedPath,
        referrer: document.referrer,
        device,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
};

if ("requestIdleCallback" in window) {
  window.requestIdleCallback(sendVisit, { timeout: 3000 });
} else {
  setTimeout(sendVisit, 1500);
}

const scrollTopBtn = document.querySelector<HTMLButtonElement>("#scroll-top-btn");
if (scrollTopBtn) {
  const toggleBtn = () => {
    scrollTopBtn.hidden = window.scrollY < 480;
  };
  window.addEventListener("scroll", toggleBtn, { passive: true });
  scrollTopBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

const applyCompanyLogoFallback = (img: HTMLImageElement) => {
  const box = img.closest(".company-logo, .detail-logo");
  if (!box) return;
  const initials = (img.dataset.initials || "PT").trim() || "PT";
  const tone = img.dataset.tone || "0";
  box.classList.add("is-fallback");
  box.setAttribute("data-logo-tone", tone);
  const badge = document.createElement("span");
  badge.className = "logo-monogram";
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = initials;
  img.replaceWith(badge);
};

const initCompanyLogoFallbacks = () => {
  const selector = ".company-logo img, .detail-logo img";
  for (const img of document.querySelectorAll<HTMLImageElement>(selector)) {
    if (img.complete && img.naturalWidth === 0) {
      applyCompanyLogoFallback(img);
    }
  }
  document.addEventListener(
    "error",
    (e) => {
      const target = e.target;
      if (target instanceof HTMLImageElement && target.matches(selector)) {
        applyCompanyLogoFallback(target);
      }
    },
    true
  );
};

initCompanyLogoFallbacks();
initJobBookmarks();

const loadAdSense = () => {
  if (navigator.webdriver) return;
  if (document.querySelector('script[data-adsense="1"]')) return;
  const s = document.createElement("script");
  s.async = true;
  s.src =
    "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5688619397789698";
  s.crossOrigin = "anonymous";
  s.dataset.adsense = "1";
  document.head.appendChild(s);
};

let adLoaded = false;
const triggerAdSense = () => {
  if (adLoaded) return;
  adLoaded = true;
  loadAdSense();
};

for (const evt of ["pointerdown", "scroll", "keydown", "touchstart"] as const) {
  window.addEventListener(evt, triggerAdSense, { once: true, passive: true });
}
window.addEventListener(
  "load",
  () => {
    setTimeout(triggerAdSense, 4000);
  },
  { once: true }
);
