const LITE_ORIGIN = "https://liteapks.com";

const CREATOR = "👨‍💻 SHADOW MOVIE X MAIN OWNER 👨‍💻";

const IGNORED_PATHS = new Set([
  "",
  "/",
  "/apps",
  "/games",
  "/news",
  "/browse",
  "/faq.html",
  "/dmca.html",
  "/privacy-policy.html",
  "/terms-of-use.html",
  "/contact.html",
  "/about.html",
]);

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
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
    .trim();
}

function stripTags(html = "") {
  return decodeHtml(String(html || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTitle(raw = "") {
  const t = stripTags(raw)
    .replace(/^Download\s+/i, "")
    .replace(/\s+APK\s+Download.*$/i, "")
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
  if (raw.endsWith("G")) return `${raw.slice(0, -1)} GB`;
  if (raw.endsWith("M")) return `${raw.slice(0, -1)} MB`;
  if (raw.endsWith("K")) return `${raw.slice(0, -1)} KB`;
  return raw.replace(/(GB|MB|KB)$/, " $1");
}

function isItemPageUrl(urlStr = "") {
  try {
    const u = new URL(urlStr);
    if (!/(^|\.)liteapks\.com$/i.test(u.hostname)) return false;
    const p = u.pathname.toLowerCase().replace(/\/+$/, "") || "/";
    if (IGNORED_PATHS.has(p)) return false;
    if (/^\/(?:games|apps|news|browse|category|tag|page)(?:\/|$)/i.test(p)) return false;
    if (/\.(?:jpg|jpeg|png|webp|gif|css|js|svg|ico|xml|json)$/i.test(p)) return false;
    return /^\/[a-z0-9-]+(?:\.html)?$/i.test(p);
  } catch (_) {
    return false;
  }
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: DEFAULT_HEADERS,
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${url}`);
  }
  const html = await res.text();
  return { html, finalUrl: res.url || url };
}

function parseSearchResults(html, baseUrl = LITE_ORIGIN) {
  const results = [];
  const seen = new Set();

  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const absUrl = toAbsUrl(m[1], baseUrl);
    if (!absUrl || !isItemPageUrl(absUrl) || seen.has(absUrl)) continue;

    const inner = m[2] || "";
    const titleAttr = inner.match(/(?:title|alt)=["']([^"']{2,160})["']/i);
    const title = cleanTitle(titleAttr?.[1] || inner);
    if (!title || title.length < 2 || title.length > 140) continue;

    const imgMatch = inner.match(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i);
    const image = imgMatch ? toAbsUrl(imgMatch[1], baseUrl) : null;
    const size = extractSize(inner);

    seen.add(absUrl);
    results.push({
      title,
      ...(size ? { size } : {}),
      url: absUrl,
      image,
    });
  }

  return results;
}

async function resolveItemPage(queryOrUrl) {
  const trimmed = String(queryOrUrl || "").trim();
  if (/^https?:\/\//i.test(trimmed) && isItemPageUrl(trimmed)) {
    const { html, finalUrl } = await fetchHtml(trimmed);
    return { url: finalUrl, html };
  }

  if (trimmed.toLowerCase() === "new") {
    const { html, finalUrl } = await fetchHtml(`${LITE_ORIGIN}/games/page/1`);
    const list = parseSearchResults(html, finalUrl);
    if (!list.length) throw new Error("Could not load new games from LiteAPKs");
    const page = await fetchHtml(list[0].url);
    return { url: page.finalUrl, html: page.html };
  }

  const searchCandidates = [
    `${LITE_ORIGIN}/?s=${encodeURIComponent(trimmed)}`,
    `${LITE_ORIGIN}/search/${encodeURIComponent(trimmed)}`,
  ];

  let list = [];
  for (const sUrl of searchCandidates) {
    try {
      const { html, finalUrl } = await fetchHtml(sUrl);
      const parsed = parseSearchResults(html, finalUrl);
      if (parsed.length > 0) {
        list = parsed;
        break;
      }
    } catch (_) {}
  }

  if (!list.length) {
    const { html, finalUrl } = await fetchHtml(`${LITE_ORIGIN}/games/page/1`);
    const allGames = parseSearchResults(html, finalUrl);
    const qLower = trimmed.toLowerCase();
    list = allGames.filter((g) => g.title.toLowerCase().includes(qLower));
  }

  if (!list.length) {
    throw new Error(`No item found for query: ${trimmed}`);
  }

  const page = await fetchHtml(list[0].url);
  return { url: page.finalUrl, html: page.html };
}

function parseItemInfo(html, pageUrl) {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const title = cleanTitle(h1Match?.[1] || ogTitle?.[1] || titleTag?.[1] || "");

  const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const firstImg = html.match(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i);
  const image = toAbsUrl(ogImg?.[1] || firstImg?.[1] || "", pageUrl);

  const metaDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const descMatch = html.match(/<div[^>]*class="[^"]*(?:description|content|entry|post)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const description = stripTags(descMatch?.[1] || metaDesc?.[1] || "");

  const size = extractSize(stripTags(html));

  const ssSet = new Set();
  for (const m of html.matchAll(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/gi)) {
    const abs = toAbsUrl(m[1], pageUrl);
    if (!abs) continue;
    if (/(?:screenshot|screen|gallery|img|upload)/i.test(abs) && !/(?:logo|icon|avatar|favicon)/i.test(abs)) {
      ssSet.add(abs);
    }
  }
  if (image) ssSet.add(image);

  const screenshots = [...ssSet].slice(0, 12);

  return {
    url: pageUrl,
    title,
    ...(size ? { size } : {}),
    description,
    image,
    screenshots,
    ss: screenshots,
    totalScreenshots: screenshots.length,
  };
}

function parseItemDownloads(html, pageUrl, titleFallback = "", sizeFallback = null) {
  const downloads = [];
  const seen = new Set();

  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const abs = toAbsUrl(m[1], pageUrl);
    if (!abs || seen.has(abs)) continue;

    const label = stripTags(m[2] || "");
    const looksLikeDl =
      /\bdownload\b/i.test(label) ||
      /\/download\b|\bdl\b|\/get\b/i.test(abs) ||
      /\.(?:apk|xapk|apks|zip|rar|7z)(?:[?#]|$)/i.test(abs);

    if (!looksLikeDl) continue;
    if (/\/(?:games|apps|news|browse|faq|dmca|privacy)/i.test(abs)) continue;

    seen.add(abs);
    const size = extractSize(label) || sizeFallback || null;
    downloads.push({
      name: label || "Download",
      ...(size ? { size } : {}),
      url: abs,
    });
  }

  const dl = downloads[0]?.url || pageUrl;
  const primarySize = downloads.find((d) => d.size)?.size || sizeFallback || null;

  return {
    gamePageUrl: pageUrl,
    title: titleFallback || null,
    ...(primarySize ? { size: primarySize } : {}),
    dl,
    downloadUrl: dl,
    downloads,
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

        const isNew = q.toLowerCase() === "new";
        let results = [];

        if (isNew) {
          const { html, finalUrl } = await fetchHtml(`${LITE_ORIGIN}/games/page/1`);
          results = parseSearchResults(html, finalUrl);
        } else {
          const searchCandidates = [
            `${LITE_ORIGIN}/?s=${encodeURIComponent(q)}`,
            `${LITE_ORIGIN}/search/${encodeURIComponent(q)}`,
          ];
          for (const sUrl of searchCandidates) {
            try {
              const { html, finalUrl } = await fetchHtml(sUrl);
              const parsed = parseSearchResults(html, finalUrl);
              if (parsed.length > 0) {
                results = parsed;
                break;
              }
            } catch (_) {}
          }
          if (results.length === 0) {
            const { html, finalUrl } = await fetchHtml(`${LITE_ORIGIN}/games/page/1`);
            const allGames = parseSearchResults(html, finalUrl);
            const qLower = q.toLowerCase();
            results = allGames.filter((g) => g.title.toLowerCase().includes(qLower));
          }
        }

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
        const dlInfo = parseItemDownloads(resolved.html, resolved.url, info.title, info.size || null);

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
