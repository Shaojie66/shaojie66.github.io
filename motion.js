(function () {
  var root = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var saveData = navigator.connection && navigator.connection.saveData;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var mobile = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  var snowPaused = Boolean(window.__scenePaused);
  var snowController = null;
  var pauseBtn = null;

  window.__motionManaged = true;
  if (!reduced) root.classList.add("motion");
  if (saveData) root.classList.add("save-data");

  function loadGraph() {
    if (typeof window.__initAgentGraph === "function") {
      window.__initAgentGraph();
      return;
    }
    if (document.querySelector("script[data-graph]")) return;
    var script = document.createElement("script");
    script.src = "graph.js";
    script.defer = true;
    script.setAttribute("data-graph", "");
    document.body.appendChild(script);
  }

  function syncPauseButton(btn) {
    if (!btn) return;
    var zh = root.lang === "zh-Hans";
    btn.classList.toggle("is-paused", snowPaused);
    btn.removeAttribute("aria-pressed");
    btn.setAttribute(
      "aria-label",
      snowPaused
        ? (zh ? "继续背景动画" : "Resume background motion")
        : (zh ? "暂停背景动画" : "Pause background motion")
    );
  }

  function ensurePauseButton() {
    var labelBar = document.getElementById("graph-labels");
    var host = labelBar || document.querySelector(".hero-aside") || document.querySelector(".hero");
    if (!host) return null;
    var btn = document.getElementById("graph-pause");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "graph-pause";
      btn.type = "button";
      btn.innerHTML = '<span class="when-running"><span class="lang-en">Pause</span><span class="lang-zh">暂停</span></span><span class="when-paused"><span class="lang-en">Play</span><span class="lang-zh">继续</span></span>';
      host.appendChild(btn);
    }
    if (btn.dataset.bound !== "1") {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        if (reduced) return;
        snowPaused = !snowPaused;
        window.__scenePaused = snowPaused;
        syncPauseButton(btn);
        root.classList.toggle("is-motion-paused", snowPaused);
        if (snowController) snowController.sync();
        window.dispatchEvent(new CustomEvent("scene:pause", { detail: { paused: snowPaused } }));
      });
    }
    syncPauseButton(btn);
    return btn;
  }

  if (!reduced && !saveData) {
    pauseBtn = ensurePauseButton();
    var hero = document.querySelector(".hero");
    if (hero && "IntersectionObserver" in window) {
      var preload = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; })) {
          loadGraph();
          preload.disconnect();
        }
      }, { rootMargin: "160px" });
      preload.observe(hero);
    } else {
      loadGraph();
    }
  }

  /* Live multi-depth luminous snowfall on #snow-canvas */
  function initSnow() {
    var canvas = document.getElementById("snow-canvas");
    if (!canvas || reduced || saveData) return null;
    var ctx = canvas.getContext("2d");
    if (!ctx) return null;

    var dprCap = mobile ? 1.25 : 1.5;
    var flakeCount = mobile ? 54 : 112;
    var w = 0;
    var h = 0;
    var flakes = [];
    var sprites = [];
    var raf = 0;
    var last = 0;
    var windX = 0;
    var targetWindX = 0;
    var alive = true;

    function isLight() {
      return root.getAttribute("data-theme") === "light";
    }

    function makeSprite(size, stops) {
      var c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      var sctx = c.getContext("2d");
      var r = size / 2;
      var g = sctx.createRadialGradient(r, r, 0, r, r, r);
      stops.forEach(function (stop) { g.addColorStop(stop[0], stop[1]); });
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, size, size);
      return c;
    }

    function buildSprites() {
      if (isLight()) {
        sprites = [
          makeSprite(32, [[0, "rgba(255,255,255,0.95)"], [0.28, "rgba(255,252,244,0.68)"], [0.6, "rgba(182,214,244,0.22)"], [1, "rgba(182,214,244,0)"]]),
          makeSprite(32, [[0, "rgba(255,250,236,0.9)"], [0.32, "rgba(232,196,122,0.34)"], [1, "rgba(232,196,122,0)"]]),
          makeSprite(48, [[0, "rgba(255,255,255,0.62)"], [0.4, "rgba(220,236,252,0.22)"], [1, "rgba(220,236,252,0)"]])
        ];
      } else {
        sprites = [
          makeSprite(32, [[0, "rgba(255,252,242,1)"], [0.22, "rgba(255,232,178,0.68)"], [0.55, "rgba(232,188,110,0.18)"], [1, "rgba(232,188,110,0)"]]),
          makeSprite(32, [[0, "rgba(246,252,255,0.96)"], [0.24, "rgba(176,216,255,0.62)"], [0.58, "rgba(120,180,245,0.16)"], [1, "rgba(120,180,245,0)"]]),
          makeSprite(48, [[0, "rgba(232,244,255,0.52)"], [0.38, "rgba(168,208,248,0.2)"], [1, "rgba(168,208,248,0)"]])
        ];
      }
    }

    function spawnFlake(randomY) {
      var roll = Math.random();
      var band = roll < 0.56 ? 0 : (roll < 0.88 ? 1 : 2);
      var size = band === 0 ? 5 + Math.random() * 6 : (band === 1 ? 11 + Math.random() * 10 : 24 + Math.random() * 18);
      return {
        x: Math.random() * Math.max(w, 320),
        y: randomY ? Math.random() * Math.max(h, 320) : -size,
        size: size,
        speed: band === 0 ? 18 + Math.random() * 16 : (band === 1 ? 30 + Math.random() * 22 : 46 + Math.random() * 26),
        drift: band === 0 ? 8 + Math.random() * 10 : (band === 1 ? 14 + Math.random() * 16 : 22 + Math.random() * 18),
        phase: Math.random() * Math.PI * 2,
        twinkle: 0.9 + Math.random() * 1.4,
        alpha: band === 0 ? 0.42 + Math.random() * 0.34 : (band === 1 ? 0.62 + Math.random() * 0.32 : 0.34 + Math.random() * 0.24),
        sprite: band === 2 ? 2 : (Math.random() < 0.48 ? 0 : 1)
      };
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      w = Math.max(1, Math.floor(rect.width));
      h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!flakes.length) {
        for (var i = 0; i < flakeCount; i++) flakes.push(spawnFlake(true));
      } else {
        flakes.forEach(function (f) {
          if (f.x > w + 40) f.x = Math.random() * w;
          if (f.y > h + 40) f.y = Math.random() * h;
        });
      }
      render(performance.now());
    }

    function render(now) {
      if (!alive) return;
      var t = now * 0.001;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = isLight() ? "source-over" : "lighter";
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        var twinkle = 0.78 + 0.22 * Math.sin(t * f.twinkle + f.phase);
        ctx.globalAlpha = f.alpha * twinkle;
        var half = f.size / 2;
        ctx.drawImage(sprites[f.sprite], f.x - half, f.y - half, f.size, f.size);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function step(now) {
      if (!alive || snowPaused || document.visibilityState === "hidden") {
        raf = 0;
        return;
      }
      raf = window.requestAnimationFrame(step);
      if (last && now - last < (mobile ? 30 : 16)) return;
      var dt = last ? Math.min(0.05, (now - last) * 0.001) : 0.016;
      last = now;
      var t = now * 0.001;
      windX += (targetWindX - windX) * 0.04;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.speed * dt;
        f.x += (Math.sin(t * 0.55 + f.phase) * f.drift + windX * (f.size / 18)) * dt;
        if (f.y > h + f.size) {
          flakes[i] = spawnFlake(false);
        } else if (f.x < -f.size) {
          f.x = w + f.size * 0.5;
        } else if (f.x > w + f.size) {
          f.x = -f.size * 0.5;
        }
      }
      render(now);
    }

    function sync() {
      if (!alive || snowPaused || document.visibilityState === "hidden") {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
        return;
      }
      if (!raf) {
        last = 0;
        raf = window.requestAnimationFrame(step);
      }
    }

    function onResize() {
      resize();
    }

    function onVisibility() {
      sync();
    }

    function onPointerMove(event) {
      var norm = (event.clientX / Math.max(window.innerWidth, 1)) - 0.5;
      targetWindX = norm * 28;
    }

    function onPointerOut(event) {
      if (!event.relatedTarget) targetWindX = 0;
    }

    var themeObserver = new MutationObserver(function () {
      if (!alive) return;
      buildSprites();
      render(performance.now());
    });

    function destroy() {
      if (!alive) return;
      alive = false;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      if (finePointer) {
        window.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerout", onPointerOut);
      }
      themeObserver.disconnect();
      ctx.clearRect(0, 0, w, h);
      root.classList.remove("has-live-snow");
    }

    buildSprites();
    root.classList.add("has-live-snow");
    resize();
    sync();

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    if (finePointer) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerout", onPointerOut);
    }
    themeObserver.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

    return { sync: sync, destroy: destroy };
  }

  snowController = initSnow();

  window.addEventListener("scene:pause", function (event) {
    snowPaused = Boolean(event.detail && event.detail.paused);
    window.__scenePaused = snowPaused;
    root.classList.toggle("is-motion-paused", snowPaused);
    syncPauseButton(pauseBtn);
    if (snowController) snowController.sync();
  });

  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  function syncMotion(isReduced) {
    reduced = isReduced;
    if (isReduced) {
      root.classList.remove("motion");
      root.classList.remove("is-motion-paused");
      if (snowController) {
        snowController.destroy();
        snowController = null;
      }
      if (pauseBtn) pauseBtn.hidden = true;
      document.querySelectorAll(".is-split").forEach(function (el) {
        var hidden = el.querySelector(".visually-hidden");
        if (!hidden) return;
        el.textContent = hidden.textContent;
        el.classList.remove("is-split");
      });
      document.querySelectorAll(".is-tilting").forEach(function (el) {
        el.classList.remove("is-tilting");
        el.style.removeProperty("--rx");
        el.style.removeProperty("--ry");
      });
      window.dispatchEvent(new Event("motion:reduce"));
      return;
    }

    root.classList.add("motion");
    root.classList.toggle("is-motion-paused", snowPaused);
    if (!saveData) {
      pauseBtn = ensurePauseButton();
      if (pauseBtn) {
        pauseBtn.hidden = false;
        syncPauseButton(pauseBtn);
      }
      if (!snowController) snowController = initSnow();
      loadGraph();
    }
    window.dispatchEvent(new Event("motion:allow"));
  }
  if (motionQuery.addEventListener) {
    motionQuery.addEventListener("change", function (event) { syncMotion(event.matches); });
  }

  /* Pointer-tracking spotlight and subtle damped tilt on glass cards */
  if (finePointer) {
    document.querySelectorAll(".now, article.project").forEach(function (card) {
      var maxTilt = card.classList.contains("now") ? 1.2 : 1.5;
      var tiltRaf = 0;
      var nextX = 0;
      var nextY = 0;
      var nextRx = 0;
      var nextRy = 0;

      function applyTilt() {
        tiltRaf = 0;
        card.style.setProperty("--mx", nextX.toFixed(1) + "px");
        card.style.setProperty("--my", nextY.toFixed(1) + "px");
        card.style.setProperty("--rx", nextRx.toFixed(2) + "deg");
        card.style.setProperty("--ry", nextRy.toFixed(2) + "deg");
      }

      card.addEventListener("pointermove", function (event) {
        if (reduced) return;
        var rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        nextX = event.clientX - rect.left;
        nextY = event.clientY - rect.top;
        var px = (nextX / rect.width) - 0.5;
        var py = (nextY / rect.height) - 0.5;
        nextRx = -py * maxTilt * 2;
        nextRy = px * maxTilt * 2;
        card.classList.add("is-tilting");
        if (!tiltRaf) tiltRaf = window.requestAnimationFrame(applyTilt);
      }, { passive: true });

      card.addEventListener("pointerleave", function () {
        if (tiltRaf) {
          window.cancelAnimationFrame(tiltRaf);
          tiltRaf = 0;
        }
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
        card.classList.remove("is-tilting");
      });
    });
  }

  var activeFilterKey = "all";
  var savedPrintFilter = null;
  var applyWorkFilterSilent = null;
  window.addEventListener("beforeprint", function () {
    document.querySelectorAll(".will-rise").forEach(function (el) {
      el.classList.add("is-in");
    });
    if (applyWorkFilterSilent && activeFilterKey !== "all") {
      savedPrintFilter = activeFilterKey;
      applyWorkFilterSilent("all");
    }
  });
  window.addEventListener("afterprint", function () {
    if (applyWorkFilterSilent && savedPrintFilter) {
      var prev = savedPrintFilter;
      savedPrintFilter = null;
      applyWorkFilterSilent(prev);
    }
  });

  if (!reduced && "IntersectionObserver" in window) {
    var reveal = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        reveal.unobserve(entry.target);
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -6% 0px" });

    var pending = [];
    document.querySelectorAll(".group").forEach(function (group) {
      group.querySelectorAll(".project, .more-item").forEach(function (el, index) {
        pending.push({ el: el, stagger: index % 5, limit: 0.9 });
      });
    });
    document.querySelectorAll(".section h2, .interest-list li").forEach(function (el, index) {
      pending.push({ el: el, stagger: index % 4, limit: 0.92 });
    });
    var tops = pending.map(function (item) { return item.el.getBoundingClientRect().top; });
    pending.forEach(function (item, index) {
      if (tops[index] > window.innerHeight * item.limit) {
        item.el.classList.add("will-rise");
        item.el.style.setProperty("--stagger", String(item.stagger));
        reveal.observe(item.el);
      }
    });
  }

  var bar = document.querySelector(".scroll-progress");
  if (bar && !reduced && !(window.CSS && CSS.supports && CSS.supports("animation-timeline", "scroll()"))) {
    var ticking = false;
    var updateBar = function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var progress = max > 0 ? window.scrollY / max : 0;
      bar.style.transform = "scaleX(" + progress + ")";
      ticking = false;
    };
    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateBar);
      }
    }, { passive: true });
    updateBar();
  }

  var work = document.getElementById("work");
  if (work) {
    var sections = Array.prototype.slice.call(work.querySelectorAll(":scope > .group"));
    if (sections.length) {
      var toolbar = document.createElement("div");
      toolbar.className = "filters";
      toolbar.setAttribute("role", "group");

      function labelFor(lang) {
        return lang === "zh" ? "按类别筛选" : "Filter by category";
      }

      function currentLang() {
        return root.lang === "zh-Hans" ? "zh" : "en";
      }

      toolbar.setAttribute("aria-label", labelFor(currentLang()));

      function makeButton(key, en, zh, pressed) {
        var button = document.createElement("button");
        button.type = "button";
        button.dataset.filter = key;
        button.setAttribute("aria-pressed", pressed ? "true" : "false");
        var enSpan = document.createElement("span");
        enSpan.className = "lang-en";
        enSpan.textContent = en;
        var zhSpan = document.createElement("span");
        zhSpan.className = "lang-zh";
        zhSpan.textContent = zh;
        button.appendChild(enSpan);
        button.appendChild(zhSpan);
        button.addEventListener("click", function () { applyFilter(key, false); });
        toolbar.appendChild(button);
        return button;
      }

      makeButton("all", "All", "全部", true);
      sections.forEach(function (section) {
        var en = section.querySelector(".group-title .lang-en");
        var zh = section.querySelector(".group-title .lang-zh");
        makeButton(
          section.dataset.category || "",
          en ? en.textContent : section.dataset.category,
          zh ? zh.textContent : section.dataset.category,
          false
        );
      });

      var lead = work.querySelector(".section-lead");
      if (lead) lead.insertAdjacentElement("afterend", toolbar);
      else work.insertAdjacentElement("afterbegin", toolbar);

      function updateFilterDom(key, skipAnim) {
        activeFilterKey = key;
        toolbar.querySelectorAll("button").forEach(function (button) {
          button.setAttribute("aria-pressed", button.dataset.filter === key ? "true" : "false");
        });
        var cardIndex = 0;
        sections.forEach(function (section) {
          var show = key === "all" || section.dataset.category === key;
          section.classList.remove("is-entering");
          if (show) {
            section.removeAttribute("hidden");
            section.querySelectorAll("article.project").forEach(function (card) {
              card.style.setProperty("--card-i", String(cardIndex % 6));
              card.classList.add("is-in");
              cardIndex += 1;
            });
            if (!reduced && !skipAnim) {
              void section.offsetWidth;
              section.classList.add("is-entering");
            }
          } else {
            section.setAttribute("hidden", "");
          }
        });
        var active = document.activeElement;
        if (active && active.closest && active.closest(".group[hidden]")) {
          var pressed = toolbar.querySelector('[aria-pressed="true"]');
          if (pressed) pressed.focus();
        }
        if (!skipAnim && work.getBoundingClientRect().top < 0) {
          work.scrollIntoView({ block: "start" });
        }
        var status = document.getElementById("status");
        if (status) {
          var shown = sections.filter(function (section) { return !section.hasAttribute("hidden"); }).length;
          status.textContent = currentLang() === "zh"
            ? "已显示 " + shown + " 组"
            : shown + (shown === 1 ? " group shown" : " groups shown");
        }
      }

      function applyFilter(key, skipAnim) {
        if (reduced || skipAnim || typeof document.startViewTransition !== "function") {
          updateFilterDom(key, skipAnim);
          return;
        }
        try {
          var tr = document.startViewTransition(function () { updateFilterDom(key, false); });
          if (tr.ready) tr.ready.catch(function () {});
          if (tr.finished) tr.finished.catch(function () {});
        } catch (err) {
          updateFilterDom(key, false);
        }
      }

      applyWorkFilterSilent = function (key) {
        updateFilterDom(key, true);
      };

      function scrollToProject(id) {
        var target = document.getElementById(id);
        if (!target) return;
        var group = target.closest(".group");
        if (group && group.hasAttribute("hidden")) updateFilterDom("all", true);
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      }

      function revealHashTarget() {
        var id = (location.hash || "").slice(1);
        if (!id) return;
        var target = document.getElementById(id);
        if (!target) return;
        var group = target.closest(".group");
        if (group && group.hasAttribute("hidden")) {
          updateFilterDom("all", true);
          target.scrollIntoView({ behavior: "auto", block: "start" });
        }
      }

      document.addEventListener("click", function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var link = event.target && event.target.closest ? event.target.closest('a[href^="#p-"]') : null;
        if (!link) return;
        var href = link.getAttribute("href") || "";
        var id = href.slice(1);
        var target = document.getElementById(id);
        if (!target) return;
        var group = target.closest(".group");
        if (group && group.hasAttribute("hidden")) {
          event.preventDefault();
          updateFilterDom("all", true);
          if (history.pushState) history.pushState(null, "", href);
          else location.hash = href;
          target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        }
      });

      window.addEventListener("hashchange", revealHashTarget);
      window.addEventListener("graph:navigate", function (event) {
        var id = event.detail && event.detail.id;
        if (!id) return;
        scrollToProject(id);
      });

      new MutationObserver(function () {
        toolbar.setAttribute("aria-label", labelFor(currentLang()));
        syncPauseButton(pauseBtn);
      }).observe(root, { attributes: true, attributeFilter: ["lang"] });
    }
  }
})();
