type LinkPreview = {
  title: string | null;
  description: string | null;
  image_url: string | null;
  site_name: string | null;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const emptyPreview = (): LinkPreview => ({ title: null, description: null, image_url: null, site_name: null });
const json = (body: LinkPreview | { error: string }, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders });

function decodeHtml(value: string | null) {
  if (!value) return null;
  const named: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return value.replace(/&(?:#(x[0-9a-f]+|\d+)|([a-z]+));/gi, (_, numeric, name) => {
    if (numeric) {
      const code = numeric.toLowerCase().startsWith("x") ? parseInt(numeric.slice(1), 16) : parseInt(numeric, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    }
    return named[name.toLowerCase()] || _;
  });
}

function attribute(tag: string, name: string) {
  return new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "i").exec(tag)?.[2]?.trim() || null;
}

function meta(html: string, attributes: Array<[string, string]>) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const [attributeName, expectedValue] of attributes) {
    const tag = tags.find(item => attribute(item, attributeName)?.toLowerCase() === expectedValue);
    const value = tag && attribute(tag, "content");
    if (value) return value;
  }
  return null;
}

function absoluteUrl(value: string | null, baseUrl: string) {
  if (!value) return null;
  try { return new URL(value, baseUrl).href; } catch { return null; }
}

function extractPreview(html: string, sourceUrl: string): LinkPreview {
  if (!html.trim()) return emptyPreview();
  const title = meta(html, [["property", "og:title"], ["name", "twitter:title"]])
    || /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim()
    || null;
  const description = meta(html, [["property", "og:description"], ["name", "twitter:description"], ["name", "description"]]);
  const image = meta(html, [["property", "og:image"], ["name", "twitter:image"]])
    || attribute((html.match(/<img\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>/i) || [""])[0], "src");
  const siteName = meta(html, [["property", "og:site_name"]]) || new URL(sourceUrl).hostname.replace(/^www\./i, "");
  return { title: decodeHtml(title), description: decodeHtml(description), image_url: absoluteUrl(image, sourceUrl), site_name: decodeHtml(siteName) };
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { url } = await request.json();
    const parsedUrl = new URL(url);
    if (!/^https?:$/.test(parsedUrl.protocol)) return json({ error: "Only HTTP(S) URLs are supported" }, 400);

    const response = await fetch(parsedUrl, {
      headers: { "User-Agent": "NomNomLinkPreview/1.0", Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return json(emptyPreview());
    const html = (await response.text()).slice(0, 1_000_000);
    return json(extractPreview(html, response.url || parsedUrl.href));
  } catch (error) {
    console.error("link-preview", error);
    return json(emptyPreview());
  }
});
