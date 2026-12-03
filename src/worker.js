const DEFAULT_BASE = "https://worldstories.org.uk";
const CREATOR = "👨‍💻 SHADOW MOVIE X MAIN OWNER 👨‍💻";

const UA_LIST = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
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
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function stripTagsKeepBreaks(html = "") {
  return decodeHtml(
    String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|h1|h2|h3|h4|blockquote|li)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/\n{3,}/g, "\n\n")
  );
}

function stripHash(u = "") {
  return String(u || "").replace(/#.*$/, "");
}

function absUrl(href = "", base = DEFAULT_BASE) {
  if (!href) return null;
  const s = String(href).trim();
  if (!s || s.startsWith("#") || s.startsWith("javascript:") || s.startsWith("mailto:")) return null;
  try {
    const parsed = new URL(s, base);
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    return parsed.toString();
  } catch (_) {
    return null;
  }
}

function isStaticAsset(u = "") {
  return /\.(?:css|js|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|map)(?:[?#]|$)/i.test(u);
}

function isNoiseImage(u = "") {
  return /(?:logo|icon|avatar|emoji|gravatar|sprite|banner-ads|pixel|tracking|favicon|svg|arrow-left|arrow-right)(?:[?#_/.-]|$)/i.test(u);
}

function isJunkStoryLine(line = "") {
  const s = String(line || "").trim();
  if (!s || s.length < 12) return true;
  if (/^this story is available in:?$/i.test(s)) return true;
  if (/^(?:an?\s+)?(?:english|sinhala|tamil|arabic|french|german|spanish|bengali|urdu)\s+story$/i.test(s)) return true;
  if (/^(?:next|previous|back to top|read more|download|share|print|listen|audio)$/i.test(s)) return true;
  if (/cookie|privacy policy|terms of use|kidsout|worldstories\.org\.uk|all rights reserved/i.test(s) && s.length < 140) {
    return true;
  }
  return false;
}

function humanizeSlug(slug = "") {
  return decodeURIComponent(String(slug || ""))
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, ch => ch.toUpperCase())
    .trim();
}

function extractBookId(pageUrl = "", html = "") {
  const urlMatch = String(pageUrl || "").match(/\/reader\/[^/?#]+\/[^/?#]+\/(\d+)/i);
  if (urlMatch?.[1]) return urlMatch[1];

  const bookImgMatch = String(html || "").match(/\/content\/book\/(\d+)\//i);
  if (bookImgMatch?.[1]) return bookImgMatch[1];

  return null;
}

async function fetchPage(url, referer = DEFAULT_BASE, retry = 1) {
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
        if (text && text.length > 30) {
          return {
            ok: true,
            html: text,
            finalUrl: res.url || url,
            origin: new URL(res.url || url).origin
          };
        }
      }
    } catch (_) {}
  }
  return { ok: false, html: "", finalUrl: url, origin: DEFAULT_BASE };
}

function findCardImageNear(html = "", index = 0, href = "", baseOrigin = DEFAULT_BASE) {
  const slug = href.split("/").filter(Boolean).pop() || "";
  const cleanSlug = slug.replace(/-[a-z]+-\d+$/i, "").replace(/-\d+$/i, "");

  if (cleanSlug && cleanSlug.length >= 3) {
    const escaped = cleanSlug.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
    const slugRe = new RegExp(
      `<img\\b[^>]*(?:data-src|data-lazy-src|data-original|src)=["']([^"']*${escaped}[^"']*)["'][^>]*>`,
      "i"
    );
    const sm = html.match(slugRe);
    if (sm?.[1]) {
      const u = absUrl(sm[1], baseOrigin);
      if (u && !isNoiseImage(u)) return u;
    }
  }

  const start = Math.max(0, index - 900);
  const end = Math.min(html.length, index + 900);
  const windowHtml = html.slice(start, end);
  for (const im of windowHtml.matchAll(/<img\b[^>]*(?:data-src|data-lazy-src|data-original|src)=["']([^"']+)["'][^>]*>/gi)) {
    const u = absUrl(im[1], baseOrigin);
    if (u && !isNoiseImage(u)) return u;
  }

  return null;
}

function parseStoriesFromHtml(html = "", baseOrigin = DEFAULT_BASE, defaultLang = "english") {
  const results = [];
  const seen = new Set();

  const anchorRegex = /<a\b[^>]*href=["']([^"']*\/reader\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(anchorRegex)) {
    const href = stripHash(absUrl(m[1], baseOrigin) || "");
    if (!href || seen.has(href) || isStaticAsset(href)) continue;

    let slug = "";
    let lang = defaultLang;
    let id = "";
    try {
      const uObj = new URL(href);
      const parts = uObj.pathname.split("/").filter(Boolean);
      const readerIdx = parts.indexOf("reader");
      if (readerIdx !== -1) {
        slug = parts[readerIdx + 1] || "";
        lang = parts[readerIdx + 2] || defaultLang;
        id = parts[readerIdx + 3] || "";
      }
    } catch (_) {}

    const titleAttrMatch = m[0].match(/\b(?:title|aria-label)=["']([^"']{1,200})["']/i);
    let title = decodeHtml(titleAttrMatch?.[1] || stripTagsKeepBreaks(m[2] || ""));
    if (!title || title.length < 2) {
      title = humanizeSlug(slug) || "Story";
    }

    seen.add(href);
    results.push({
      id,
      title,
      slug,
      language: lang,
      url: href,
      image: findCardImageNear(html, m.index || 0, href, baseOrigin)
    });
  }

  for (const m of html.matchAll(/https?:\/\/[^\s"'<>`\\)]+\/reader\/[^\s"'<>`\\)]+/gi)) {
    const href = stripHash(m[0].replace(/[,;]+$/, ""));
    if (!href || seen.has(href) || isStaticAsset(href)) continue;

    let slug = "";
    let lang = defaultLang;
    let id = "";
    try {
      const uObj = new URL(href);
      const parts = uObj.pathname.split("/").filter(Boolean);
      const readerIdx = parts.indexOf("reader");
      if (readerIdx !== -1) {
        slug = parts[readerIdx + 1] || "";
        lang = parts[readerIdx + 2] || defaultLang;
        id = parts[readerIdx + 3] || "";
      }
    } catch (_) {}

    seen.add(href);
    results.push({
      id,
      title: humanizeSlug(slug) || "Story",
      slug,
      language: lang,
      url: href,
      image: null
    });
  }

  return results;
}

function extractCleanParagraphs(html = "") {
  // Remove scripts, styles, nav, header, footer before extracting paragraphs
  const cleanedHtml = String(html || "")
    .replace(/<(?:script|style|noscript|nav|header|footer|aside)\b[\s\S]*?<\/(?:script|style|noscript|nav|header|footer|aside)>/gi, " ");

  const paragraphs = [];
  const seen = new Set();

  for (const m of cleanedHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const rawBlock = stripTagsKeepBreaks(m[1] || "");
    const lines = rawBlock
      .split(/\n+/)
      .map(l => l.replace(/\s+/g, " ").trim())
      .filter(l => !isJunkStoryLine(l));

    for (const line of lines) {
      if (!seen.has(line)) {
        seen.add(line);
        paragraphs.push(line);
      }
    }
  }

  return paragraphs;
}

function parseStoryInfo(html = "", pageUrl = "", baseOrigin = DEFAULT_BASE, fallbackImage = null) {
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const ogTitleMatch = html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const pageTitleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);

  const rawTitle =
    decodeHtml(stripTagsKeepBreaks(h1Match?.[1] || "")) ||
    decodeHtml(ogTitleMatch?.[1] || "") ||
    decodeHtml(pageTitleMatch?.[1] || "").replace(/\s*\|\s*World\s*Stories.*$/i, "").trim() ||
    "Story";

  const ogImgMatch = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const twitterImgMatch = html.match(/<meta\b[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i);
  const metaDescMatch = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);

  const paragraphs = extractCleanParagraphs(html);

  const bookId = extractBookId(pageUrl, html);
  let audioUrl = null;

  const allAudioMatches = [
    ...[...html.matchAll(/<(?:audio|source)\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map(m => absUrl(m[1], baseOrigin)),
    ...[...html.matchAll(/https?:\/\/[^\s"'<>`\\)]+\.(?:mp3|ogg|wav|m4a)(?:[^\s"'<>`\\)]*)?/gi)].map(m => m[0].replace(/[,;]+$/, ""))
  ].filter(Boolean);

  if (bookId) {
    const bookAudio = allAudioMatches.find(u => new RegExp(`/content/book/${bookId}/`, "i").test(u));
    if (bookAudio) audioUrl = bookAudio;
  } else if (allAudioMatches.length === 1) {
    audioUrl = allAudioMatches[0];
  }

  const images = [];
  const seenImg = new Set();

  const pushImg = (rawSrc) => {
    const u = absUrl(rawSrc, baseOrigin);
    if (!u || seenImg.has(u) || isNoiseImage(u)) return;
    seenImg.add(u);
    images.push(u);
  };

  if (ogImgMatch?.[1]) pushImg(ogImgMatch[1]);
  if (twitterImgMatch?.[1]) pushImg(twitterImgMatch[1]);

  for (const m of html.matchAll(/<img\b[^>]*(?:data-src|data-lazy-src|data-original|src)=["']([^"']+)["'][^>]*>/gi)) {
    pushImg(m[1]);
  }

  for (const m of html.matchAll(/background-image\s*:\s*url\(["']?([^"')]+)["']?\)/gi)) {
    pushImg(m[1]);
  }

  if (fallbackImage) pushImg(fallbackImage);

  const primaryImage = images[0] || fallbackImage || null;

  const translations = [];
  const seenTr = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']*\/reader\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const tUrl = stripHash(absUrl(m[1], baseOrigin) || "");
    const tLabel = decodeHtml(stripTagsKeepBreaks(m[2] || ""));
    if (!tUrl || tUrl === pageUrl || seenTr.has(tUrl)) continue;
    seenTr.add(tUrl);
    translations.push({
      language: tLabel || "Translation",
      url: tUrl
    });
  }

  return {
    title: rawTitle,
    image: primaryImage,
    thumbnail: primaryImage,
    cover: primaryImage,
    images,
    audio: audioUrl,
    description: metaDescMatch && !isJunkStoryLine(metaDescMatch[1])
      ? decodeHtml(metaDescMatch[1])
      : (paragraphs[0] || null),
    story: paragraphs.join("\n\n"),
    paragraphs,
    translations
  };
}

async function collectAllStories(baseOrigin = DEFAULT_BASE, lang = "english") {
  const candidates = [
    `${baseOrigin}/lang/${encodeURIComponent(lang || "english")}`,
    baseOrigin,
    `${baseOrigin}/stories`,
    `${baseOrigin}/sitemap.xml`
  ];

  const merged = [];
  const seen = new Set();

  for (const url of candidates) {
    const page = await fetchPage(url, baseOrigin, 1);
    if (!page.ok) continue;
    const list = parseStoriesFromHtml(page.html, page.origin, lang);
    for (const item of list) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        merged.push(item);
      }
    }
    if (merged.length >= 30 && url.includes("/lang/")) {
      break;
    }
  }

  return merged;
}

async function handleSearch(q = "", urlParam = "", lang = "english") {
  let allStories = [];

  if (urlParam && /^https?:\/\//i.test(urlParam)) {
    const page = await fetchPage(urlParam, DEFAULT_BASE, 1);
    if (!page.ok) {
      return {
        ok: false,
        status: 502,
        data: {
          creator: CREATOR,
          ok: false,
          source: DEFAULT_BASE,
          language: lang,
          query: q,
          total: 0,
          results: []
        }
      };
    }
    allStories = parseStoriesFromHtml(page.html, page.origin, lang);
  } else {
    allStories = await collectAllStories(DEFAULT_BASE, lang);
  }

  const cleanQ = String(q || "").trim().toLowerCase();
  const results =
    !cleanQ || cleanQ === "all" || cleanQ === "*"
      ? allStories
      : allStories.filter(item =>
          `${item.title} ${item.slug} ${item.language}`.toLowerCase().includes(cleanQ)
        );

  return {
    ok: true,
    status: 200,
    data: {
      creator: CREATOR,
      ok: true,
      source: DEFAULT_BASE,
      language: lang,
      query: q,
      total: results.length,
      results
    }
  };
}

async function handleInformation(q = "", urlParam = "", lang = "english") {
  let targetUrl = urlParam && /^https?:\/\//i.test(urlParam) ? stripHash(urlParam) : "";
  let fallbackImage = null;

  if (q || !targetUrl) {
    const searchRes = await handleSearch(q || "", "", lang);
    if (searchRes.ok && Array.isArray(searchRes.data.results) && searchRes.data.results.length) {
      const qLower = (q || "").toLowerCase();
      const matched =
        searchRes.data.results.find(r => (r.title || "").toLowerCase() === qLower) ||
        searchRes.data.results.find(r => (r.title || "").toLowerCase().includes(qLower)) ||
        (targetUrl ? searchRes.data.results.find(r => stripHash(r.url) === targetUrl) : null) ||
        searchRes.data.results[0];

      if (!targetUrl) targetUrl = matched?.url || "";
      fallbackImage = matched?.image || null;
    }
  }

  if (!targetUrl) {
    return {
      ok: false,
      status: 404,
      data: {
        creator: CREATOR,
        ok: false,
        query: q,
        error: "Story not found"
      }
    };
  }

  const page = await fetchPage(targetUrl, DEFAULT_BASE, 1);
  if (!page.ok) {
    return {
      ok: false,
      status: 502,
      data: {
        creator: CREATOR,
        ok: false,
        query: q,
        url: targetUrl,
        error: "Failed to fetch story page"
      }
    };
  }

  const finalUrl = stripHash(page.finalUrl || targetUrl);
  const info = parseStoryInfo(page.html, finalUrl, page.origin, fallbackImage);

  return {
    ok: true,
    status: 200,
    data: {
      creator: CREATOR,
      ok: true,
      source: page.origin,
      query: q,
      url: finalUrl,
      ...info
    }
  };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return jsonResp({ ok: true }, 204);
    }

    const reqUrl = new URL(request.url);
    const origin = reqUrl.origin;
    const pathname = reqUrl.pathname.replace(/\/+$/, "") || "/";
    const q = (reqUrl.searchParams.get("q") || "").trim();
    const urlParam = (reqUrl.searchParams.get("url") || "").trim();
    const lang = (reqUrl.searchParams.get("lang") || "english").trim().toLowerCase();

    try {
      if (pathname === "/" || pathname === "/health") {
        return jsonResp({
          creator: CREATOR,
          ok: true,
          status: "healthy",
          source: DEFAULT_BASE,
          endpoints: {
            health: `${origin}/health`,
            search_all: `${origin}/search?q=`,
            search_filter: `${origin}/search?q=friend&lang=english`,
            information_by_q: `${origin}/information?q=A%20Good%20Friend`,
            information_by_url: `${origin}/information?url=https://worldstories.org.uk/reader/a-good-friend/english/246`
          }
        });
      }

      if (pathname === "/search") {
        const out = await handleSearch(q, urlParam, lang);
        return jsonResp(out.data, out.status);
      }

      if (pathname === "/information") {
        if (!q && !urlParam) {
          return jsonResp({ creator: CREATOR, ok: false, error: "Missing ?q= or ?url= parameter" }, 400);
        }
        const out = await handleInformation(q, urlParam, lang);
        return jsonResp(out.data, out.status);
      }

      return jsonResp({ creator: CREATOR, ok: false, error: "Endpoint not found" }, 404);
    } catch (err) {
      return jsonResp({ creator: CREATOR, ok: false, error: err.message || "Internal error" }, 500);
    }
  }
};
