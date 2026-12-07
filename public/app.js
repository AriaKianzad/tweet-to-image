(() => {
  const FONT_FAMILY = '"Estedad"';
  const form = document.getElementById("post-form");
  const input = document.getElementById("post-url");
  const message = document.getElementById("form-message");
  const pasteButton = document.getElementById("paste-button");
  const submitButton = form.querySelector('button[type="submit"]');
  const templateButtons = document.querySelectorAll("[data-template]");
  const preview = document.getElementById("tweet-preview");
  const avatar = document.getElementById("author-avatar");
  const authorName = document.getElementById("author-name");
  const authorHandle = document.getElementById("author-handle");
  const tweetCopy = document.getElementById("tweet-copy");
  const tweetMedia = document.getElementById("tweet-media");
  const tweetDate = document.getElementById("tweet-date");
  const sourceLink = document.getElementById("source-link");
  const downloadButton = document.getElementById("download-button");
  const downloadNote = document.getElementById("download-note");

  let currentPost = null;
  let activeTemplate = "classic";

  async function ensureEstedadFont(weight = 400) {
    const descriptor = weight + " 16px " + FONT_FAMILY;
    await document.fonts.load(descriptor, "نمونۀ متن فارسی");
    await document.fonts.ready;
    if (!document.fonts.check(descriptor, "نمونۀ متن فارسی")) {
      throw new Error("Estedad font could not be loaded.");
    }
    return true;
  }

  window.TweetToImageTypography = Object.freeze({
    family: FONT_FAMILY,
    ensureLoaded: ensureEstedadFont,
    canvasFont: (weight, size) => weight + " " + size + "px " + FONT_FAMILY + ', Tahoma, Arial, sans-serif'
  });

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("error", isError);
  }

  function isSupportedPostUrl(value) {
    try {
      const url = new URL(value.trim());
      const host = url.hostname.replace(/^www\./i, "").toLowerCase();
      const allowedHosts = ["x.com", "twitter.com", "mobile.twitter.com"];
      const hasStatusId = /(?:^|\/)status\/(\d{2,20})(?:\/|$)/i.test(url.pathname);
      return url.protocol === "https:" &&
        !url.username && !url.password &&
        allowedHosts.includes(host) &&
        hasStatusId;
    } catch {
      return false;
    }
  }

  function imageProxyUrl(remoteUrl) {
    return "/api/image?url=" + encodeURIComponent(remoteUrl);
  }

  function formatDate(value) {
    if (!value) return "";
    const date = typeof value === "number"
      ? new Date(value < 10000000000 ? value * 1000 : value)
      : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC"
    }).format(date);
  }

  function renderAvatar(url, name) {
    avatar.replaceChildren();
    if (url) {
      const image = document.createElement("img");
      image.src = imageProxyUrl(url);
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => {
        avatar.textContent = (name || "؟").trim().charAt(0) || "؟";
      }, { once: true });
      avatar.append(image);
    } else {
      avatar.textContent = (name || "؟").trim().charAt(0) || "؟";
    }
  }

  function renderMedia(images) {
    tweetMedia.replaceChildren();
    const safeImages = Array.isArray(images) ? images.slice(0, 4) : [];
    tweetMedia.hidden = safeImages.length === 0;
    tweetMedia.dataset.count = String(safeImages.length);

    safeImages.forEach((photo, index) => {
      if (!photo || typeof photo.url !== "string") return;
      const image = document.createElement("img");
      image.src = imageProxyUrl(photo.url);
      image.alt = photo.altText || ("تصویر " + (index + 1) + " از پست");
      image.loading = "lazy";
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      tweetMedia.append(image);
    });

    if (tweetMedia.children.length === 0) {
      tweetMedia.hidden = true;
      tweetMedia.removeAttribute("data-count");
    }
  }

  function renderPost(post) {
    currentPost = post;
    authorName.textContent = post.author?.name || "کاربر X";
    authorHandle.textContent = post.author?.handle ? "@" + post.author.handle : "";
    tweetCopy.textContent = post.text || "";
    tweetDate.textContent = formatDate(post.createdAt) || "تاریخ نامشخص";
    sourceLink.href = post.url || "https://x.com/";
    sourceLink.hidden = !post.url;
    renderAvatar(post.author?.avatarUrl, post.author?.name);
    renderMedia(post.images);
    preview.dataset.hasPost = "true";
    preview.setAttribute("aria-label", "پیش‌نمایش پست دریافت‌شده");
    downloadButton.disabled = false;
    downloadNote.textContent = "تصویر با فونت استعداد و وضوح دو برابر ساخته می‌شه.";
  }

  async function fetchPost(postUrl) {
    const response = await fetch("/api/post", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ url: postUrl })
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || payload.ok !== true) {
      throw new Error(payload?.message || "دریافت اطلاعات پست با خطا روبه‌رو شد.");
    }
    return payload.post;
  }

  function splitLongWord(ctx, word, maxWidth) {
    const result = [];
    let part = "";
    for (const character of Array.from(word)) {
      const candidate = part + character;
      if (part && ctx.measureText(candidate).width > maxWidth) {
        result.push(part);
        part = character;
      } else {
        part = candidate;
      }
    }
    if (part) result.push(part);
    return result;
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const result = [];
    const paragraphs = String(text || "").split(/\r?\n/);

    paragraphs.forEach((paragraph) => {
      const words = paragraph.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        result.push("");
        return;
      }

      let line = "";
      words.forEach((word) => {
        const pieces = ctx.measureText(word).width > maxWidth
          ? splitLongWord(ctx, word, maxWidth)
          : [word];

        pieces.forEach((piece) => {
          const candidate = line ? line + " " + piece : piece;
          if (line && ctx.measureText(candidate).width > maxWidth) {
            result.push(line);
            line = piece;
          } else {
            line = candidate;
          }
        });
      });

      if (line) result.push(line);
    });

    return result.length ? result : [""];
  }

  function proxyImageUrlForCanvas(remoteUrl) {
    return imageProxyUrl(remoteUrl);
  }

  function loadCanvasImage(remoteUrl) {
    return new Promise((resolve) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = proxyImageUrlForCanvas(remoteUrl);
    });
  }

  function drawCover(ctx, image, x, y, width, height) {
    const sourceRatio = image.naturalWidth / image.naturalHeight;
    const targetRatio = width / height;
    let sx = 0, sy = 0, sw = image.naturalWidth, sh = image.naturalHeight;

    if (sourceRatio > targetRatio) {
      sw = image.naturalHeight * targetRatio;
      sx = (image.naturalWidth - sw) / 2;
    } else {
      sh = image.naturalWidth / targetRatio;
      sy = (image.naturalHeight - sh) / 2;
    }

    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
  }

  function drawContain(ctx, image, x, y, maxWidth, maxHeight) {
    const ratio = Math.min(maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const width = image.naturalWidth * ratio;
    const height = image.naturalHeight * ratio;
    ctx.drawImage(image, x + (maxWidth - width) / 2, y + (maxHeight - height) / 2, width, height);
    return height;
  }

  function formatMetric(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
    return new Intl.NumberFormat("fa-IR", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value));
  }

  async function buildTweetCanvas(post, template) {
    await Promise.all([
      ensureEstedadFont(400),
      ensureEstedadFont(500),
      ensureEstedadFont(600),
      ensureEstedadFont(700)
    ]);

    const images = await Promise.all(
      (Array.isArray(post.images) ? post.images.slice(0, 4) : [])
        .map(photo => loadCanvasImage(photo.url))
    );
    const usableImages = images.filter(Boolean);
    const avatarImage = post.author?.avatarUrl
      ? await loadCanvasImage(post.author.avatarUrl)
      : null;

    const isStory = template === "story";
    const isMinimal = template === "minimal";
    const width = isStory ? 1080 : 1200;
    const padding = isStory ? 78 : 88;
    const contentWidth = width - padding * 2;
    const rtl = /[\u0600-\u06FF]/.test(post.text || "");
    const textAlign = rtl ? "right" : "left";
    const textX = rtl ? width - padding : padding;

    const measurementCanvas = document.createElement("canvas");
    const measure = measurementCanvas.getContext("2d");
    let fontSize = isStory ? 40 : (isMinimal ? 42 : 38);
    let lines = [];

    while (fontSize > 28) {
      measure.font = window.TweetToImageTypography.canvasFont(500, fontSize);
      lines = wrapCanvasText(measure, post.text || "", contentWidth);
      if (lines.length <= (isStory ? 24 : 38)) break;
      fontSize -= 2;
    }

    measure.font = window.TweetToImageTypography.canvasFont(500, fontSize);
    lines = wrapCanvasText(measure, post.text || "", contentWidth);
    const lineHeight = Math.round(fontSize * (isStory ? 1.78 : 1.82));
    const textHeight = Math.max(lineHeight, lines.length * lineHeight);

    const photoGap = usableImages.length > 1 ? 12 : 0;
    const photoColumns = usableImages.length > 1 ? 2 : 1;
    const photoTileWidth = (contentWidth - photoGap * (photoColumns - 1)) / photoColumns;
    const photoHeight = usableImages.length === 1
      ? Math.min(640, photoTileWidth * (usableImages[0].naturalHeight / usableImages[0].naturalWidth))
      : (usableImages.length > 1 ? Math.min(320, photoTileWidth * 0.72) * Math.ceil(usableImages.length / 2) + photoGap * (Math.ceil(usableImages.length / 2) - 1) : 0);

    const headerY = padding;
    const textY = padding + 142;
    const mediaY = textY + textHeight + 42;
    const footerY = mediaY + (usableImages.length ? photoHeight + 48 : 0);
    const computedHeight = footerY + 126;
    const height = isStory ? Math.max(1920, computedHeight) : Math.max(640, computedHeight);

    if (height > 5000) {
      throw new Error("متن این پست برای یک تصویر خیلی بلنده. می‌تونی از قالب کلاسیک استفاده کنی یا متن کوتاه‌تری انتخاب کنی.");
    }

    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("مرورگر امکان ساخت تصویر رو فراهم نکرد.");

    ctx.scale(scale, scale);
    const background = isStory ? "#e8e4da" : (isMinimal ? "#e9eee9" : "#f7f6f2");
    const foreground = "#202523";
    const muted = "#77807a";
    const divider = isMinimal ? "#d2dbd3" : "#e3e1da";
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#355448";
    ctx.fillRect(width - padding - 64, 54, 64, 7);

    const avatarSize = 66;
    const avatarX = width - padding - avatarSize;
    const avatarY = headerY + 8;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
    ctx.clip();
    if (avatarImage) {
      ctx.drawImage(avatarImage, avatarX, avatarY, avatarSize, avatarSize);
    } else {
      ctx.fillStyle = "#dce8e2";
      ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
      ctx.fillStyle = "#355448";
      ctx.font = window.TweetToImageTypography.canvasFont(700, 28);
      ctx.textAlign = "center";
      ctx.direction = "rtl";
      ctx.fillText((post.author?.name || "؟").trim().charAt(0) || "؟", avatarX + avatarSize / 2, avatarY + 43);
    }
    ctx.restore();

    ctx.fillStyle = foreground;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = window.TweetToImageTypography.canvasFont(700, 28);
    ctx.fillText((post.author?.name || "کاربر X").slice(0, 60), avatarX - 18, avatarY + 29);

    ctx.fillStyle = muted;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.font = window.TweetToImageTypography.canvasFont(400, 19);
    ctx.fillText(post.author?.handle ? "@" + post.author.handle : "", avatarX - 18, avatarY + 55, 360);

    ctx.fillStyle = foreground;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.font = "700 39px Arial, sans-serif";
    ctx.fillText("𝕏", padding, headerY + 52);

    ctx.fillStyle = foreground;
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textAlign = textAlign;
    ctx.font = window.TweetToImageTypography.canvasFont(500, fontSize);
    lines.forEach((line, index) => {
      ctx.fillText(line, textX, textY + index * lineHeight, contentWidth);
    });

    if (usableImages.length === 1) {
      const img = usableImages[0];
      const maxHeight = Math.min(640, isStory ? 600 : 640);
      const drawnHeight = drawContain(ctx, img, padding, mediaY, contentWidth, maxHeight);
      if (drawnHeight < 1) throw new Error("بارگذاری تصویر ضمیمه‌شده ناموفق بود.");
    } else if (usableImages.length > 1) {
      const rows = Math.ceil(usableImages.length / 2);
      const tileHeight = Math.min(320, photoTileWidth * 0.72);
      usableImages.forEach((img, index) => {
        const col = index % 2;
        const row = Math.floor(index / 2);
        const x = padding + col * (photoTileWidth + photoGap);
        const y = mediaY + row * (tileHeight + photoGap);
        drawCover(ctx, img, x, y, photoTileWidth, tileHeight);
      });
    }

    ctx.strokeStyle = divider;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padding, footerY);
    ctx.lineTo(width - padding, footerY);
    ctx.stroke();

    const dateText = formatDate(post.createdAt) || "تاریخ نامشخص";
    ctx.fillStyle = muted;
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = window.TweetToImageTypography.canvasFont(400, 18);
    ctx.fillText(dateText, width - padding, footerY + 43);

    const metrics = post.metrics || {};
    const metricsText = [
      metrics.likes !== null && metrics.likes !== undefined ? "پسند " + formatMetric(metrics.likes) : "",
      metrics.reposts !== null && metrics.reposts !== undefined ? "بازنشر " + formatMetric(metrics.reposts) : "",
      metrics.replies !== null && metrics.replies !== undefined ? "پاسخ " + formatMetric(metrics.replies) : ""
    ].filter(Boolean).join("   ·   ");

    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.fillText(metricsText || "پست در X", padding, footerY + 43);

    ctx.fillStyle = "#355448";
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = window.TweetToImageTypography.canvasFont(600, 17);
    ctx.fillText("Tweet to Image  ·  متن اصلی در X", width - padding, footerY + 82);

    return canvas;
  }

  async function downloadPng() {
    if (!currentPost) return;
    downloadButton.disabled = true;
    downloadButton.textContent = "در حال ساخت تصویر…";
    downloadNote.textContent = "فونت استعداد و تصاویر در حال آماده‌سازی هستن.";

    try {
      const canvas = await buildTweetCanvas(currentPost, activeTemplate);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("ساخت فایل PNG ناموفق بود."));
        }, "image/png");
      });

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "tweet-" + currentPost.id + "-" + activeTemplate + ".png";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

      showMessage("تصویر PNG با موفقیت ساخته شد.");
      downloadNote.textContent = "فایل PNG با وضوح دو برابر آماده شد.";
    } catch (error) {
      showMessage(error.message || "ساخت تصویر با خطا روبه‌رو شد.", true);
      downloadNote.textContent = "برای ساخت تصویر دوباره تلاش کن.";
    } finally {
      downloadButton.disabled = false;
      downloadButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3"></path></svg>دانلود تصویر PNG';
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value.trim();

    if (!value) {
      showMessage("اول لینک توییت رو وارد کن.", true);
      input.focus();
      return;
    }
    if (!isSupportedPostUrl(value)) {
      showMessage("لینک معتبر نیست. یک آدرس HTTPS از x.com یا twitter.com وارد کن.", true);
      input.focus();
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "در حال دریافت اطلاعات…";
    showMessage("داریم اطلاعات پست رو دریافت می‌کنیم.");

    try {
      await ensureEstedadFont(400);
      const post = await fetchPost(value);
      renderPost(post);
      const photoNote = post.images?.length ? " و " + post.images.length + " تصویر" : "";
      showMessage("اطلاعات پست با موفقیت دریافت شد" + photoNote + ".");
    } catch (error) {
      showMessage(error.message || "ارتباط با سرویس دریافت پست برقرار نشد. کمی بعد دوباره امتحان کن.", true);
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = 'بررسی لینک <span>←</span>';
    }
  });

  downloadButton.addEventListener("click", downloadPng);

  pasteButton.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error("clipboard unavailable");
      const value = (await navigator.clipboard.readText()).trim();
      if (!value) {
        showMessage("کلیپ‌بورد خالیه.", true);
        return;
      }
      input.value = value;
      input.focus();
      showMessage("لینک از کلیپ‌بورد وارد شد.");
    } catch {
      input.focus();
      showMessage("اجازۀ دسترسی به کلیپ‌بورد داده نشد؛ لینک رو دستی وارد کن.", true);
    }
  });

  templateButtons.forEach((button) => button.addEventListener("click", () => {
    templateButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("selected", active);
      item.setAttribute("aria-pressed", String(active));
    });
    activeTemplate = button.dataset.template;
    preview.dataset.template = activeTemplate;
  }));
})();
