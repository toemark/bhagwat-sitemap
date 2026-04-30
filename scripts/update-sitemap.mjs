import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const SOURCE_URL = process.env.SITEMAP_URL || "https://bhagwatpraptisandeshdarshan.com/sitemap/";
const OUTPUT_FILE = path.join(repoRoot, "data", "links.json");
const STATIC_LINKS_FILE = path.join(repoRoot, "links.html");
const MAX_DEPTH = Number(process.env.MAX_SITEMAP_DEPTH || 2);
const MAX_SITEMAP_FILES = Number(process.env.MAX_SITEMAP_FILES || 50);
const ALLOW_EXTERNAL = process.env.ALLOW_EXTERNAL_LINKS === "true";

const sourceOrigin = new URL(SOURCE_URL).origin;
const visitedSources = new Set();

async function main() {
  const entries = await collectFromUrl(SOURCE_URL, 0);
  const links = uniqueLinks(entries)
    .filter(shouldInclude)
    .map((entry, order) => enrichLink(entry, order));
  const previous = await readPreviousOutput();

  if (previous && previous.sourceUrl === SOURCE_URL && sameLinkSet(previous.links, links) && await fileExists(STATIC_LINKS_FILE)) {
    console.log(`No link changes found. ${previous.links.length} links are already current.`);
    return;
  }

  const output = {
    sourceUrl: SOURCE_URL,
    generatedAt: new Date().toISOString(),
    total: links.length,
    links
  };

  await mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await writeFile(OUTPUT_FILE, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  await writeFile(STATIC_LINKS_FILE, renderStaticLinksPage(output), "utf8");

  console.log(`Wrote ${links.length} links to ${path.relative(repoRoot, OUTPUT_FILE)}`);
  console.log(`Wrote static dofollow links to ${path.relative(repoRoot, STATIC_LINKS_FILE)}`);
}

async function readPreviousOutput() {
  try {
    return JSON.parse(await readFile(OUTPUT_FILE, "utf8"));
  } catch {
    return null;
  }
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function sameLinkSet(previousLinks, nextLinks) {
  if (!Array.isArray(previousLinks) || previousLinks.length !== nextLinks.length) {
    return false;
  }

  const previousByUrl = new Map(previousLinks.map((link) => [link.url, link]));

  return nextLinks.every((nextLink) => previousByUrl.has(nextLink.url));
}

async function collectFromUrl(url, depth) {
  if (visitedSources.size >= MAX_SITEMAP_FILES || visitedSources.has(url)) {
    return [];
  }

  visitedSources.add(url);
  const { text, contentType, finalUrl } = await fetchText(url);
  const isSitemapIndex = /<sitemapindex[\s>]/i.test(text);
  const looksXml = contentType.includes("xml") || /<(urlset|sitemapindex)[\s>]/i.test(text);

  if (isSitemapIndex && depth < MAX_DEPTH) {
    const childSitemaps = extractXmlLocations(text, finalUrl)
      .map((entry) => entry.url)
      .filter((childUrl) => sameOrigin(childUrl, SOURCE_URL));

    const nested = [];
    for (const childUrl of childSitemaps) {
      nested.push(...(await collectFromUrl(childUrl, depth + 1)));
    }
    return nested;
  }

  if (looksXml) {
    return extractXmlLocations(text, finalUrl);
  }

  return [
    ...extractAnchorLinks(text, finalUrl),
    ...extractRawUrls(text, finalUrl)
  ];
}

async function fetchText(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; GitHubPagesSitemapSync/1.0)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/xml;q=0.9,*/*;q=0.8"
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }

  return {
    text: await response.text(),
    contentType: response.headers.get("content-type") || "",
    finalUrl: response.url || url
  };
}

function extractXmlLocations(text, baseUrl) {
  const entries = [];
  const locPattern = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
  let match;

  while ((match = locPattern.exec(text))) {
    const rawUrl = decodeEntities(stripCdata(match[1]).trim());
    const url = toAbsoluteUrl(rawUrl, baseUrl);
    if (!url) continue;

    entries.push({
      url,
      title: titleFromUrl(url),
      sourceType: "xml"
    });
  }

  return entries;
}

function extractAnchorLinks(text, baseUrl) {
  const entries = [];
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorPattern.exec(text))) {
    const hrefMatch = match[1].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i);
    if (!hrefMatch) continue;

    const rawHref = decodeEntities(hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || "").trim();
    const url = toAbsoluteUrl(rawHref, baseUrl);
    if (!url) continue;

    const title = cleanText(match[2]) || titleFromUrl(url);
    entries.push({
      url,
      title,
      sourceType: "html"
    });
  }

  return entries;
}

function extractRawUrls(text, baseUrl) {
  const entries = [];
  const urlPattern = /https?:\/\/[^\s<>"')]+/gi;
  let match;

  while ((match = urlPattern.exec(text))) {
    const cleanUrl = match[0].replace(/[.,;:!?]+$/g, "");
    const url = toAbsoluteUrl(cleanUrl, baseUrl);
    if (!url) continue;

    entries.push({
      url,
      title: titleFromUrl(url),
      sourceType: "raw"
    });
  }

  return entries;
}

function uniqueLinks(entries) {
  const byUrl = new Map();

  for (const entry of entries) {
    const canonical = canonicalUrl(entry.url);
    if (!canonical || byUrl.has(canonical)) continue;

    byUrl.set(canonical, {
      ...entry,
      url: canonical
    });
  }

  return [...byUrl.values()];
}

function shouldInclude(entry) {
  try {
    const url = new URL(entry.url);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    if (!ALLOW_EXTERNAL && url.origin !== sourceOrigin) return false;
    if (/\.(avif|css|gif|ico|jpeg|jpg|js|json|png|svg|webp|woff2?|xml)$/i.test(url.pathname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function enrichLink(entry, order) {
  const url = new URL(entry.url);
  return {
    title: entry.title || titleFromUrl(entry.url),
    url: url.href,
    path: url.pathname || "/",
    host: url.host,
    sourceType: entry.sourceType || "unknown",
    order
  };
}

function renderStaticLinksPage(data) {
  const rows = data.links.map((link) => {
    const title = escapeHtml(link.title);
    const url = escapeAttribute(link.url);
    const pathLabel = escapeHtml(link.path || link.host);

    return `      <li>
        <a href="${url}">${title}</a>
        <span>${pathLabel}</span>
      </li>`;
  }).join("\n");

  return `<!doctype html>
<html lang="hi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Static Dofollow Links - भगवत प्राप्ति संदेश दर्शन</title>
    <meta name="description" content="Static HTML dofollow backlinks generated from Bhagwat Prapti Sandesh Darshan sitemap.">
    <style>
      body{margin:0;background:#fffdf8;color:#1c1b18;font-family:"Noto Sans Devanagari","Segoe UI",system-ui,sans-serif;line-height:1.55}
      main{width:min(1040px,calc(100% - 32px));margin:0 auto;padding:36px 0 52px}
      h1{margin:0 0 10px;font-size:clamp(1.8rem,4vw,3.4rem);line-height:1.1}
      p{color:#686154;margin:0 0 18px}
      a{color:#8e1f2f;font-weight:800;overflow-wrap:anywhere}
      .top{border-bottom:1px solid #e5dccb;background:#fff;padding:18px 0;margin-bottom:28px}
      .top div{width:min(1040px,calc(100% - 32px));margin:0 auto}
      ol{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:24px 0 0;padding:0;list-style:none}
      li{border:1px solid #e5dccb;border-left:4px solid #0f766e;border-radius:8px;background:#fff;padding:14px}
      li span{display:block;margin-top:6px;color:#686154;font-size:.9rem;overflow-wrap:anywhere}
      @media(max-width:760px){ol{grid-template-columns:1fr}}
    </style>
  </head>
  <body>
    <header class="top">
      <div><a href="index.html">Back to searchable sitemap</a></div>
    </header>
    <main>
      <h1>Static Dofollow Backlinks</h1>
      <p>Source sitemap: <a href="${escapeAttribute(data.sourceUrl)}">${escapeHtml(data.sourceUrl)}</a></p>
      <p>Total links: ${data.total}. Last update: ${escapeHtml(data.generatedAt || "")}</p>
      <ol>
${rows}
      </ol>
    </main>
  </body>
</html>
`;
}

function toAbsoluteUrl(value, baseUrl) {
  if (!value || /^(mailto|tel|javascript):/i.test(value) || value.startsWith("#")) {
    return null;
  }

  try {
    const url = new URL(value, baseUrl);
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

function canonicalUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return url.href;
  } catch {
    return null;
  }
}

function sameOrigin(url, compareUrl) {
  try {
    return new URL(url).origin === new URL(compareUrl).origin;
  } catch {
    return false;
  }
}

function titleFromUrl(value) {
  const url = new URL(value);
  const decodedPath = decodeURIComponent(url.pathname.replace(/\/$/, ""));
  const lastPart = decodedPath.split("/").filter(Boolean).pop();
  return lastPart ? cleanText(lastPart.replace(/[-_]+/g, " ")) : url.host;
}

function cleanText(value) {
  return decodeEntities(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripCdata(value) {
  return String(value).replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "");
}

function decodeEntities(value) {
  const named = {
    amp: "&",
    gt: ">",
    lt: "<",
    quot: '"',
    apos: "'",
    nbsp: " "
  };

  return String(value)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([a-f0-9]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] || match);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
