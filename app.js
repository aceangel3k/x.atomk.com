(function () {
  "use strict";

  var YEAR = 2026;
  var MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  var DOW = ["S", "M", "T", "W", "T", "F", "S"];

  var EXPERIMENTS = [
    {
      slug: "first-light",
      title: "First Light",
      url: "https://x.atomk.com/first-light/",
      note: "Blue hour fireworks over a glass bay. Tap to launch, hold to charge.",
      date: "2027-01-01"
    },
    {
      slug: "aero",
      title: "Aero Atrium",
      url: "/aero/",
      note: "Smash-style mecha fighter. Lose your mech, eject at lemming scale, race for the spare.",
      date: "2026-12-31"
    },
    {
      slug: "senna",
      title: "Senna",
      url: "https://x.atomk.com/senna/",
      note: "An original J-pop idol drawn with sprite stacking, dancing a Hare Hare Yukai loop. Drag to turn her around.",
      date: "2026-12-30"
    },
    {
      slug: "grove",
      title: "Grove",
      url: "https://x.atomk.com/grove/",
      note: "An explorable grove around a pond. Drag to look, and use WASD or the arrows to walk.",
      date: "2026-12-29"
    },
    {
      slug: "sakura",
      title: "Sakura Storm",
      url: "https://x.atomk.com/sakura/",
      note: "A Tokyo rooftop under a storm of petals. Stir the wind, tap the sky for lightning, and watch the moon turn.",
      date: "2026-12-29"
    },
    {
      slug: "wash",
      title: "Wash",
      url: "https://x.atomk.com/wash/",
      note: "Turn a photo into ink on paper. Set how dark and how loose the wash is, then download it.",
      date: "2026-12-29"
    },
    {
      slug: "fluid",
      title: "Ink",
      url: "https://x.atomk.com/fluid/",
      note: "Ink on paper. Stir it with the pointer or a finger.",
      date: "2026-12-28"
    },
    {
      slug: "tetris",
      title: "Tetris",
      url: "https://x.atomk.com/tetris/",
      note: "A Three.js Tetris, played in the browser.",
      date: "2026-12-28"
    },
    {
      slug: "groktris",
      title: "Groktris",
      url: "https://x.atomk.com/groktris/",
      note: "Neon 3D Tetris with hold, a ghost piece, and touch controls.",
      date: "2026-12-28"
    },
    {
      slug: "snake",
      title: "Snake",
      url: "https://x.atomk.com/snake/",
      note: "A Three.js Snake. Eat the orbs and don't crash.",
      date: "2026-12-28"
    },
    {
      slug: "spaceport",
      title: "Cyan Orbital Spaceport",
      url: "https://www.atomk.com/ds-oribalstation-fpv/index.html",
      note: "An orbital spaceport flythrough with an FPV freestyle camera.",
      date: "2026-12-26"
    }
  ];

  var BY_DATE = {};
  EXPERIMENTS.forEach(function (e) {
    (BY_DATE[e.date] = BY_DATE[e.date] || []).push(e);
  });

  var MIN_YEAR = 2026;
  var MAX_YEAR = 2026;
  var LATEST_DATE = "";
  EXPERIMENTS.forEach(function (e) {
    var y = parseInt(e.date.slice(0, 4), 10);
    MIN_YEAR = Math.min(MIN_YEAR, y);
    MAX_YEAR = Math.max(MAX_YEAR, y);
    if (!LATEST_DATE || e.date > LATEST_DATE) LATEST_DATE = e.date;
  });

  var stageEl = document.getElementById("stage");
  var monthsEl = document.getElementById("months");
  var namesEl = document.getElementById("month-names");
  var prevBtn = document.getElementById("cal-prev");
  var nextBtn = document.getElementById("cal-next");
  var countEl = document.getElementById("count");

  var PHONE_QUERY = "(max-width: 700px)";
  var FRAME_LOGICAL_WIDTH = 480;

  var state = {
    view: "index",       // index | day | single
    date: null,
    slug: null,
    windowStart: 10,     // first month of the 3-month window (1-12)
    phoneMonth: 12       // single month shown on phone
  };

  countEl.textContent = EXPERIMENTS.length + " experiments";

  /* ---------- helpers ---------- */

  function pad2(n) { return n < 10 ? "0" + n : "" + n; }

  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }

  function firstDow(y, m) { return new Date(y, m - 1, 1).getDay(); }

  function isPhone() {
    return window.matchMedia(PHONE_QUERY).matches;
  }

  function longDate(iso) {
    var p = iso.split("-");
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    var dows = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    return dows[d.getDay()] + ", " + MONTH_NAMES[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- phone iframe scaling ---------- */

  var frameBox = null;
  var frameResizeObserver = null;

  function updateFrameScale() {
    if (!frameBox) return;

    if (!isPhone()) {
      frameBox.style.removeProperty("--frame-scale");
      return;
    }

    var w = frameBox.clientWidth;
    if (!w) return;

    var scale = Math.min(1, w / FRAME_LOGICAL_WIDTH);
    frameBox.style.setProperty("--frame-scale", String(scale));
  }

  function attachFrameBox(box) {
    if (frameResizeObserver) {
      frameResizeObserver.disconnect();
      frameResizeObserver = null;
    }
    frameBox = box;

    if (!box) return;

    if (typeof ResizeObserver !== "undefined") {
      frameResizeObserver = new ResizeObserver(function () {
        updateFrameScale();
      });
      frameResizeObserver.observe(box);
    }

    updateFrameScale();
  }

  /* ---------- routing ---------- */

  function parseHash() {
    var h = location.hash || "#/";
    h = h.replace(/^#\/?/, "");
    var parts = h.split("/").filter(Boolean);
    if (parts.length === 0) return { view: "index" };
    if (parts.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
      return { view: "day", date: parts[0] };
    }
    if (parts.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
      return { view: "single", date: parts[0], slug: parts[1] };
    }
    return { view: "index" };
  }

  function applyRoute() {
    var r = parseHash();
    state.view = r.view;
    state.date = r.date || null;
    state.slug = r.slug || null;

    if (state.date) {
      var y = parseInt(state.date.slice(0, 4), 10);
      if (y >= MIN_YEAR && y <= MAX_YEAR) {
        YEAR = y;
        var m = parseInt(state.date.slice(5, 7), 10);
        state.windowStart = windowStartForMonth(m);
        state.phoneMonth = m;
      }
    } else if (LATEST_DATE > "2026-12-31") {
      YEAR = parseInt(LATEST_DATE.slice(0, 4), 10);
      var latestMonth = parseInt(LATEST_DATE.slice(5, 7), 10);
      state.windowStart = windowStartForMonth(latestMonth);
      state.phoneMonth = latestMonth;
    } else if (MAX_YEAR > MIN_YEAR) {
      YEAR = 2026;
      state.windowStart = 10;
      state.phoneMonth = 12;
    }
    render();
  }

  function windowStartForMonth(m) {
    return Math.floor((m - 1) / 3) * 3 + 1;
  }

  /* ---------- stage rendering ---------- */

  function renderStage() {
    stageEl.innerHTML = "";
    attachFrameBox(null);

    stageEl.classList.toggle("stage--day", state.view === "day");

    var inner = el("div", "stage__inner");

    if (state.view === "index") {
      renderIndex(inner);
    } else if (state.view === "day") {
      renderDay(inner);
    } else if (state.view === "single") {
      renderSingle(inner);
    }

    stageEl.appendChild(inner);

    // opening a view should start at the top of the stage
    stageEl.scrollTop = 0;
  }

  function renderIndex(root) {
    var date = "";
    EXPERIMENTS.forEach(function (e) {
      if (!date || e.date > date) date = e.date;
    });
    var list = BY_DATE[date] || [];

    root.appendChild(el("p", "dateline", longDate(date)));

    var ul = el("ol", "index-list");
    list.forEach(function (e) {
      var li = el("li", "index-row");

      var body = el("div", "index-row__body");
      body.appendChild(el("h2", "index-row__title", e.title));
      body.appendChild(el("p", "index-row__note", e.note));
      li.appendChild(body);

      var a = el("a", "index-row__action", "Open");
      a.href = "#/" + e.date + "/" + e.slug;
      li.appendChild(a);

      ul.appendChild(li);
    });
    root.appendChild(ul);
  }

  function renderDay(root) {
    var date = state.date;
    var list = BY_DATE[date] || [];

    var head = el("div", "day-head");
    head.appendChild(el("h1", "day-head__title", longDate(date)));
    var back = el("a", "day-head__back", "Index");
    back.href = "#/";
    head.appendChild(back);
    root.appendChild(head);

    if (list.length === 0) {
      root.appendChild(el("p", "index-row__note", "No experiments on this day."));
      return;
    }

    var ul = el("ol", "exp-list");
    list.forEach(function (e) {
      var li = el("li", "exp");

      var h = el("div", "exp__head");
      var title = el("h2", "exp__title");
      var titleLink = el("a", null, e.title);
      titleLink.href = "#/" + e.date + "/" + e.slug;
      title.appendChild(titleLink);
      h.appendChild(title);
      li.appendChild(h);

      li.appendChild(el("p", "exp__note", e.note));

      var open = el("a", "exp__open", "Open");
      open.href = e.url;
      open.target = "_blank";
      open.rel = "noopener noreferrer";
      li.appendChild(open);

      ul.appendChild(li);
    });
    root.appendChild(ul);
  }

  function renderSingle(root) {
    var date = state.date;
    var list = BY_DATE[date] || [];
    var exp = list.filter(function (e) { return e.slug === state.slug; })[0];

    if (!exp) {
      root.appendChild(el("p", "index-row__note", "Experiment not found."));
      var back = el("a", "exp__open", "Back to index");
      back.href = "#/";
      root.appendChild(back);
      return;
    }

    var wrap = el("div", "single");

    var bar = el("div", "single__bar");

    var backLink = el("a", "single__back", "Back to day");
    backLink.href = "#/" + exp.date;
    bar.appendChild(backLink);

    bar.appendChild(el("span", "single__date", longDate(exp.date)));
    bar.appendChild(el("h1", "single__title", exp.title));

    var open = el("a", "single__open", "Open experiment");
    open.href = exp.url;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    bar.appendChild(open);

    wrap.appendChild(bar);

    wrap.appendChild(el("p", "single__note", exp.note));

    var box = el("div", "single__framebox");

    var frame = document.createElement("iframe");
    frame.className = "single__frame";
    frame.src = exp.url;
    frame.title = exp.title + " experiment";
    frame.setAttribute("referrerpolicy", "no-referrer");
    box.appendChild(frame);

    wrap.appendChild(box);

    root.appendChild(wrap);

    attachFrameBox(box);
  }

  /* ---------- calendar rendering ---------- */

  function renderCalendar() {
    monthsEl.innerHTML = "";
    namesEl.innerHTML = "";

    renderMonthNames();
    renderNav();

    if (isPhone()) {
      monthsEl.appendChild(buildMonth(state.phoneMonth));
    } else {
      for (var i = 0; i < 3; i++) {
        var m = state.windowStart + i;
        if (m > 12) break;
        monthsEl.appendChild(buildMonth(m));
      }
    }

    scrollShownMonthIntoView();
  }

  function renderMonthNames() {
    var HAS_MONTH = {};
    EXPERIMENTS.forEach(function (e) {
      if (parseInt(e.date.slice(0, 4), 10) === YEAR) {
        HAS_MONTH[parseInt(e.date.slice(5, 7), 10)] = true;
      }
    });
    var headerYear = document.querySelector(".topbar__year");
    if (headerYear) headerYear.textContent = String(YEAR);

    for (var m = 1; m <= 12; m++) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "monthname";
      if (HAS_MONTH[m]) b.className += " monthname--has";
      if (isPhone()) {
        if (m === state.phoneMonth) b.className += " monthname--shown";
      } else if (m >= state.windowStart && m < state.windowStart + 3) {
        b.className += " monthname--shown";
      }
      b.textContent = MONTH_NAMES[m - 1];
      b.setAttribute("aria-label", MONTH_NAMES[m - 1] + " " + YEAR);
      b.addEventListener("click", function (m) {
        return function () {
          if (isPhone()) {
            state.phoneMonth = m;
          } else {
            state.windowStart = windowStartForMonth(m);
          }
          renderCalendar();
        };
      }(m));
      namesEl.appendChild(b);
    }
  }

  function scrollShownMonthIntoView() {
    var shown = namesEl.querySelector(".monthname--shown");
    if (!shown) return;

    if (namesEl.scrollWidth <= namesEl.clientWidth + 1) return;

    var target = shown.offsetLeft - (namesEl.clientWidth - shown.offsetWidth) / 2;
    var max = namesEl.scrollWidth - namesEl.clientWidth;
    if (target < 0) target = 0;
    if (target > max) target = max;

    namesEl.scrollLeft = target;
  }

  function renderNav() {
    if (isPhone()) {
      prevBtn.disabled = state.phoneMonth <= 1 && YEAR <= MIN_YEAR;
      nextBtn.disabled = state.phoneMonth >= 12 && YEAR >= MAX_YEAR;
      prevBtn.setAttribute("aria-label", "Previous month");
      nextBtn.setAttribute("aria-label", "Next month");
    } else {
      prevBtn.disabled = state.windowStart <= 1 && YEAR <= MIN_YEAR;
      nextBtn.disabled = state.windowStart + 3 > 12 && YEAR >= MAX_YEAR;
      prevBtn.setAttribute("aria-label", "Previous three months");
      nextBtn.setAttribute("aria-label", "Next three months");
    }
  }

  prevBtn.addEventListener("click", function () {
    if (isPhone()) {
      if (state.phoneMonth > 1) {
        state.phoneMonth--;
      } else if (YEAR > MIN_YEAR) {
        YEAR--;
        state.phoneMonth = 12;
        state.windowStart = 10;
      }
    } else {
      if (state.windowStart > 1) {
        state.windowStart -= 3;
      } else if (YEAR > MIN_YEAR) {
        YEAR--;
        state.windowStart = 10;
        state.phoneMonth = 12;
      }
    }
    renderCalendar();
  });

  nextBtn.addEventListener("click", function () {
    if (isPhone()) {
      if (state.phoneMonth < 12) {
        state.phoneMonth++;
      } else if (YEAR < MAX_YEAR) {
        YEAR++;
        state.phoneMonth = 1;
        state.windowStart = 1;
      }
    } else {
      if (state.windowStart < 10) {
        state.windowStart += 3;
      } else if (YEAR < MAX_YEAR) {
        YEAR++;
        state.windowStart = 1;
        state.phoneMonth = 1;
      }
    }
    renderCalendar();
  });

  function buildMonth(m) {
    var box = el("div", "month");

    var head = el("div", "month__head");
    head.appendChild(el("h2", "month__name", MONTH_NAMES[m - 1]));
    head.appendChild(el("span", "month__year", String(YEAR)));
    box.appendChild(head);

    var grid = el("div", "month__grid");

    DOW.forEach(function (d) {
      grid.appendChild(el("div", "month__dow", d));
    });

    var first = firstDow(YEAR, m);
    for (var i = 0; i < first; i++) {
      grid.appendChild(el("div", "day day--empty"));
    }

    var total = daysInMonth(YEAR, m);
    for (var d = 1; d <= total; d++) {
      var iso = YEAR + "-" + pad2(m) + "-" + pad2(d);
      var has = !!BY_DATE[iso];
      var isCurrent = state.date === iso;

      if (has) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "day day--has" + (isCurrent ? " day--current" : "");
        btn.textContent = String(d);
        btn.setAttribute("aria-label", longDate(iso) + " — " + BY_DATE[iso].length + " experiment(s)");
        btn.setAttribute("aria-current", isCurrent ? "date" : "false");
        btn.addEventListener("click", function (iso) {
          return function () { location.hash = "#/" + iso; };
        }(iso));
        grid.appendChild(btn);
      } else {
        grid.appendChild(el("span", "day", String(d)));
      }
    }

    box.appendChild(grid);
    return box;
  }

  /* ---------- render ---------- */

  function render() {
    renderStage();
    renderCalendar();
    updateFrameScale();
  }

  /* ---------- events ---------- */

  window.addEventListener("hashchange", applyRoute);

  window.addEventListener("resize", function () {
    updateFrameScale();
  });

  var mq = window.matchMedia(PHONE_QUERY);
  if (mq.addEventListener) {
    mq.addEventListener("change", function () {
      renderCalendar();
      updateFrameScale();
    });
  } else if (mq.addListener) {
    mq.addListener(function () {
      renderCalendar();
      updateFrameScale();
    });
  }

  /* ---------- boot ---------- */

  state.windowStart = 10;
  state.phoneMonth = 12;
  applyRoute();
})();
