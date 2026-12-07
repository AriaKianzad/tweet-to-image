const FXTWITTER_API = "https://api.fxtwitter.com/2/status/";
const ALLOWED_POST_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com"
]);
const ALLOWED_MEDIA_HOSTS = new Set([
  "pbs.twimg.com",
  "video.twimg.com",
  "abs.twimg.com"
]);

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

function extractPostId(value) {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.port || !ALLOWED_POST_HOSTS.has(url.hostname.toLowerCase())) return null;

    const match = url.pathname.match(/(?:^|\/)status\/(\d{2,20})(?:\/|$)/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function safeMediaUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !ALLOWED_MEDIA_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function unavailableMessage(reason) {
  switch (reason) {
    case "private": return "این پست از یک حساب خصوصی منتشر شده و در دسترس عمومی نیست.";
    case "deleted": return "این پست حذف شده و نمی‌تونیم اطلاعاتش رو دریافت کنیم.";
    case "suspended": return "حساب منتشرکنندۀ این پست تعلیق شده است.";
    case "blocked": return "دسترسی به این پست از سمت سرویس دریافت‌کننده محدود شده است.";
    default: return "این پست در دسترس نیست یا لینک اون اشتباهه.";
  }
}

function normalizePost(payload, id) {
  const status = payload?.status;
  if (!status || status.type === "tombstone") {
    const reason = status?.reason || "unavailable";
    return {
      ok: false,
      error: reason,
      message: unavailableMessage(reason)
    };
  }

  const author = status.author || payload.author || {};
  const rawText = typeof status.raw_text?.text === "string"
    ? status.raw_text.text
    : status.text;
  const rawPhotos = Array.isArray(status.media?.photos)
    ? status.media.photos
    : Array.isArray(status.media?.all)
      ? status.media.all.filter(item => item?.type === "photo")
      : [];
  const seen = new Set();
  const images = rawPhotos
    .map(photo => ({
      url: safeMediaUrl(photo?.url),
      width: Number(photo?.width) || null,
      height: Number(photo?.height) || null,
      altText: typeof photo?.altText === "string" ? photo.altText : ""
    }))
    .filter(photo => {
      if (!photo.url || seen.has(photo.url)) return false;
      seen.add(photo.url);
      return true;
    })
    .slice(0, 4);

  const handle = typeof author.screen_name === "string"
    ? author.screen_name.replace(/^@/, "").slice(0, 50)
    : "";

  return {
    ok: true,
    post: {
      id,
      url: "https://x.com/i/web/status/" + id,
      text: typeof rawText === "string" ? rawText : "",
      createdAt: status.created_at || status.created_timestamp || null,
      author: {
        name: typeof author.name === "string" ? author.name.slice(0, 100) : "",
        handle,
        avatarUrl: safeMediaUrl(author.avatar_url)
      },
      metrics: {
        likes: Number.isFinite(status.likes) ? status.likes : null,
        reposts: Number.isFinite(status.reposts) ? status.reposts : null,
        replies: Number.isFinite(status.replies) ? status.replies : null,
        views: Number.isFinite(status.views) ? status.views : null
      },
      images,
      hasVideo: Array.isArray(status.media?.videos) && status.media.videos.length > 0
    },
    provider: "FxEmbed"
  };
}

async function getImageByUrl(value, ctx) {
  if (typeof value !== "string" || value.length > 2048) {
    return jsonResponse({ ok: false, error: "invalid_image_url" }, 400);
  }

  let target;
  try {
    target = new URL(value);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_image_url" }, 400);
  }

  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    target.port ||
    !ALLOWED_MEDIA_HOSTS.has(target.hostname.toLowerCase())
  ) {
    return jsonResponse({ ok: false, error: "image_host_not_allowed" }, 403);
  }

  const cache = caches.default;
  const cacheKey = new Request(
    "https://tweet-to-image-cache.invalid/v1/image/" + encodeURIComponent(target.toString()),
    { method: "GET" }
  );
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let upstream;
  try {
    upstream = await fetch(target.toString(), {
      method: "GET",
      headers: { "Accept": "image/avif,image/webp,image/apng,image/jpeg,image/png,image/gif,*/*;q=0.8" }
    });
  } catch {
    return jsonResponse({ ok: false, error: "image_fetch_failed" }, 502);
  }

  if (!upstream.ok) {
    return jsonResponse({ ok: false, error: "image_not_available" }, 502);
  }

  const contentType = (upstream.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
  if (!allowedTypes.has(contentType)) {
    return jsonResponse({ ok: false, error: "invalid_image_type" }, 415);
  }

  const contentLength = Number(upstream.headers.get("Content-Length")) || 0;
  if (contentLength > 12 * 1024 * 1024) {
    return jsonResponse({ ok: false, error: "image_too_large" }, 413);
  }

  const finalUrl = upstream.url ? new URL(upstream.url) : target;
  if (finalUrl.protocol !== "https:" || !ALLOWED_MEDIA_HOSTS.has(finalUrl.hostname.toLowerCase())) {
    return jsonResponse({ ok: false, error: "image_redirect_not_allowed" }, 403);
  }

  const response = new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff"
    }
  });

  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function getPostById(id, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(
    "https://tweet-to-image-cache.invalid/v1/post/" + id,
    { method: "GET" }
  );

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let upstream;
  try {
    upstream = await fetch(FXTWITTER_API + id, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "User-Agent": "TweetToImage/0.1 (public Persian X post image tool)"
      }
    });
  } catch {
    return jsonResponse({
      ok: false,
      error: "upstream_unavailable",
      message: "ارتباط با سرویس دریافت اطلاعات X برقرار نشد. کمی بعد دوباره امتحان کن."
    }, 502);
  }

  let payload;
  try {
    payload = await upstream.json();
  } catch {
    return jsonResponse({
      ok: false,
      error: "invalid_upstream_response",
      message: "پاسخ سرویس دریافت اطلاعات قابل‌خواندن نبود. کمی بعد دوباره امتحان کن."
    }, 502);
  }

  const upstreamCode = Number(payload?.code) || upstream.status;
  if (!upstream.ok || upstreamCode !== 200) {
    if (upstreamCode === 404) {
      return jsonResponse({
        ok: false,
        error: "not_found",
        message: "این پست پیدا نشد. ممکنه حذف شده باشه یا لینک اشتباه باشه."
      }, 404);
    }
    if (upstreamCode === 401 || upstreamCode === 403) {
      return jsonResponse({
        ok: false,
        error: "restricted",
        message: "این پست خصوصی یا محدود شده و دسترسی عمومی به اون ممکن نیست."
      }, 403);
    }
    if (upstreamCode === 429) {
      return jsonResponse({
        ok: false,
        error: "rate_limited",
        message: "تعداد درخواست‌ها زیاده. چند دقیقه دیگه دوباره امتحان کن."
      }, 429);
    }
    return jsonResponse({
      ok: false,
      error: "provider_error",
      message: "سرویس دریافت اطلاعات موقتاً در دسترس نیست. کمی بعد دوباره امتحان کن."
    }, 502);
  }

  const normalized = normalizePost(payload, id);
  if (!normalized.ok) {
    const statusCode = normalized.error === "private" ? 403 : 404;
    return jsonResponse(normalized, statusCode);
  }

  const response = jsonResponse(normalized, 200, {
    "Cache-Control": "public, max-age=300"
  });

  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET" });
      }
      return jsonResponse({ ok: true, service: "tweet-to-image-api", version: 1 });
    }

    if (url.pathname === "/api/image") {
      if (request.method !== "GET") {
        return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, { Allow: "GET" });
      }
      return getImageByUrl(url.searchParams.get("url"), ctx);
    }

    if (url.pathname === "/api/post") {
      if (request.method !== "POST") {
        return jsonResponse({ ok: false, error: "method_not_allowed", message: "از روش POST استفاده کن." }, 405, { Allow: "POST" });
      }

      const origin = request.headers.get("Origin");
      if (origin) {
        try {
          if (new URL(origin).origin !== url.origin) {
            return jsonResponse({ ok: false, error: "origin_not_allowed" }, 403);
          }
        } catch {
          return jsonResponse({ ok: false, error: "invalid_origin" }, 403);
        }
      }

      const contentType = request.headers.get("Content-Type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return jsonResponse({ ok: false, error: "invalid_content_type", message: "درخواست باید JSON باشه." }, 415);
      }

      const contentLength = Number(request.headers.get("Content-Length")) || 0;
      if (contentLength > 4096) {
        return jsonResponse({ ok: false, error: "payload_too_large" }, 413);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: "invalid_json", message: "اطلاعات ارسالی معتبر نیست." }, 400);
      }

      const id = extractPostId(body?.url);
      if (!id) {
        return jsonResponse({
          ok: false,
          error: "invalid_post_url",
          message: "لینک معتبر نیست. آدرس یک پست عمومی از x.com یا twitter.com وارد کن."
        }, 400);
      }

      return getPostById(id, ctx);
    }

    return env.ASSETS.fetch(request);
  }
};
