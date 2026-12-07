(() => {
  // Shared typography contract for the website UI and future Canvas exports.
  const ESTEDAD_FAMILY = '"Estedad"';

  async function ensureEstedadFont(weight = 400) {
    const descriptor = `${weight} 16px ${ESTEDAD_FAMILY}`;
    await document.fonts.load(descriptor, "نمونۀ متن فارسی");
    await document.fonts.ready;
    if (!document.fonts.check(descriptor, "نمونۀ متن فارسی")) {
      throw new Error("Estedad font could not be loaded.");
    }
    return true;
  }

  window.TweetToImageTypography = Object.freeze({
    family: ESTEDAD_FAMILY,
    ensureLoaded: ensureEstedadFont,
    canvasFont: (weight, size) => `${weight} ${size}px ${ESTEDAD_FAMILY}`
  });

  const form = document.getElementById("post-form");
  const input = document.getElementById("post-url");
  const message = document.getElementById("form-message");
  const pasteButton = document.getElementById("paste-button");
  const buttons = document.querySelectorAll("[data-template]");
  const preview = document.getElementById("tweet-preview");

  const showMessage = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle("error", error);
  };

  function validPostUrl(value) {
    try {
      const url = new URL(value.trim());
      const host = url.hostname.replace(/^www\./i, "").toLowerCase();
      return ["x.com", "twitter.com"].includes(host) && /\/status\/\d+/i.test(url.pathname);
    } catch {
      return false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      showMessage("اول لینک توییت رو وارد کن.", true);
      input.focus();
    } else if (!validPostUrl(value)) {
      showMessage("این لینک معتبر به نظر نمی‌رسه. یک لینک از x.com یا twitter.com وارد کن.", true);
      input.focus();
    } else {
      showMessage("ساختار لینک درسته. اتصال به اطلاعات واقعی توییت در مرحلۀ بعد فعال می‌شه.");
    }
  });

  pasteButton.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error("clipboard unavailable");
      const value = (await navigator.clipboard.readText()).trim();
      if (!value) return showMessage("کلیپ‌بورد خالیه.", true);
      input.value = value;
      input.focus();
      showMessage("لینک از کلیپ‌بورد وارد شد.");
    } catch {
      input.focus();
      showMessage("اجازۀ دسترسی به کلیپ‌بورد داده نشد؛ لینک رو دستی وارد کن.", true);
    }
  });

  buttons.forEach((button) => button.addEventListener("click", () => {
    buttons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("selected", active);
      item.setAttribute("aria-pressed", String(active));
    });
    preview.dataset.template = button.dataset.template;
  }));
})();
