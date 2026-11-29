const LITE_ORIGIN = "https://liteapks.com";

const CREATOR = "👨‍💻 SHADOW MOVIE X MAIN OWNER 👨‍💻";

const BLOCKED_SLUGS = new Set([
  "",
  "/",
  "browse-apps-games",
  "about-liteapks-team",
  "advertiser",
  "contact",
  "modding-job",
  "modding-required",
  "report",
  "dmca",
  "privacy-policy",
  "terms-of-use",
  "faq",
  "about",
]);

const BLOCKED_TITLES = new Set([
  "browse",
  "about us",
  "advertiser",
  "contact",
  "modding job",
  "modding required",
  "report",
  "dmca",
  "privacy policy",
  "terms of use",
  "games",
  "apps",
  "news",
]);

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  Referer: `${LITE_ORIGIN}/`,
};

function decodeHtml(str = "") {
  return String(str || "")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    })
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&bull;/gi, "•")
    .replace(/&starf;/gi, "★")
    .trim();
}

function stripTags(html = "") {
  return decodeHtml(String(html || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTitle(raw = "") {
  const t = stripTags(raw)
    .replace(/^Download:\s*/i, "")
    .replace(/^Download\s+/i, "")
    .replace(/\s+APK\s+Download.*$/i, "")
    .replace(/\s+MOD\s+APK.*$/i, "")
    .replace(/\s+for\s+Android.*$/i, "")
    .replace(/\s*\|\s*LITEAPKS.*$/i, "")
    .replace(/\s*-\s*LITEAPKS.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return t || stripTags(raw);
}

function toAbsUrl(href = "", base = LITE_ORIGIN) {
  if (!href) return null;
  try {
    const u = new URL(String(href).trim(), base);
    if (!/^https?:$/i.test(u.protocol)) return null;
    return u.toString();
  } catch (_) {
    return null;
  }
}

function extractSize(text = "") {
  const m = String(text || "").match(/(\d+(?:\.\d+)?\s*(?:GB|MB|KB|G|M|K))\b/i);
  if (!m) return null;
  const raw = m[1].replace(/\s+/g, "").toUpperCase();
  if (/^0(?:\.0+)?(?:GB|MB|KB|G|M|K)$/.test(raw)) return null;
  if (raw.endsWith("G")) return `${raw.slice(0, -1)} GB`;
  if (raw.endsWith("M")) return `${raw.slice(0, -1)} MB`;
  if (raw.endsWith("K")) return `${raw.slice(0, -1)} KB`;
  return raw.replace(/(GB|MB|KB)$/, " $1");
}

function extractVersion(text = "") {
  const m = String(text || "").match(/\bv?(\d+(?:\.\d+){1,4}(?:[-._a-zA-Z0-9]+)?)\b/i);
  if (!m) return null;
  const ver = m[1].trim();
  if (!/^\d+(?:\.\d+){1,4}/.test(ver)) return null;
  return ver;
}

function isValidItem(title = "", urlStr = "") {
  const cleanT = cleanTitle(title);
  if (!cleanT || cleanT.length < 2 || cleanT.length > 140) return false;
  if (BLOCKED_TITLES.has(cleanT.toLowerCase())) return false;

  try {
    const u = new URL(urlStr);
    if (!/(^|\.)liteapks\.com$/i.test(u.hostname)) return false;
    const p = u.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    const slug = p.replace(/\.html$/i, "");
    if (BLOCKED_SLUGS.has(p) || BLOCKED_SLUGS.has(slug)) return false;
    if (/^(?:games|apps|news|browse|category|tag|page|search|download)(?:\/|$)/i.test(p)) return false;
    if (/\.(?:jpg|jpeg|png|webp|gif|css|js|svg|ico|xml|json|apk|xapk|zip)$/i.test(p)) return false;
    return /^[a-z0-9-]+(?:\.html)?$/i.test(p);
  } catch (_) {
    return false;
  }
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      headers: DEFAULT_HEADERS,
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status} for ${url}`);
    }
    const html = await res.text();
    return { html, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

function parseSearchResults(html, baseUrl = LITE_ORIGIN) {
  const results = [];
  const seen = new Set();

  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const absUrl = toAbsUrl(m[1], baseUrl);
    if (!absUrl || seen.has(absUrl)) continue;

    const inner = m[2] || "";
    const titleAttr = inner.match(/(?:title|alt)=["']([^"']{2,160})["']/i);
    const title = cleanTitle(titleAttr?.[1] || inner);

    if (!isValidItem(title, absUrl)) continue;

    const imgMatch = inner.match(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i);
    let image = imgMatch ? toAbsUrl(imgMatch[1], baseUrl) : null;
    if (image && /android\.ico|favicon|logo/i.test(image)) image = null;

    const size = extractSize(inner);
    const version = extractVersion(inner);

    seen.add(absUrl);
    results.push({
      title,
      ...(version ? { version } : {}),
      ...(size ? { size } : {}),
      url: absUrl,
      image,
    });
  }

  return results;
}

function pickBestMatch(list = [], query = "") {
  if (!Array.isArray(list) || list.length === 0) return null;
  const qLower = String(query || "").trim().toLowerCase();
  if (!qLower || qLower === "new") return list[0];

  const exact = list.find((it) => it.title.toLowerCase() === qLower);
  if (exact) return exact;

  const starts = list.find((it) => it.title.toLowerCase().startsWith(qLower));
  if (starts) return starts;

  const includes = list.find((it) => it.title.toLowerCase().includes(qLower));
  if (includes) return includes;

  return list[0];
}

async function searchLiteApks(query) {
  const trimmed = String(query || "").trim();
  const isNew = trimmed.toLowerCase() === "new";

  const pagesToTry = isNew
    ? [`${LITE_ORIGIN}/games/page/1`, `${LITE_ORIGIN}/`]
    : [
        `${LITE_ORIGIN}/?s=${encodeURIComponent(trimmed)}`,
        `${LITE_ORIGIN}/search/${encodeURIComponent(trimmed)}`,
        `${LITE_ORIGIN}/games/page/1`,
      ];

  let fallbackAll = [];

  for (const target of pagesToTry) {
    try {
      const { html, finalUrl } = await fetchHtml(target);
      const parsed = parseSearchResults(html, finalUrl);
      if (parsed.length === 0) continue;

      if (isNew) return parsed;
      if (target.includes("?s=") || target.includes("/search/")) return parsed;

      fallbackAll = parsed;
      const qLower = trimmed.toLowerCase();
      const matched = parsed.filter((g) => g.title.toLowerCase().includes(qLower));
      if (matched.length > 0) return matched;
    } catch (_) {}
  }

  if (!isNew && fallbackAll.length > 0) {
    const qLower = trimmed.toLowerCase();
    return fallbackAll.filter((g) => g.title.toLowerCase().includes(qLower));
  }

  return [];
}

async function resolveItemPage(queryOrUrl) {
  const trimmed = String(queryOrUrl || "").trim();
  if (/^https?:\/\//i.test(trimmed) && isValidItem("Item", trimmed)) {
    const { html, finalUrl } = await fetchHtml(trimmed);
    return { url: finalUrl, html };
  }

  const list = await searchLiteApks(trimmed);
  if (!list.length) {
    throw new Error(`No item found for query: ${trimmed}`);
  }

  const best = pickBestMatch(list, trimmed);
  const page = await fetchHtml(best.url);
  return { url: page.finalUrl, html: page.html };
}

function parseItemInfo(html, pageUrl) {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const rawTitle = h1Match?.[1] || ogTitle?.[1] || titleTag?.[1] || "";
  const title = cleanTitle(rawTitle);
  const version = extractVersion(rawTitle) || null;

  const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const postImg = html.match(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']*\/wp-content\/uploads\/[^"']+)["']/i);
  let image = toAbsUrl(ogImg?.[1] || postImg?.[1] || "", pageUrl);
  if (image && /android\.ico|favicon/i.test(image)) image = null;

  const metaDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const descMatch = html.match(/<div[^>]*class="[^"]*(?:description|content|entry|post)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const description = stripTags(descMatch?.[1] || metaDesc?.[1] || "");

  const size = extractSize(stripTags(rawTitle) + " " + description);

  const ssSet = new Set();
  for (const m of html.matchAll(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/gi)) {
    const abs = toAbsUrl(m[1], pageUrl);
    if (!abs) continue;
    if (/\/wp-content\/uploads\//i.test(abs) && !/(?:android\.ico|favicon|avatar|logo|icon|150x150)/i.test(abs)) {
      ssSet.add(abs);
    }
  }
  if (image) ssSet.add(image);

  const screenshots = [...ssSet].slice(0, 12);

  return {
    url: pageUrl,
    title,
    ...(version ? { version } : {}),
    ...(size ? { size } : {}),
    description,
    image,
    screenshots,
    ss: screenshots,
    totalScreenshots: screenshots.length,
  };
}

function extractDirectBinaryUrls(html = "", baseUrl = LITE_ORIGIN) {
  const found = [];
  const seen = new Set();
  const unescaped = String(html || "").replace(/\\\//g, "/").replace(/&amp;/gi, "&");

  for (const m of unescaped.matchAll(/https?:\/\/[^\s"'<>`\\)]+/gi)) {
    const raw = m[0].trim().replace(/[,;]+$/, "");
    if (seen.has(raw)) continue;
    if (
      /download\.liteapks\.dev/i.test(raw) ||
      /\.(?:apk|xapk|apks|zip|rar|7z|obb)(?:[?#]|$)/i.test(raw)
    ) {
      seen.add(raw);
      found.push(raw);
    }
  }

  for (const m of unescaped.matchAll(/(?:href|src|data-href|data-url|data-download)\s*[:=]\s*["']([^"']+)["']/gi)) {
    const abs = toAbsUrl(m[1], baseUrl);
    if (!abs || seen.has(abs)) continue;
    if (
      /download\.liteapks\.dev/i.test(abs) ||
      /\.(?:apk|xapk|apks|zip|rar|7z|obb)(?:[?#]|$)/i.test(abs)
    ) {
      seen.add(abs);
      found.push(abs);
    }
  }

  return found;
}

function extractVariantLinksFromDownloadPage(dlHtml, dlPageUrl, fallbackVersion = null, fallbackSize = null) {
  const variants = [];
  const seen = new Set();

  for (const m of dlHtml.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const abs = toAbsUrl(m[1], dlPageUrl);
    if (!abs || seen.has(abs) || abs === dlPageUrl) continue;

    const label = stripTags(m[2] || "");
    const isVariantPage = /\/download\/[^/?#]+\/\d+(?:[/?#]|$)/i.test(abs);
    const isDirectFile =
      /download\.liteapks\.dev/i.test(abs) ||
      /\.(?:apk|xapk|apks|zip|rar|7z|obb)(?:[?#]|$)/i.test(abs);

    if (!isVariantPage && !isDirectFile) continue;

    seen.add(abs);
    const size = extractSize(label) || fallbackSize || null;
    const version = extractVersion(label) || fallbackVersion || null;
    const cleanName = label
      .replace(/^DOWNLOAD\s+APK\s*/i, "")
      .replace(/\s*\|\s*\d+(?:\.\d+)?\s*(?:GB|MB|KB)\s*$/i, "")
      .trim() || (isDirectFile ? "Direct APK" : "Download Variant");

    variants.push({
      name: cleanName,
      ...(version ? { version } : {}),
      ...(size ? { size } : {}),
      url: abs,
    });
  }

  return variants;
}

async function parseItemDownloads(html, pageUrl, titleFallback = "", versionFallback = null, sizeFallback = null) {
  const downloads = [];
  const seen = new Set();
  let dlPageUrl = null;

  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const abs = toAbsUrl(m[1], pageUrl);
    if (!abs || seen.has(abs) || abs === pageUrl) continue;

    const label = stripTags(m[2] || "");
    const isDownloadSubpage = /\/download\/[^/?#]+(?:\/|$|\?)/i.test(abs);
    const looksLikeDl =
      isDownloadSubpage ||
      /\bdownload\b/i.test(label) ||
      /download\.liteapks\.dev/i.test(abs) ||
      /\.(?:apk|xapk|apks|zip|rar|7z)(?:[?#]|$)/i.test(abs);

    if (!looksLikeDl) continue;
    if (isValidItem(label, abs)) continue;

    seen.add(abs);
    const size = extractSize(label) || sizeFallback || null;
    const version = extractVersion(label) || versionFallback || null;
    if (!dlPageUrl && isDownloadSubpage) dlPageUrl = abs;

    downloads.push({
      name: label || "Download APK",
      ...(version ? { version } : {}),
      ...(size ? { size } : {}),
      url: abs,
    });
  }

  let variants = [];
  let directUrls = extractDirectBinaryUrls(html, pageUrl);

  if (dlPageUrl) {
    try {
      const { html: dlHtml, finalUrl } = await fetchHtml(dlPageUrl);
      variants = extractVariantLinksFromDownloadPage(dlHtml, finalUrl, versionFallback, sizeFallback);
      directUrls.push(...extractDirectBinaryUrls(dlHtml, finalUrl));

      for (const v of variants.filter((x) => /\/download\/[^/?#]+\/\d+/i.test(x.url)).slice(0, 4)) {
        try {
          const { html: varHtml, finalUrl: varFinal } = await fetchHtml(v.url);
          const vDirects = extractDirectBinaryUrls(varHtml, varFinal);
          if (vDirects.length > 0 && !v.directUrl) {
            v.directUrl = vDirects[0];
          }
          directUrls.push(...vDirects);
        } catch (_) {}
      }
    } catch (_) {}
  }

  directUrls = [...new Set(directUrls)];
  const merged = [];
  const mSeen = new Set();

  for (const v of variants) {
    if (!mSeen.has(v.url)) {
      mSeen.add(v.url);
      merged.push(v);
    }
  }

  for (const dUrl of directUrls) {
    if (!mSeen.has(dUrl)) {
      mSeen.add(dUrl);
      merged.push({
        name: "Direct APK",
        ...(versionFallback ? { version: versionFallback } : {}),
        ...(sizeFallback ? { size: sizeFallback } : {}),
        url: dUrl,
      });
    }
  }

  for (const d of downloads) {
    if (!mSeen.has(d.url)) {
      mSeen.add(d.url);
      merged.push(d);
    }
  }

  const directUrl = directUrls[0] || null;
  const primaryUrl = directUrl || merged[0]?.url || dlPageUrl || null;
  const primaryVersion =
    merged.find((d) => d.version)?.version || versionFallback || null;
  const primarySize =
    merged.find((d) => d.size)?.size || sizeFallback || null;

  return {
    gamePageUrl: pageUrl,
    ...(dlPageUrl ? { downloadPageUrl: dlPageUrl } : {}),
    title: titleFallback || null,
    ...(primaryVersion ? { version: primaryVersion } : {}),
    ...(primarySize ? { size: primarySize } : {}),
    directUrl,
    dl: primaryUrl,
    downloadUrl: primaryUrl,
    variants: merged,
    downloads: merged,
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const q = (url.searchParams.get("q") || url.searchParams.get("search") || "").trim();
    const targetUrl = (url.searchParams.get("url") || "").trim();

    try {
      if (pathname === "/") {
        return jsonResponse({
          creator: CREATOR,
          ok: true,
          source: LITE_ORIGIN,
          endpoints: {
            search: "/search?q=new or /search?q=<game_or_app>",
            info: "/info?q=<game_or_app> or /info?url=<liteapks_url>",
            dl: "/dl?q=<game_or_app> or /dl?url=<liteapks_url>",
          },
        });
      }

      if (pathname === "/search") {
        if (!q) {
          return jsonResponse({ creator: CREATOR, ok: false, error: "Missing query parameter 'q'" }, 400);
        }

        const results = await searchLiteApks(q);
        const isNew = q.toLowerCase() === "new";

        return jsonResponse({
          creator: CREATOR,
          ok: true,
          source: LITE_ORIGIN,
          endpoint: "/search",
          query: q,
          ...(isNew ? { category: "new" } : {}),
          total: results.length,
          results,
        });
      }

      if (pathname === "/info") {
        const input = targetUrl || q;
        if (!input) {
          return jsonResponse({ creator: CREATOR, ok: false, error: "Missing 'q' or 'url'" }, 400);
        }

        const resolved = await resolveItemPage(input);
        const info = parseItemInfo(resolved.html, resolved.url);

        return jsonResponse({
          creator: CREATOR,
          ok: true,
          source: LITE_ORIGIN,
          endpoint: "/info",
          query: q || input,
          ...info,
        });
      }

      if (pathname === "/dl") {
        const input = targetUrl || q;
        if (!input) {
          return jsonResponse({ creator: CREATOR, ok: false, error: "Missing 'q' or 'url'" }, 400);
        }

        const resolved = await resolveItemPage(input);
        const info = parseItemInfo(resolved.html, resolved.url);
        const dlInfo = await parseItemDownloads(
          resolved.html,
          resolved.url,
          info.title,
          info.version || null,
          info.size || null
        );

        return jsonResponse({
          creator: CREATOR,
          ok: Boolean(dlInfo.dl),
          source: LITE_ORIGIN,
          endpoint: "/dl",
          query: q || input,
          ...dlInfo,
        });
      }

      return jsonResponse({ creator: CREATOR, ok: false, error: "Endpoint not found" }, 404);
    } catch (err) {
      return jsonResponse(
        {
          creator: CREATOR,
          ok: false,
          error: err.message || "Internal error",
        },
        500
      );
    }
  },
};
