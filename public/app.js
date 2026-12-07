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

  // Keep the exact same font available to the UI and future Canvas exports.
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
    canvasFont: (weight, size) => weight + " " + size + "px " + FONT_FAMILY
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
      image.src = url;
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
      image.src = photo.url;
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
  }

  async function fetchPost(postUrl) {
    const response = await fetch("/api/post", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ url: postUrl })
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload || payload.ok !== true) {
      const messageText = payload?.message || "دریافت اطلاعات پست با خطا روبه‌رو شد.";
      throw new Error(messageText);
    }
    return payload.post;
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
      const photoNote = post.images?.length
        ? " و " + post.images.length + " تصویر"
        : "";
      showMessage("اطلاعات پست با موفقیت دریافت شد" + photoNote + ".");
    } catch (error) {
      showMessage(error.message || "ارتباط با سرویس دریافت پست برقرار نشد. کمی بعد دوباره امتحان کن.", true);
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = 'بررسی لینک <span>←</span>';
    }
  });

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
    preview.dataset.template = button.dataset.template;
  }));
})();
