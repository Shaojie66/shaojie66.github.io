(function () {
  var root = document.documentElement;
  var status = document.getElementById("status");
  var langLabel = document.getElementById("lang-label");

  function currentLang() {
    return root.lang === "zh-Hans" ? "zh" : "en";
  }

  function currentTheme() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function announce(text) {
    if (!status) return;
    status.textContent = "";
    window.setTimeout(function () {
      status.textContent = text;
    }, 30);
  }

  var descriptions = {
    en: "Shaojie Chen, MSc Artificial Intelligence at the University of Bristol. Public work on large language models, multi-agent systems, and the tools around them.",
    zh: "陈少杰，布里斯托大学人工智能硕士。公开工作围绕大语言模型、多智能体系统，以及与之相关的工具。"
  };

  function syncLangButtons() {
    var lang = currentLang();
    document.querySelectorAll("[data-set-lang]").forEach(function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-set-lang") === lang ? "true" : "false");
    });
    if (langLabel) langLabel.textContent = lang === "zh" ? "语言" : "Language";
    var nav = document.querySelector(".nav");
    if (nav) nav.setAttribute("aria-label", lang === "zh" ? "页面章节" : "Sections");
    document.title = lang === "zh" ? "陈少杰 · 人工智能硕士" : "Shaojie Chen · MSc Artificial Intelligence";
    var text = descriptions[lang];
    var desc = document.getElementById("meta-desc");
    var og = document.getElementById("og-desc");
    if (desc) desc.setAttribute("content", text);
    if (og) og.setAttribute("content", text);
  }

  function syncThemeButton() {
    var button = document.getElementById("theme-toggle");
    if (!button) return;
    button.removeAttribute("aria-label");
    var color = currentTheme() === "dark" ? "#0b1f3a" : "#e7eef6";
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.setAttribute("content", color);
    });
  }

  function remember(lang, theme) {
    var url = new URL(window.location.href);
    url.searchParams.set("lang", lang);
    url.searchParams.set("theme", theme);
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function animateTheme(fn) {
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof document.startViewTransition !== "function") {
      fn();
      return;
    }
    try {
      var transition = document.startViewTransition(function () { fn(); });
      if (transition.ready) transition.ready.catch(function () {});
      if (transition.finished) transition.finished.catch(function () {});
    } catch (err) {
      fn();
    }
  }

  function setLang(lang) {
    root.lang = lang === "zh" ? "zh-Hans" : "en";
    try { localStorage.setItem("lang", lang); } catch (e) {}
    remember(lang, currentTheme());
    syncLangButtons();
    syncThemeButton();
    announce(lang === "zh" ? "简体中文" : "English");
  }

  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    try { localStorage.setItem("theme", theme); } catch (e) {}
    remember(currentLang(), theme);
    syncThemeButton();
    var zh = currentLang() === "zh";
    announce(theme === "dark" ? (zh ? "深色" : "Dark theme") : (zh ? "浅色" : "Light theme"));
  }

  document.querySelectorAll("[data-set-lang]").forEach(function (button) {
    button.addEventListener("click", function () {
      var next = button.getAttribute("data-set-lang");
      if (next === currentLang()) return;
      setLang(next);
    });
  });

  var themeButton = document.getElementById("theme-toggle");
  if (themeButton) {
    themeButton.addEventListener("click", function () {
      animateTheme(function () {
        setTheme(currentTheme() === "dark" ? "light" : "dark");
      });
    });
  }

  syncLangButtons();
  syncThemeButton();

  var header = document.querySelector(".site-header");
  if (header && "ResizeObserver" in window) {
    var setOffset = function () {
      if (window.matchMedia("(max-height: 450px)").matches) {
        root.style.removeProperty("--header-offset");
        return;
      }
      var height = Math.ceil(header.getBoundingClientRect().height);
      root.style.setProperty("--header-offset", height + "px");
    };
    new ResizeObserver(setOffset).observe(header);
    setOffset();
  }

  var links = Array.prototype.slice.call(document.querySelectorAll(".nav a"));
  var sections = links
    .map(function (link) {
      var id = (link.getAttribute("href") || "").slice(1);
      return document.getElementById(id);
    })
    .filter(Boolean);

  function mark(id) {
    links.forEach(function (link) {
      var on = id && link.getAttribute("href") === "#" + id;
      if (on) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  function pickCurrent() {
    if (window.scrollY < 40) {
      mark("");
      return;
    }
    var doc = document.documentElement;
    if (window.scrollY + window.innerHeight >= doc.scrollHeight - 4) {
      mark("contact");
      return;
    }
    var line = (parseFloat(getComputedStyle(root).scrollPaddingTop) || 0) + 4;
    var current = "";
    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top <= line) current = section.id;
    });
    mark(current);
  }

  if (sections.length) {
    var spyQueued = false;
    window.addEventListener("scroll", function () {
      if (spyQueued) return;
      spyQueued = true;
      window.requestAnimationFrame(function () {
        spyQueued = false;
        pickCurrent();
      });
    }, { passive: true });
    pickCurrent();
  }
})();
