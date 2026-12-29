const SUPABASE_URL = import.meta.env.PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;

export interface RestQueryResult<T> {
  data: T[] | null;
  count: number | null;
  error: Error | null;
}

/**
 * Lightweight PostgREST fetch helper for browser scripts.
 * Avoids shipping @supabase/supabase-js (~220 KB) to the client bundle.
 */
export async function querySupabaseRest<T>(
  table: string,
  params: URLSearchParams,
  options: { count?: boolean; range?: [number, number] } = {}
): Promise<RestQueryResult<T>> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return {
      data: null,
      count: null,
      error: new Error("Konfigurasi Supabase belum lengkap."),
    };
  }

  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    Accept: "application/json",
  };

  if (options.count) {
    headers.Prefer = "count=exact";
  }

  if (options.range) {
    headers["Range-Unit"] = "items";
    headers.Range = `${options.range[0]}-${options.range[1]}`;
  }

  try {
    const url = `${SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/${table}?${params.toString()}`;
    const response = await fetch(url, { headers });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      return {
        data: null,
        count: null,
        error: new Error(errText || `HTTP ${response.status}`),
      };
    }

    const data = (await response.json()) as T[];
    let count: number | null = null;
    const contentRange = response.headers.get("content-range");
    if (contentRange) {
      const totalPart = contentRange.split("/")[1];
      if (totalPart && totalPart !== "*") {
        const parsed = Number(totalPart);
        if (Number.isFinite(parsed)) count = parsed;
      }
    }

    return { data, count, error: null };
  } catch (err) {
    return {
      data: null,
      count: null,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}
