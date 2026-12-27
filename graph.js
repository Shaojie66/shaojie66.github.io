/* Lazy WebGL agent graph. Idle drift, with the cursor pulling nearby nodes.
   Not started for reduced motion, save-data, or a missing WebGL context. */
(function () {
  var graphInitialized = false;
  function initGraph() {
  if (graphInitialized) return;
  var canvas = document.getElementById("agent-graph");
  if (!canvas) return;
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motionQuery.matches) return;
  var saveData = navigator.connection && navigator.connection.saveData;
  if (saveData) return;

  var gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    powerPreference: "low-power"
  });
  if (!gl) return;

  var mobile = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  var dprCap = mobile ? 1.25 : 1.6;
  var count = mobile ? 28 : 48;
  var linkDistance = mobile ? 0.2 : 0.16;

  function hexToRgb(hex) {
    var h = (hex || "").trim().replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return [0.55, 0.18, 0.16];
    var n = parseInt(h, 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function readColor(name, fallback) {
    return hexToRgb(getComputedStyle(document.documentElement).getPropertyValue(name) || fallback);
  }

  var accent = readColor("--accent", "#e8c47a");
  var ink = readColor("--ink", "#f6edd8");

  function compile(type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function program(vs, fs) {
    var v = compile(gl.VERTEX_SHADER, vs);
    var f = compile(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    var p = gl.createProgram();
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return p;
  }

  var pointSource = [
    "attribute vec2 aPos; attribute float aSize; void main(){ gl_Position=vec4(aPos*2.0-1.0,0.0,1.0); gl_Position.y*=-1.0; gl_PointSize=aSize; }",
    "precision mediump float; uniform vec3 uColor; void main(){ vec2 c=gl_PointCoord*2.0-1.0; float d=dot(c,c); if(d>1.0) discard; float halo=exp(-d*4.2)*0.48; float core=1.0-smoothstep(0.02,0.24,d); float a=clamp(core+halo,0.0,1.0); vec3 col=mix(uColor,vec3(1.0,0.98,0.92),core*0.65); gl_FragColor=vec4(col,a); }"
  ];
  var lineSource = [
    "attribute vec2 aPos; void main(){ gl_Position=vec4(aPos*2.0-1.0,0.0,1.0); gl_Position.y*=-1.0; }",
    "precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }"
  ];
  var pointProg = null;
  var lineProg = null;
  var pointBuf = null;
  var lineBuf = null;
  var linePos = -1;
  var pointPos = -1;
  var pointSize = -1;
  var lineColor = null;
  var pointColor = null;

  function rebuildGraphics() {
    pointProg = program(pointSource[0], pointSource[1]);
    lineProg = program(lineSource[0], lineSource[1]);
    if (!pointProg || !lineProg) return false;
    pointBuf = gl.createBuffer();
    lineBuf = gl.createBuffer();
    linePos = gl.getAttribLocation(lineProg, "aPos");
    pointPos = gl.getAttribLocation(pointProg, "aPos");
    pointSize = gl.getAttribLocation(pointProg, "aSize");
    lineColor = gl.getUniformLocation(lineProg, "uColor");
    pointColor = gl.getUniformLocation(pointProg, "uColor");
    return linePos >= 0 && pointPos >= 0 && pointSize >= 0;
  }
  if (!rebuildGraphics()) return;
  graphInitialized = true;

  var projects = Array.prototype.slice.call(document.querySelectorAll("article.project")).slice(0, 18);
  var nodes = [];
  var i;
  for (i = 0; i < projects.length; i++) {
    nodes.push({
      hx: mobile ? 0.78 : 0.72 + (i % 2) * 0.16,
      hy: 0.18 + (i / Math.max(projects.length - 1, 1)) * 0.64,
      x: 0,
      y: 0,
      phase: i * 0.7,
      amp: 0.006,
      pull: 0.35,
      size: mobile ? 5 : 6,
      id: projects[i].id,
      label: (projects[i].querySelector("h4") || {}).textContent || ""
    });
  }
  while (nodes.length < count) {
    var nIndex = nodes.length;
    var cluster = nIndex < count * 0.62 ? 0 : 1;
    var ang = Math.random() * Math.PI * 2;
    var rad = 0.08 + Math.random() * (cluster === 0 ? 0.2 : 0.16);
    var cx = cluster === 0 ? (mobile ? 0.84 : 0.7) : (mobile ? 0.96 : 0.86);
    var cy = cluster === 0 ? (mobile ? 0.2 : 0.46) : (mobile ? 0.34 : 0.58);
    nodes.push({
      hx: cx + Math.cos(ang) * rad,
      hy: cy + Math.sin(ang) * rad * 0.85,
      x: 0,
      y: 0,
      phase: Math.random() * Math.PI * 2,
      amp: 0.008 + Math.random() * 0.016,
      pull: 0.25 + Math.random() * 0.75,
      size: (mobile ? 3.5 : 4.5) + Math.random() * 3.5
    });
  }

  var pointData = new Float32Array(nodes.length * 3);
  var lineData = new Float32Array((nodes.length * (nodes.length - 1) / 2) * 4);
  var hiData = new Float32Array(nodes.length * 4);
  var pointer = { x: 0.74, y: 0.42, on: false };
  var running = false;
  var hasSimulatedOnce = false;
  var raf = 0;
  var last = 0;
  var userPaused = Boolean(window.__scenePaused);
  var stoppedForReduced = false;
  var heroVisible = false;
  var contextLost = false;
  var hoveredId = "";
  var hero = canvas.closest(".hero");
  if (hero) hero.classList.add("has-graph");

  var labelBar = document.getElementById("graph-labels");
  var pause = document.getElementById("graph-pause");

  var labels = [];
  nodes.forEach(function (node) {
    if (!node.id) return;
    var button = document.createElement("button");
    button.type = "button";
    button.className = "graph-label";
    button.textContent = (node.label || "").trim();
    function setHover(on) {
      hoveredId = on ? node.id : "";
      if (!stoppedForReduced && !running && !gl.isContextLost()) {
        if (!hasSimulatedOnce) simulate(0);
        draw();
      }
    }
    button.addEventListener("pointerenter", function () { setHover(true); });
    button.addEventListener("pointerleave", function () { setHover(false); });
    button.addEventListener("focus", function () { setHover(true); });
    button.addEventListener("blur", function () { setHover(false); });
    button.addEventListener("click", function () {
      window.dispatchEvent(new CustomEvent("graph:navigate", { detail: { id: node.id } }));
      if (location.hash !== "#" + node.id) {
        if (history.pushState) history.pushState(null, "", "#" + node.id);
        else location.hash = "#" + node.id;
      }
    });
    if (labelBar && pause && pause.parentNode === labelBar) labelBar.insertBefore(button, pause);
    else if (labelBar) labelBar.appendChild(button);
    else (hero || canvas.parentNode).appendChild(button);
    labels.push(button);
  });

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    var w = Math.max(1, Math.floor(rect.width * dpr));
    var h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function simulate(time) {
    hasSimulatedOnce = true;
    var t = time * 0.001;
    for (i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var x = n.hx + Math.sin(t * 0.45 + n.phase) * n.amp;
      var y = n.hy + Math.cos(t * 0.37 + n.phase * 1.3) * n.amp;
      if (pointer.on) {
        var dx = pointer.x - x;
        var dy = pointer.y - y;
        var influence = Math.exp(-(dx * dx + dy * dy) * (mobile ? 5 : 7));
        x += dx * influence * 0.55 * n.pull;
        y += dy * influence * 0.55 * n.pull;
      }
      n.x = x;
      n.y = y;
    }
  }

  function draw() {
    if (gl.isContextLost()) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    var lines = 0;
    var hiLines = 0;
    var a;
    var b;
    var j;
    for (a = 0; a < nodes.length; a++) {
      for (j = a + 1; j < nodes.length; j++) {
        var dx = nodes[a].x - nodes[j].x;
        var dy = nodes[a].y - nodes[j].y;
        if (dx * dx + dy * dy < linkDistance * linkDistance) {
          if (hoveredId && (nodes[a].id === hoveredId || nodes[j].id === hoveredId)) {
            var hAt = hiLines * 4;
            hiData[hAt] = nodes[a].x;
            hiData[hAt + 1] = nodes[a].y;
            hiData[hAt + 2] = nodes[j].x;
            hiData[hAt + 3] = nodes[j].y;
            hiLines += 1;
          } else {
            var at = lines * 4;
            lineData[at] = nodes[a].x;
            lineData[at + 1] = nodes[a].y;
            lineData[at + 2] = nodes[j].x;
            lineData[at + 3] = nodes[j].y;
            lines += 1;
          }
        }
      }
    }

    var isDark = document.documentElement.getAttribute("data-theme") !== "light";
    gl.useProgram(lineProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, lineData.subarray(0, lines * 4), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(linePos);
    gl.vertexAttribPointer(linePos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform4f(lineColor, accent[0], accent[1], accent[2], isDark ? (mobile ? 0.62 : 0.56) : (mobile ? 0.44 : 0.36));
    gl.drawArrays(gl.LINES, 0, lines * 2);

    if (hiLines > 0) {
      gl.bufferData(gl.ARRAY_BUFFER, hiData.subarray(0, hiLines * 4), gl.DYNAMIC_DRAW);
      gl.uniform4f(lineColor, accent[0], accent[1], accent[2], isDark ? 0.92 : 0.78);
      gl.drawArrays(gl.LINES, 0, hiLines * 2);
    }

    var pointScale = Math.min(window.devicePixelRatio || 1, dprCap);
    for (b = 0; b < nodes.length; b++) {
      var isHi = hoveredId && nodes[b].id === hoveredId;
      pointData[b * 3] = nodes[b].x;
      pointData[b * 3 + 1] = nodes[b].y;
      pointData[b * 3 + 2] = nodes[b].size * (isHi ? 3.8 : 2.35) * pointScale;
    }
    gl.useProgram(pointProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pointData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(pointPos);
    gl.enableVertexAttribArray(pointSize);
    gl.vertexAttribPointer(pointPos, 2, gl.FLOAT, false, 12, 0);
    gl.vertexAttribPointer(pointSize, 1, gl.FLOAT, false, 12, 8);
    var mix = mobile ? 0.58 : 0.74;
    gl.uniform3f(
      pointColor,
      accent[0] * mix + ink[0] * (1 - mix),
      accent[1] * mix + ink[1] * (1 - mix),
      accent[2] * mix + ink[2] * (1 - mix)
    );
    gl.drawArrays(gl.POINTS, 0, nodes.length);
  }

  function shouldRun() {
    return !stoppedForReduced && !userPaused && !contextLost && heroVisible && document.visibilityState !== "hidden";
  }

  function frame(now) {
    if (!running) {
      raf = 0;
      return;
    }
    raf = window.requestAnimationFrame(frame);
    if (now - last < (mobile ? 32 : 16)) return;
    last = now;
    simulate(now);
    draw();
  }

  function setRunning(on) {
    if (on === running) return;
    running = on;
    canvas.dataset.running = running ? "1" : "0";
    if (running && !raf) raf = window.requestAnimationFrame(frame);
  }

  var scrollQueued = false;
  function updateHero() {
    if (!hero) {
      heroVisible = true;
    } else {
      var rect = hero.getBoundingClientRect();
      heroVisible = rect.bottom > -80 && rect.top < window.innerHeight + 80;
    }
    syncRunning();
  }
  window.addEventListener("scroll", function () {
    if (scrollQueued) return;
    scrollQueued = true;
    window.requestAnimationFrame(function () {
      scrollQueued = false;
      updateHero();
    });
  }, { passive: true });

  function syncRunning() {
    setRunning(shouldRun());
  }

  window.addEventListener("scene:pause", function (event) {
    userPaused = Boolean(event.detail && event.detail.paused);
    syncRunning();
  });

  function onPointer(event) {
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = (event.clientX - rect.left) / rect.width;
    pointer.y = (event.clientY - rect.top) / rect.height;
    pointer.on = pointer.x > -0.05 && pointer.x < 1.05 && pointer.y > -0.05 && pointer.y < 1.05;
  }
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("pointerout", function (event) {
    if (!event.relatedTarget) pointer.on = false;
  });

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", syncRunning);

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      heroVisible = entries.some(function (entry) { return entry.isIntersecting; });
      syncRunning();
    }, { rootMargin: "80px" });
    io.observe(canvas);
  } else {
    heroVisible = true;
    syncRunning();
  }

  function stopForReducedMotion() {
    stoppedForReduced = true;
    syncRunning();
    if (!gl.isContextLost()) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (pause) pause.hidden = true;
    labels.forEach(function (label) { label.hidden = true; });
    if (hero) hero.classList.remove("has-graph");
  }
  function resumeFromReducedMotion() {
    stoppedForReduced = false;
    if (pause) pause.hidden = false;
    labels.forEach(function (label) { label.hidden = false; });
    if (hero) hero.classList.add("has-graph");
    if (contextLost || gl.isContextLost()) return;
    resize();
    if (!hasSimulatedOnce) simulate(0);
    draw();
    syncRunning();
  }
  window.addEventListener("motion:reduce", stopForReducedMotion);
  window.addEventListener("motion:allow", resumeFromReducedMotion);
  if (!window.__motionManaged && motionQuery.addEventListener) {
    motionQuery.addEventListener("change", function (event) {
      if (event.matches) stopForReducedMotion();
      else resumeFromReducedMotion();
    });
  }

  canvas.addEventListener("webglcontextlost", function (event) {
    event.preventDefault();
    contextLost = true;
    syncRunning();
  });
  canvas.addEventListener("webglcontextrestored", function () {
    contextLost = false;
    if (!rebuildGraphics()) {
      contextLost = true;
      syncRunning();
      return;
    }
    resize();
    if (stoppedForReduced) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      syncRunning();
      return;
    }
    if (!hasSimulatedOnce) simulate(0);
    draw();
    syncRunning();
  });

  new MutationObserver(function () {
    accent = readColor("--accent", "#f0cc82");
    ink = readColor("--ink", "#faf2e1");
    if (!stoppedForReduced && !running && !gl.isContextLost()) {
      if (!hasSimulatedOnce) simulate(0);
      draw();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  resize();
  simulate(0);
  draw();
  }
  window.__initAgentGraph = initGraph;
  initGraph();
})();
