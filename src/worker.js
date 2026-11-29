const BASE_URL = "https://liteapks.com";
const CREATOR = "👨‍💻 SHADOW MOVIE X MAIN OWNER 👨‍💻";

const UA_LIST = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 13; SM-G998B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36"
];

function pickUA(seed = 0) {
  return UA_LIST[Math.abs(Number(seed) || 0) % UA_LIST.length];
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store"
    }
  });
}

function decodeHtml(str = "") {
  return String(str || "")
    .replace(/&#(\d+);/g, (_, n) => {
      const num = Number(n);
      return Number.isFinite(num) ? String.fromCharCode(num) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const num = parseInt(h, 16);
      return Number.isFinite(num) ? String.fromCharCode(num) : _;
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
  return decodeHtml(String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
}

function cleanTitle(str = "") {
  return decodeHtml(str)
    .replace(/^View\s+/i, "")
    .replace(/\s+details$/i, "")
    .trim();
}

function absUrl(href = "", base = BASE_URL) {
  if (!href) return null;
  const s = String(href).trim();
  if (!s || s.startsWith("#") || s.startsWith("javascript:") || s.startsWith("mailto:")) return null;
  try {
    return new URL(s, base).toString();
  } catch (_) {
    return null;
  }
}

function normalizeSize(raw = "") {
  if (!raw) return null;
  const m = String(raw).match(/(\d+(?:[.,]\d+)?)\s*(GB|MB|KB|G|M|K)\b/i);
  if (!m) return null;
  const val = m[1].replace(",", ".");
  if (/^0(?:\.0+)?$/.test(val)) return null;
  const unit = m[2].toUpperCase();
  if (unit === "G") return `${val} GB`;
  if (unit === "M") return `${val} MB`;
  if (unit === "K") return `${val} KB`;
  return `${val} ${unit}`;
}

function extractVersion(text = "") {
  const m = String(text || "").match(/\bv?(\d+(?:\.\d+){1,4}(?:[-_\s]?[a-zA-Z0-9]+)?)\b/i);
  if (!m) return null;
  let v = m[1].trim().replace(/\s+\d{1,4}$/, "").trim();
  if (!v || v === "0.5" || v === "1.4") return null;
  return v;
}

function isDirectApkUrl(u = "") {
  if (!u || typeof u !== "string") return false;
  return (
    /(?:apk|download)\.liteapks\.dev/i.test(u) ||
    /\.(?:apk|xapk|apks|zip|rar|7z|obb)(?:[?#]|$)/i.test(u)
  );
}

function isGateOrDirectUrl(u = "") {
  if (!u || typeof u !== "string") return false;
  return (
    isDirectApkUrl(u) ||
    /dl\.openmods\.org\/go\//i.test(u) ||
    /(?:download|dl|mirror|file|get_file|cdn)\b/i.test(u) && !/liteapks\.com\/download\/[^/?#]+(?:\/\d+)?\/?$/i.test(u)
  );
}

function isDownloadSubpage(u = "") {
  if (!u || typeof u !== "string") return false;
  return /liteapks\.com\/download\/[^/?#]+(?:\/\d+)?/i.test(u);
}

function isStaticAsset(u = "") {
  return /\.(?:css|js|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|map)(?:[?#]|$)/i.test(u);
}

async function fetchHtml(url, referer = BASE_URL, retry = 1) {
  for (let attempt = 0; attempt <= retry; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": pickUA(attempt + url.length),
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          "Referer": referer
        }
      });
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 50) {
          return { ok: true, html: text, finalUrl: res.url || url };
        }
      }
    } catch (_) {}
  }
  return { ok: false, html: "", finalUrl: url };
}

function parseSearchResults(html = "", query = "") {
  const results = [];
  const seen = new Set();
  const isNew = String(query || "").trim().toLowerCase() === "new";

  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(anchorRegex)) {
    const href = absUrl(m[1], BASE_URL);
    if (!href || !href.startsWith(BASE_URL)) continue;
    if (
      /\/(?:category|tag|page|download|dmca|privacy|about|contact|search|wp-admin|wp-content|apps|games|news|browse-apps-games|advertiser|modding-job|modding-required|report)\b/i.test(href) ||
      isStaticAsset(href)
    ) continue;

    if (!/\.html(?:[?#]|$)/i.test(href) && !/^https:\/\/liteapks\.com\/[a-z0-9-]+\/?$/i.test(href)) continue;

    const innerHtml = m[2] || "";
    const imgMatch = innerHtml.match(/<img\b[^>]*?(?:data-src|data-lazy-src|src)=["']([^"']+)["'][^>]*>/i);
    const img = imgMatch ? absUrl(imgMatch[1], BASE_URL) : null;
    if (!img) continue;

    const titleAttrMatch = m[0].match(/\b(?:title|aria-label)=["']([^"']{2,140})["']/i);
    const title = cleanTitle(titleAttrMatch?.[1] || stripTags(innerHtml) || "");

    if (!title || title.length < 2 || /^download$/i.test(title)) continue;
    if (seen.has(href)) continue;
    seen.add(href);

    results.push({
      title,
      version: extractVersion(title),
      size: normalizeSize(title),
      url: href,
      image: img
    });

    if (results.length >= 20) break;
  }

  return {
    category: isNew ? "new" : "search",
    results
  };
}

function parseGameInfo(html = "", pageUrl = "") {
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitleMatch = html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const title = cleanTitle(h1Match?.[1] || ogTitleMatch?.[1] || "Mod APK");

  const ogImgMatch = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const image = ogImgMatch ? absUrl(ogImgMatch[1], pageUrl) : null;

  const metaDescMatch = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
  const description = metaDescMatch ? decodeHtml(metaDescMatch[1]) : null;

  const fullText = stripTags(html);
  const version = extractVersion(`${title} ${fullText.slice(0, 1200)}`);
  const size = normalizeSize(`${title} ${fullText.slice(0, 1500)}`);

  const ssSet = new Set();
  for (const m of html.matchAll(/<img\b[^>]*?(?:data-src|data-lazy-src|src)=["']([^"']+)["'][^>]*>/gi)) {
    const u = absUrl(m[1], pageUrl);
    if (!u) continue;
    if (/150x150|avatar|logo|icon|emoji|gravatar|svg/i.test(u)) continue;
    if (/\.(?:jpg|jpeg|png|webp)(?:[?#]|$)/i.test(u) && u !== image) {
      ssSet.add(u);
    }
    if (ssSet.size >= 8) break;
  }

  let downloadPageUrl = null;
  for (const m of html.matchAll(/href=["']([^"']*\/download\/[^"']+)["']/gi)) {
    const u = absUrl(m[1], pageUrl);
    if (u && /liteapks\.com\/download\//i.test(u)) {
      downloadPageUrl = u;
      break;
    }
  }

  return {
    title,
    version,
    size,
    image,
    description,
    ss: [...ssSet],
    downloadPageUrl
  };
}

function extractAllLinksFromHtml(html = "", baseUrl = BASE_URL) {
  const directOrGate = new Set();
  const subPages = new Set();
  const hints = new Set();
  const text = String(html || "").replace(/\\\//g, "/").replace(/&amp;/gi, "&");

  const consider = (raw) => {
    if (!raw) return;
    const cleaned = String(raw).trim().replace(/[,;]+$/, "");
    if (!cleaned || cleaned.startsWith("#") || cleaned.startsWith("javascript:")) return;
    const u = absUrl(cleaned, baseUrl);
    if (!u || isStaticAsset(u)) return;

    if (isGateOrDirectUrl(u)) {
      directOrGate.add(u);
    } else if (isDownloadSubpage(u)) {
      subPages.add(u);
    }
  };

  for (const m of text.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    consider(m[1]);
  }
  for (const m of text.matchAll(/(?:href|src|data-href|data-url|data-download|action)\s*[:=]\s*["']([^"']+)["']/gi)) {
    consider(m[1]);
    hints.add(m[1]);
  }
  for (const m of text.matchAll(/https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s"'<>`\\)]*/g)) {
    consider(m[0]);
    if (!isStaticAsset(m[0]) && hints.size < 40) {
      hints.add(m[0]);
    }
  }
  for (const m of text.matchAll(/(?:location(?:\.href)?|window\.open)\s*[:=]\s*["']([^"']+)["']/gi)) {
    consider(m[1]);
    if (hints.size < 45) hints.add(m[1]);
  }

  return {
    directOrGate: [...directOrGate],
    subPages: [...subPages],
    hints: [...hints]
  };
}

function parseVariantRowsFromHtml(html = "", pageUrl = "", fallbackVersion = null, fallbackSize = null) {
  const rows = [];
  const seen = new Set();

  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(anchorRegex)) {
    const abs = absUrl(m[1], pageUrl);
    if (!abs || seen.has(abs)) continue;
    if (!isDownloadSubpage(abs) && !isGateOrDirectUrl(abs)) continue;

    const label = stripTags(m[2] || "") || abs;
    if (/^(?:download|home|apps|games|news|dmca|privacy|about|contact)$/i.test(label) && !isGateOrDirectUrl(abs)) {
      continue;
    }

    seen.add(abs);
    const vSize = normalizeSize(`${label} ${abs}`) || fallbackSize || null;
    const vVer = extractVersion(`${label} ${abs}`) || fallbackVersion || null;

    rows.push({
      name: label.slice(0, 95),
      version: vVer,
      size: vSize,
      url: abs,
      directUrl: isGateOrDirectUrl(abs) ? abs : null
    });
  }

  return rows;
}

async function fullScrapeDownloadChain(downloadPageUrl, refererUrl, fallbackTitle, fallbackVersion, fallbackSize) {
  const visitedPages = new Set();
  const allDirectOrGate = new Set();
  const allSubPages = new Set();
  const rawHints = new Set();
  let variants = [];

  if (downloadPageUrl) {
    visitedPages.add(downloadPageUrl);
    const rootPage = await fetchHtml(downloadPageUrl, refererUrl || BASE_URL, 1);
    if (rootPage.ok) {
      variants = parseVariantRowsFromHtml(rootPage.html, rootPage.finalUrl || downloadPageUrl, fallbackVersion, fallbackSize);
      const rootLinks = extractAllLinksFromHtml(rootPage.html, rootPage.finalUrl || downloadPageUrl);
      rootLinks.directOrGate.forEach(u => allDirectOrGate.add(u));
      rootLinks.subPages.forEach(u => allSubPages.add(u));
      rootLinks.hints.forEach(h => rawHints.add(h));
    }
  }

  for (const v of variants) {
    if (isDownloadSubpage(v.url)) {
      allSubPages.add(v.url);
    } else if (isGateOrDirectUrl(v.url)) {
      allDirectOrGate.add(v.url);
    }
  }

  const subQueue = [...allSubPages].slice(0, 10);
  for (const subUrl of subQueue) {
    if (visitedPages.has(subUrl)) continue;
    visitedPages.add(subUrl);

    const subRes = await fetchHtml(subUrl, downloadPageUrl || BASE_URL, 1);
    if (!subRes.ok) continue;

    const extracted = extractAllLinksFromHtml(subRes.html, subRes.finalUrl || subUrl);
    extracted.directOrGate.forEach(u => allDirectOrGate.add(u));
    extracted.hints.forEach(h => rawHints.add(h));

    const firstFound =
      extracted.directOrGate.find(isDirectApkUrl) ||
      extracted.directOrGate[0] ||
      null;

    if (firstFound) {
      const targetVar = variants.find(v => v.url === subUrl);
      if (targetVar && !targetVar.directUrl) {
        targetVar.directUrl = firstFound;
      }
      if (!variants.some(v => v.url === firstFound)) {
        variants.push({
          name: /openmods\.org/i.test(firstFound) ? "OpenMods Mirror" : "Direct APK",
          version: extractVersion(firstFound) || fallbackVersion || null,
          size: normalizeSize(firstFound) || fallbackSize || null,
          url: firstFound,
          directUrl: firstFound
        });
      }
    }
  }

  for (const dUrl of allDirectOrGate) {
    if (!variants.some(v => v.url === dUrl || v.directUrl === dUrl)) {
      variants.push({
        name: /openmods\.org/i.test(dUrl) ? "OpenMods Mirror" : "Direct APK",
        version: extractVersion(dUrl) || fallbackVersion || null,
        size: normalizeSize(dUrl) || fallbackSize || null,
        url: dUrl,
        directUrl: dUrl
      });
    }
  }

  const allLinks = [...allDirectOrGate];
  const priorityUrl =
    allLinks.find(u => /download\.liteapks\.dev/i.test(u)) ||
    allLinks.find(u => /apk\.liteapks\.dev/i.test(u)) ||
    allLinks.find(u => /\.(?:apk|xapk|apks|zip|rar|7z)(?:[?#]|$)/i.test(u)) ||
    allLinks.find(u => /dl\.openmods\.org\/go\//i.test(u)) ||
    variants.find(v => v.directUrl)?.directUrl ||
    null;

  return {
    title: fallbackTitle,
    version: variants[0]?.version || fallbackVersion || null,
    size: variants[0]?.size || fallbackSize || null,
    directUrl: priorityUrl,
    dl: priorityUrl,
    downloadUrl: priorityUrl,
    allLinks,
    rawHints: [...rawHints].slice(0, 40),
    variants,
    downloads: variants
  };
}

async function resolveGameByQuery(q = "", explicitUrl = "") {
  if (explicitUrl && /^https?:\/\//i.test(explicitUrl)) {
    return { url: explicitUrl, title: q || "Mod APK" };
  }

  const query = String(q || "").trim();
  if (!query) return null;

  const searchUrl =
    query.toLowerCase() === "new"
      ? `${BASE_URL}/`
      : `${BASE_URL}/?s=${encodeURIComponent(query)}`;

  const sRes = await fetchHtml(searchUrl, BASE_URL, 1);
  if (!sRes.ok) return null;

  const parsed = parseSearchResults(sRes.html, query);
  const list = parsed.results || [];
  if (!list.length) return null;

  const qLower = query.toLowerCase();
  return (
    list.find(it => (it.title || "").toLowerCase().includes(qLower)) ||
    list[0]
  );
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return jsonResp({ ok: true }, 204);
    }

    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname.replace(/\/+$/, "") || "/";
    const q = (reqUrl.searchParams.get("q") || "").trim();
    const urlParam = (reqUrl.searchParams.get("url") || "").trim();

    try {
      if (pathname === "/" || pathname === "/health") {
        return jsonResp({
          creator: CREATOR,
          ok: true,
          source: BASE_URL,
          endpoints: ["/search?q=", "/info?q=", "/dl?q="]
        });
      }

      if (pathname === "/search") {
        if (!q && !urlParam) {
          return jsonResp({ creator: CREATOR, ok: false, error: "Missing ?q= parameter" }, 400);
        }
        const target =
          q.toLowerCase() === "new"
            ? `${BASE_URL}/`
            : `${BASE_URL}/?s=${encodeURIComponent(q)}`;

        const page = await fetchHtml(target, BASE_URL, 1);
        if (!page.ok) {
          return jsonResp({ creator: CREATOR, ok: false, query: q, results: [] }, 502);
        }

        const parsed = parseSearchResults(page.html, q);
        return jsonResp({
          creator: CREATOR,
          ok: true,
          source: BASE_URL,
          endpoint: "/search",
          query: q,
          ...parsed
        });
      }

      if (pathname === "/info") {
        if (!q && !urlParam) {
          return jsonResp({ creator: CREATOR, ok: false, error: "Missing ?q= parameter" }, 400);
        }

        const matched = await resolveGameByQuery(q, urlParam);
        if (!matched?.url) {
          return jsonResp({ creator: CREATOR, ok: false, query: q, error: "App/Game not found" }, 404);
        }

        const page = await fetchHtml(matched.url, BASE_URL, 1);
        if (!page.ok) {
          return jsonResp({ creator: CREATOR, ok: false, query: q, url: matched.url }, 502);
        }

        const info = parseGameInfo(page.html, page.finalUrl || matched.url);
        return jsonResp({
          creator: CREATOR,
          ok: true,
          source: BASE_URL,
          endpoint: "/info",
          query: q,
          url: page.finalUrl || matched.url,
          title: info.title || matched.title,
          version: info.version || matched.version || null,
          size: info.size || matched.size || null,
          image: info.image || matched.image || null,
          description: info.description,
          ss: info.ss,
          screenshots: info.ss,
          downloadPageUrl: info.downloadPageUrl
        });
      }

      if (pathname === "/dl") {
        if (!q && !urlParam) {
          return jsonResp({ creator: CREATOR, ok: false, error: "Missing ?q= parameter" }, 400);
        }

        const matched = await resolveGameByQuery(q, urlParam);
        const gamePageUrl = matched?.url || urlParam;
        if (!gamePageUrl) {
          return jsonResp({ creator: CREATOR, ok: false, query: q, error: "App/Game not found" }, 404);
        }

        const gamePage = await fetchHtml(gamePageUrl, BASE_URL, 1);
        const gameInfo = gamePage.ok ? parseGameInfo(gamePage.html, gamePage.finalUrl || gamePageUrl) : {};

        const downloadPageUrl =
          gameInfo.downloadPageUrl ||
          (/\/download\//i.test(gamePageUrl) ? gamePageUrl : null);

        const baseTitle = gameInfo.title || matched?.title || q;
        const baseVer = gameInfo.version || matched?.version || null;
        const baseSize = gameInfo.size || matched?.size || null;

        const dlResult = await fullScrapeDownloadChain(
          downloadPageUrl,
          gamePage.finalUrl || gamePageUrl,
          baseTitle,
          baseVer,
          baseSize
        );

        return jsonResp({
          creator: CREATOR,
          ok: true,
          source: BASE_URL,
          endpoint: "/dl",
          query: q,
          gamePageUrl: gamePage.finalUrl || gamePageUrl,
          downloadPageUrl,
          ...dlResult
        });
      }

      return jsonResp({ creator: CREATOR, ok: false, error: "Not found" }, 404);
    } catch (err) {
      return jsonResp({ creator: CREATOR, ok: false, error: err.message || "Internal error" }, 500);
    }
  }
};
