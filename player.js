/* 嗑瓜子播放器 — player.js
 * 自包含 HTML5 / HLS 播放器（无第三方 UI 依赖）
 * 能力：自定义控制栏 / 拖动与点击进度 / 缓冲显示 / 音量 / 倍速 / 清晰度切换 /
 *       播放列表（选集）/ 全屏 / 画中画 / 快捷键 / 断点续播 / 自动下一集 / 错误重试 /
 *       触摸手势（左亮度 / 右音量 / 横向进度 / 双击播放暂停 / 按住加速、松手恢复）/ 就地切集
 * 对外暴露：window.GzPlayer.mount(box, opts) -> { destroy(), switchEpisode(i, info) }
 */
(function (global) {
  "use strict";
  if (global.GzPlayer) return;

  var RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  var LS_RATE = "gz_playback_rate";      // 兼容旧版倍速记忆键
  var LS_VOL = "gz_player_volume";
  var LS_MUTE = "gz_player_muted";
  var LS_QUALITY = "gz_player_quality";
  var LS_POS = "gz_player_positions";
  var POS_MAX = 120;

  var ICON = {
    play: '<path d="M8 5v14l11-7z"/>',
    pause: '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
    replay: '<path d="M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/>',
    prev: '<path d="M18 18l-8.5-6L18 6v12zM8 6H6v12h2V6z"/>',
    next: '<path d="M6 18l8.5-6L6 6v12zM16 6h2v12h-2z"/>',
    vol: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>',
    mute: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.6 3l2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4-2.7-2.7z"/>',
    fs: '<path d="M5 5h5V3H3v7h2V5zm14 0v5h2V3h-7v2h5zm0 14v-5h2v7h-7v-2h5zM5 19v-5H3v7h7v-2H5z"/>',
    fsExit: '<path d="M10 4H8v6h6V8h-4V4zM4 10v2h6V6H8v4H4zm10 10h2v-6h-6v2h4v4zm6-6v-2h-6v6h2v-4h4z"/>',
    list: '<path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4z"/>',
    pip: '<path d="M19 7h-8v6h8V7zm2-4H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18v14z"/>'
  };

  /* 手势 HUD 图标（独立于控制栏图标） */
  var HUD_ICO = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M19.1 4.9l-1.6 1.6M6.5 17.5l-1.6 1.6"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 6l7 6-7 6V6zm8 0l7 6-7 6V6zm8 1h2v10h-2z"/></svg>',
    rew: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 6l-7 6 7 6V6zM13 6l-7 6 7 6V6zM3 7h2v10H3z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + ICON.vol + '</svg>',
    mute: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + ICON.mute + '</svg>'
  };
  var BRI_MIN = 0.25, BRI_MAX = 1.6;
  var LP_RATE = 3, LP_DELAY = 320, TAP_WAIT = 240, BOOST_FILL = 3; // 长按触发：按住期间 3× 加速，松手即恢复原倍速

  function svg(name) {
    return '<svg class="gz-ico" viewBox="0 0 24 24" aria-hidden="true">' + (ICON[name] || "") + "</svg>";
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + pad2(m) : "" + m) + ":" + pad2(s);
  }
  function rateLabel(r) {
    r = Math.round(r * 100) / 100;
    return (r === Math.floor(r) ? r.toFixed(1) : String(r)) + "x";
  }
  function levelLabel(l) {
    if (!l) return "";
    return l.height ? l.height + "p" : Math.round((l.bitrate || 0) / 1000) + "kbps";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function lsGet(k, d) {
    try { var v = global.localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; }
  }
  function lsSet(k, v) {
    try { global.localStorage.setItem(k, v); } catch (e) {}
  }

  /* ---------- 播放进度记忆（localStorage，多集独立） ---------- */
  function readPositions() {
    try {
      var o = JSON.parse(lsGet(LS_POS, "{}"));
      return o && typeof o === "object" ? o : {};
    } catch (e) { return {}; }
  }
  function writePositions(o) { lsSet(LS_POS, JSON.stringify(o)); }
  function getPos(key) {
    var p = readPositions()[key];
    return p && typeof p.t === "number" && isFinite(p.t) ? p : null;
  }
  function setPos(key, t, d) {
    var o = readPositions();
    o[key] = { t: Math.round(t), d: Math.round(d), ts: Date.now() };
    var keys = Object.keys(o);
    if (keys.length > POS_MAX) {
      keys.sort(function (a, b) { return (o[a].ts || 0) - (o[b].ts || 0); });
      for (var i = 0; i < keys.length - POS_MAX; i++) delete o[keys[i]];
    }
    writePositions(o);
  }
  function clearPos(key) {
    var o = readPositions();
    if (o[key]) { delete o[key]; writePositions(o); }
  }

  /* ============================================================
   * mount(box, opts)
   * opts: src, poster, title, subtitle, episodes[{name}], currentIndex,
   *       resumeKey, onSelectEpisode(i)
   * ============================================================ */
  function mount(box, opts) {
    opts = opts || {};
    var doc = global.document;
    if (!box || !doc) throw new Error("GzPlayer.mount: 缺少挂载容器");

    var episodes = Array.isArray(opts.episodes) ? opts.episodes : [];
    var curIdx = Number(opts.currentIndex) || 0;
    if (!(curIdx >= 0 && curIdx < episodes.length)) curIdx = 0;
    var posKey = opts.resumeKey ? String(opts.resumeKey) : "";
    // 当前片源信息（切集时通过 switchEpisode 就地替换，不重建播放器）
    var media = {
      src: opts.src || "",
      poster: opts.poster || "",
      title: opts.title || "",
      subtitle: opts.subtitle || ""
    };
    function hasPrev() { return curIdx > 0; }
    function hasNext() { return curIdx >= 0 && curIdx < episodes.length - 1; }

    /* ---------- DOM ---------- */
    var root = doc.createElement("div");
    root.className = "gz-player";
    root.tabIndex = 0;
    root.innerHTML = [
      '<video class="gz-video" playsinline webkit-playsinline preload="metadata"></video>',
      '<div class="gz-top"><div class="gz-title"><div class="gz-t1"></div><div class="gz-t2"></div></div></div>',
      '<div class="gz-center">',
        '<div class="gz-spin" aria-hidden="true"></div>',
        '<button type="button" class="gz-bigplay" aria-label="播放"></button>',
        '<div class="gz-err">',
          '<div class="gz-err-msg"></div>',
          '<div class="gz-err-btns">',
            '<button type="button" data-act="err-retry">重试</button>',
            '<button type="button" class="gz-err-next" data-act="err-next">下一集</button>',
          '</div>',
        '</div>',
      '</div>',
      '<div class="gz-toast" aria-live="polite"></div>',
      '<div class="gz-hud" aria-hidden="true">',
        '<div class="gz-hud-ico"></div>',
        '<div class="gz-hud-body"><div class="gz-hud-text"></div><div class="gz-hud-bar"><i></i></div></div>',
      '</div>',
      '<div class="gz-boost" aria-hidden="true">',
        '<span class="gz-boost-ico">' + HUD_ICO.fwd + '</span>',
        '<span class="gz-boost-text">正在3s加速</span>',
        '<span class="gz-boost-bar"><i></i></span>',
      '</div>',
      '<div class="gz-controls">',
        '<div class="gz-progress" role="slider" aria-label="播放进度" tabindex="-1">',
          '<div class="gz-track">',
            '<div class="gz-buf"></div>',
            '<div class="gz-played"><i class="gz-thumb"></i></div>',
          '</div>',
          '<div class="gz-tip"></div>',
        '</div>',
        '<div class="gz-row">',
          '<button type="button" class="gz-btn" data-act="play" title="播放/暂停 (空格)">' + svg("play") + '</button>',
          '<button type="button" class="gz-btn" data-act="prev" title="上一集 (B)">' + svg("prev") + '</button>',
          '<button type="button" class="gz-btn" data-act="next" title="下一集 (N)">' + svg("next") + '</button>',
          '<span class="gz-time"><span class="gz-cur">00:00</span><span class="gz-sep">/</span><span class="gz-dur">00:00</span></span>',
          '<span class="gz-spacer"></span>',
          '<button type="button" class="gz-btn gz-btn-text" data-act="episodes" title="播放列表 (E)">' + svg("list") + '<span class="gz-label">选集</span></button>',
          '<button type="button" class="gz-btn gz-btn-text gz-q-btn" data-act="quality" title="清晰度" style="display:none"><span class="gz-q-label">自动</span></button>',
          '<button type="button" class="gz-btn gz-btn-text gz-rate-btn" data-act="rate" title="倍速 (Shift+, / Shift+.)"><span class="gz-rate-label">1.0x</span></button>',
          '<div class="gz-vol">',
            '<button type="button" class="gz-btn" data-act="mute" title="静音 (M)">' + svg("vol") + '</button>',
            '<input type="range" class="gz-vol-range" min="0" max="1" step="0.02" aria-label="音量" />',
          '</div>',
          '<button type="button" class="gz-btn gz-pip-btn" data-act="pip" title="画中画 (P)">' + svg("pip") + '</button>',
          '<button type="button" class="gz-btn gz-fs-btn" data-act="fs" title="全屏 (F)">' + svg("fs") + '</button>',
          '<button type="button" class="gz-btn gz-help-btn" data-act="help" title="快捷键 (?)">?</button>',
        '</div>',
      '</div>',
      '<div class="gz-panel gz-panel-rate" role="menu"></div>',
      '<div class="gz-panel gz-panel-quality" role="menu"></div>',
      '<div class="gz-panel gz-panel-episodes"></div>',
      '<div class="gz-help">',
        '<div class="gz-help-box">',
          '<div class="gz-help-head"><b>播放器快捷键</b><button type="button" class="gz-help-close" data-act="help" aria-label="关闭">✕</button></div>',
          '<ul>',
            '<li><span><kbd>空格</kbd> / <kbd>K</kbd></span><span>播放 / 暂停</span></li>',
            '<li><span><kbd>←</kbd> / <kbd>→</kbd></span><span>快退 / 快进 5 秒</span></li>',
            '<li><span><kbd>J</kbd> / <kbd>L</kbd></span><span>快退 / 快进 10 秒</span></li>',
            '<li><span><kbd>↑</kbd> / <kbd>↓</kbd></span><span>音量 ±5%</span></li>',
            '<li><span><kbd>M</kbd></span><span>静音开关</span></li>',
            '<li><span><kbd>F</kbd></span><span>全屏 / 退出全屏</span></li>',
            '<li><span><kbd>P</kbd></span><span>画中画</span></li>',
            '<li><span><kbd>E</kbd></span><span>打开 / 关闭播放列表</span></li>',
            '<li><span><kbd>N</kbd> / <kbd>B</kbd></span><span>下一集 / 上一集</span></li>',
            '<li><span><kbd>0</kbd> – <kbd>9</kbd></span><span>跳转到 0% – 90%</span></li>',
            '<li><span><kbd>&lt;</kbd> / <kbd>&gt;</kbd></span><span>减速 / 加速</span></li>',
            '<li><span><kbd>左侧上下滑</kbd></span><span>调节亮度</span></li>',
            '<li><span><kbd>右侧上下滑</kbd></span><span>调节音量</span></li>',
            '<li><span><kbd>中间左右滑</kbd></span><span>快退 / 快进</span></li>',
            '<li><span><kbd>双击画面</kbd></span><span>播放 / 暂停</span></li>',
            '<li><span><kbd>按住画面</kbd></span><span>按住期间 3× 加速播放，松手恢复正常</span></li>',
            '<li><span><kbd>?</kbd></span><span>显示 / 隐藏本面板</span></li>',
            '<li><span><kbd>Esc</kbd></span><span>关闭面板</span></li>',
          '</ul>',
        '</div>',
      '</div>'
    ].join("");

    box.innerHTML = "";
    box.appendChild(root);

    /* ---------- 引用 ---------- */
    function q(sel) { return root.querySelector(sel); }
    var video = q(".gz-video");
    var titleEl = q(".gz-t1"), subEl = q(".gz-t2");
    var bigPlay = q(".gz-bigplay");
    var errMsgEl = q(".gz-err-msg");
    var errNextBtn = q(".gz-err-next");
    var toastEl = q(".gz-toast");
    var hudEl = q(".gz-hud"), hudIco = q(".gz-hud-ico"), hudText = q(".gz-hud-text"), hudBar = q(".gz-hud-bar"), hudFill = q(".gz-hud-bar i");
    var boostEl = q(".gz-boost"), boostFill = q(".gz-boost-bar i");
    var progressEl = q(".gz-progress");
    var trackEl = q(".gz-track");
    var bufEl = q(".gz-buf");
    var playedEl = q(".gz-played");
    var tipEl = q(".gz-tip");
    var curEl = q(".gz-cur");
    var durEl = q(".gz-dur");
    var playBtn = q('[data-act="play"]');
    var prevBtn = q('[data-act="prev"]');
    var nextBtn = q('[data-act="next"]');
    var epBtn = q('[data-act="episodes"]');
    var qBtn = q('[data-act="quality"]');
    var qLabelEl = q(".gz-q-label");
    var rateBtn = q('[data-act="rate"]');
    var rateLabelEl = q(".gz-rate-label");
    var muteBtn = q('[data-act="mute"]');
    var volRange = q(".gz-vol-range");
    var pipBtn = q('[data-act="pip"]');
    var fsBtn = q('[data-act="fs"]');
    var ratePanel = q(".gz-panel-rate");
    var qualityPanel = q(".gz-panel-quality");
    var epPanel = q(".gz-panel-episodes");
    var helpEl = q(".gz-help");

    function applyMeta() {
      titleEl.textContent = media.title || "";
      subEl.textContent = media.subtitle || "";
      titleEl.style.display = media.title ? "" : "none";
      subEl.style.display = media.subtitle ? "" : "none";
    }
    function updateEpisodeUI() {
      var multi = episodes.length > 1;
      if (multi) {
        prevBtn.style.display = "";
        nextBtn.style.display = "";
        epBtn.style.display = "";
        prevBtn.disabled = !hasPrev();
        nextBtn.disabled = !hasNext();
        prevBtn.title = hasPrev() ? "上一集 (B)" : "已是第一集";
        nextBtn.title = hasNext() ? "下一集 (N)" : "已是最后一集";
      } else {
        prevBtn.style.display = "none";
        nextBtn.style.display = "none";
        epBtn.style.display = "none";
      }
      errNextBtn.style.display = multi && hasNext() ? "" : "none";
      buildEpisodesPanel();
    }
    applyMeta();
    updateEpisodeUI();
    if (!(doc.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function")) {
      pipBtn.style.display = "none";
    }

    /* ---------- 状态 ---------- */
    var state = {
      destroyed: false,
      loaded: false,
      canPlay: false,
      errorShown: false,
      ended: false,
      dragging: false,
      dragPct: 0,
      rate: 1,
      duration: 0,
      levels: [],
      level: -1,
      autoLevel: -1,
      panel: null,
      helpOpen: false,
      netRetry: 0,
      mediaRetry: 0,
      resumed: false,
      native: false,
      hls: null,
      lp: false,        // 3 秒加速进行中
      boostStart: 0,    // 加速开始时的播放位置
      boostT0: 0,       // 加速开始时间戳
      gesture: false,   // 手势进行中
      brightness: 1     // 画面亮度（CSS filter，1 = 原始）
    };
    var timers = { idle: 0, toast: 0, save: 0, net: 0, click: 0, next: 0, lp: 0, boost: 0, boostTick: 0, tap: 0, hud: 0 };
    var lastVol = 1;

    /* ---------- 小工具 ---------- */
    function showToast(text) {
      toastEl.textContent = text;
      toastEl.classList.add("gz-show");
      clearTimeout(timers.toast);
      timers.toast = setTimeout(function () { toastEl.classList.remove("gz-show"); }, 1600);
    }

    /* ---------- 手势 HUD ---------- */
    function showHud(icon, text, pct) {
      if (!hudEl) return;
      if (icon != null) hudIco.innerHTML = icon;
      hudText.textContent = text || "";
      if (pct == null) {
        hudBar.style.display = "none";
      } else {
        hudBar.style.display = "";
        hudFill.style.width = Math.round(clamp(pct, 0, 1) * 100) + "%";
      }
      hudEl.classList.add("gz-show");
      clearTimeout(timers.hud);
    }
    function hideHudNow() {
      clearTimeout(timers.hud);
      if (hudEl) hudEl.classList.remove("gz-show");
    }
    function hideHudSoon(ms) {
      clearTimeout(timers.hud);
      timers.hud = setTimeout(function () {
        if (!state.lp) hudEl.classList.remove("gz-show");
      }, ms || 600);
    }

    function showControls() {
      root.classList.remove("gz-idle");
      clearTimeout(timers.idle);
      if (state.destroyed || state.panel || state.helpOpen || video.paused || video.ended) return;
      timers.idle = setTimeout(function () {
        if (state.destroyed || state.panel || state.helpOpen || state.dragging || state.gesture || state.lp) return;
        if (!video.paused && !video.ended) root.classList.add("gz-idle");
      }, 2600);
    }

    /* ---------- 状态同步 ---------- */
    function syncPlayState() {
      var playing = !video.paused && !video.ended;
      root.classList.toggle("gz-playing", playing);
      root.classList.toggle("gz-paused", !playing && state.canPlay && !state.errorShown && !state.ended);
      root.classList.toggle("gz-ended", !!state.ended && !state.errorShown);
      playBtn.innerHTML = svg(playing ? "pause" : "play");
      playBtn.title = playing ? "暂停 (空格)" : "播放 (空格)";
      bigPlay.innerHTML = svg(state.ended ? "replay" : "play");
      if (!playing) {
        clearTimeout(timers.idle);
        root.classList.remove("gz-idle");
      }
    }

    function syncRateUI() {
      rateLabelEl.textContent = rateLabel(state.rate);
      buildRatePanel();
    }

    function syncVolumeUI() {
      var eff = video.muted ? 0 : video.volume;
      volRange.value = String(eff);
      volRange.style.setProperty("--v", Math.round(eff * 100) + "%");
      muteBtn.innerHTML = svg(eff <= 0.001 ? "mute" : "vol");
      muteBtn.title = eff <= 0.001 ? "取消静音 (M)" : "静音 (M)";
    }

    function syncQualityUI() {
      if (state.levels.length <= 1) {
        qBtn.style.display = "none";
        if (state.panel === "quality") closePanels();
        return;
      }
      qBtn.style.display = "";
      if (state.level === -1) {
        var cur = state.autoLevel >= 0 ? state.levels[state.autoLevel] : null;
        qLabelEl.innerHTML = '<span class="gz-q-pre">自动·</span>' + (cur ? esc(levelLabel(cur)) : "");
      } else {
        qLabelEl.textContent = levelLabel(state.levels[state.level]);
      }
    }

    function syncProgress() {
      var d = video.duration;
      if (!isFinite(d) || d <= 0) d = state.duration || 0;
      var cur = state.dragging ? state.dragPct * d : (video.currentTime || 0);
      var pct = d > 0 ? clamp(cur / d, 0, 1) : 0;
      playedEl.style.width = (pct * 100) + "%";
      curEl.textContent = fmt(cur);
      durEl.textContent = fmt(d);
      var bufEnd = 0;
      try {
        for (var i = 0; i < video.buffered.length; i++) {
          if (video.buffered.start(i) <= cur + 1) {
            bufEnd = Math.max(bufEnd, video.buffered.end(i));
          }
        }
      } catch (e) {}
      bufEl.style.width = d > 0 ? clamp(bufEnd / d, 0, 1) * 100 + "%" : "0%";
      progressEl.setAttribute("aria-valuemin", "0");
      progressEl.setAttribute("aria-valuemax", String(Math.round(d)));
      progressEl.setAttribute("aria-valuenow", String(Math.round(cur)));
    }

    /* ---------- 面板 ---------- */
    function buildRatePanel() {
      var list = RATES.slice();
      if (list.indexOf(state.rate) < 0) list.push(state.rate);
      list.sort(function (a, b) { return a - b; });
      ratePanel.innerHTML = '<div class="gz-panel-title">播放倍速</div>' + list.map(function (r) {
        var on = Math.abs(r - state.rate) < 0.001;
        return '<button type="button" class="gz-opt' + (on ? " on" : "") + '" data-rate="' + r + '">' +
          rateLabel(r) + '<span class="gz-check">✓</span></button>';
      }).join("");
    }

    function buildQualityPanel() {
      if (state.levels.length <= 1) return;
      var html = '<div class="gz-panel-title">清晰度</div>';
      var autoOn = state.level === -1;
      var curL = autoOn && state.autoLevel >= 0 ? state.levels[state.autoLevel] : null;
      html += '<button type="button" class="gz-opt' + (autoOn ? " on" : "") + '" data-level="-1">自动' +
        (curL ? '<span class="gz-opt-sub">当前 ' + esc(levelLabel(curL)) + '</span>' : '') +
        '<span class="gz-check">✓</span></button>';
      state.levels.forEach(function (l, i) {
        html += '<button type="button" class="gz-opt' + (state.level === i ? " on" : "") + '" data-level="' + i + '">' +
          esc(levelLabel(l)) + '<span class="gz-check">✓</span></button>';
      });
      qualityPanel.innerHTML = html;
    }

    function buildEpisodesPanel() {
      if (!episodes.length) { epPanel.innerHTML = ""; return; }
      epPanel.innerHTML = '<div class="gz-panel-head"><span>播放列表</span><span class="gz-panel-sub">共 ' + episodes.length + ' 集</span></div>' +
        '<div class="gz-ep-list">' + episodes.map(function (e, i) {
          var name = (e && e.name != null ? String(e.name) : "") || ("第 " + (i + 1) + " 集");
          var on = i === curIdx;
          var showNo = !(/^\d+$/.test(name) && Number(name) === i + 1);
          return '<button type="button" class="gz-ep' + (on ? " on" : "") + '" data-ep="' + i + '" title="' + esc(name) + '">' +
            (on ? '<span class="gz-ep-cur">' + svg("play") + '</span>' :
              (showNo ? '<span class="gz-ep-num">' + (i + 1) + '</span>' : '')) +
            '<span class="gz-ep-name">' + esc(name) + '</span></button>';
        }).join("") + '</div>';
    }

    function closePanels() {
      if (!state.panel) return;
      state.panel = null;
      ratePanel.classList.remove("gz-open");
      qualityPanel.classList.remove("gz-open");
      epPanel.classList.remove("gz-open");
    }

    function closePanel() {
      closePanels();
      showControls();
    }

    function togglePanel(name) {
      if (state.panel === name) { closePanel(); return; }
      state.panel = name;
      ratePanel.classList.toggle("gz-open", name === "rate");
      qualityPanel.classList.toggle("gz-open", name === "quality");
      epPanel.classList.toggle("gz-open", name === "episodes");
      if (name === "rate") buildRatePanel();
      else if (name === "quality") buildQualityPanel();
      else if (name === "episodes") {
        var on = epPanel.querySelector(".gz-ep.on");
        if (on) {
          requestAnimationFrame(function () {
            var list = epPanel.querySelector(".gz-ep-list");
            if (list) list.scrollTop = Math.max(0, on.offsetTop - list.clientHeight / 2 + on.offsetHeight / 2);
          });
        }
      }
      showControls();
    }

    function toggleHelp(force) {
      state.helpOpen = force == null ? !state.helpOpen : !!force;
      helpEl.classList.toggle("gz-open", state.helpOpen);
      showControls();
    }

    /* ---------- 播放控制 ---------- */
    function togglePlay() {
      if (state.errorShown) { retry(); return; }
      if (video.paused || video.ended) {
        if (video.ended) {
          try { video.currentTime = 0; } catch (e) {}
          state.ended = false;
        }
        tryPlay();
      } else {
        video.pause();
      }
      showControls();
    }

    function tryPlay() {
      var p;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          // 自动播放被浏览器策略拦截：停在暂停态，显示大播放按钮
          state.canPlay = true;
          syncPlayState();
          showControls();
        });
      }
    }

    function seekBy(sec) {
      var d = video.duration;
      if (!isFinite(d) || d <= 0) return;
      var t = clamp((video.currentTime || 0) + sec, 0, Math.max(0, d - 0.1));
      try { video.currentTime = t; } catch (e) { return; }
      if (state.ended) { state.ended = false; root.classList.remove("gz-ended"); syncPlayState(); }
      syncProgress();
      showToast((sec > 0 ? "快进 " : "快退 ") + Math.abs(sec) + " 秒 · " + fmt(t));
      showControls();
    }

    function seekToPct(p) {
      var d = video.duration;
      if (!isFinite(d) || d <= 0) return;
      var t = clamp(p * d, 0, Math.max(0, d - 0.1));
      try { video.currentTime = t; } catch (e) { return; }
      if (state.ended) { state.ended = false; root.classList.remove("gz-ended"); syncPlayState(); }
      syncProgress();
      showToast("跳转到 " + fmt(t));
      showControls();
    }

    function setRate(r) {
      r = clamp(Number(r) || 1, 0.25, 4);
      state.rate = r;
      try { video.playbackRate = r; } catch (e) {}
      lsSet(LS_RATE, String(r));
      syncRateUI();
      showToast("倍速 " + rateLabel(r));
    }

    function stepRate(dir) {
      var next = state.rate;
      var i;
      if (dir > 0) {
        for (i = 0; i < RATES.length; i++) if (RATES[i] > state.rate + 0.001) { next = RATES[i]; break; }
      } else {
        for (i = RATES.length - 1; i >= 0; i--) if (RATES[i] < state.rate - 0.001) { next = RATES[i]; break; }
      }
      if (next !== state.rate) setRate(next);
    }

    function applyVolume(v, persist) {
      v = clamp(Math.round(v * 100) / 100, 0, 1);
      video.volume = v;
      video.muted = v <= 0.001;
      if (v > 0) lastVol = v;
      if (persist) {
        lsSet(LS_VOL, String(v));
        lsSet(LS_MUTE, video.muted ? "1" : "0");
      }
      syncVolumeUI();
    }

    function setVolume(v) {
      applyVolume(v, true);
      showToast(video.muted ? "已静音" : "音量 " + Math.round(video.volume * 100) + "%");
    }

    function applyBrightness() {
      var b = clamp(state.brightness, BRI_MIN, BRI_MAX);
      state.brightness = b;
      video.style.filter = Math.abs(b - 1) < 0.005 ? "" : "brightness(" + b.toFixed(2) + ")";
    }

    function stepVolume(d) {
      var base = video.muted ? 0 : video.volume;
      setVolume(base + d);
    }

    function toggleMute() {
      if (video.muted || video.volume === 0) {
        video.muted = false;
        if (video.volume === 0) video.volume = clamp(lastVol || 0.5, 0, 1);
      } else {
        lastVol = video.volume;
        video.muted = true;
      }
      lsSet(LS_MUTE, video.muted ? "1" : "0");
      syncVolumeUI();
      showToast(video.muted ? "已静音" : "音量 " + Math.round(video.volume * 100) + "%");
      showControls();
    }

    function setQuality(idx) {
      if (!state.hls || state.levels.length <= 1) { closePanel(); return; }
      if (idx < -1 || idx >= state.levels.length) return;
      state.level = idx;
      try { state.hls.currentLevel = idx; } catch (e) {}
      if (idx >= 0) state.autoLevel = idx;
      lsSet(LS_QUALITY, idx === -1 ? "auto" : levelLabel(state.levels[idx]));
      syncQualityUI();
      buildQualityPanel();
      closePanel();
      showToast(idx === -1 ? "清晰度：自动" : "清晰度：" + levelLabel(state.levels[idx]));
    }

    function applySavedQuality() {
      var saved = lsGet(LS_QUALITY, "auto");
      var idx = -1;
      if (saved && saved !== "auto") {
        for (var i = 0; i < state.levels.length; i++) {
          if (levelLabel(state.levels[i]) === saved) { idx = i; break; }
        }
      }
      state.level = idx;
      state.autoLevel = state.hls ? state.hls.currentLevel : -1;
      if (state.hls) { try { state.hls.currentLevel = idx; } catch (e) {} }
    }

    function goEpisode(i) {
      if (!episodes.length) return;
      if (i < 0) { showToast("已是第一集"); return; }
      if (i >= episodes.length) { showToast("已是最后一集"); return; }
      if (i === curIdx) { closePanels(); return; }
      closePanels();
      // 由页面回调完成「就地切集」：回调内调用 switchEpisode(i, info) 更新片源，不跳转页面
      if (typeof opts.onSelectEpisode === "function") opts.onSelectEpisode(i);
    }

    /* 就地切换片源：保留播放器实例 / 全屏状态 / 倍速 / 音量 / 亮度，仅替换 URL 与集信息 */
    function switchEpisode(i, info) {
      if (state.destroyed) return false;
      i = Number(i);
      if (!(i >= 0 && i < episodes.length)) return false;
      abortGesture();
      savePosNow(); // 先保存旧集的播放位置
      curIdx = i;
      info = info || {};
      if (Array.isArray(info.episodes)) episodes = info.episodes;
      if (info.src != null) media.src = String(info.src);
      if (info.poster != null) media.poster = String(info.poster);
      if (info.title != null) media.title = String(info.title);
      if (info.subtitle != null) media.subtitle = String(info.subtitle);
      if (info.resumeKey != null) posKey = String(info.resumeKey);
      state.resumed = false;
      state.ended = false;
      state.errorShown = false;
      closePanels();
      if (state.helpOpen) toggleHelp(false);
      applyMeta();
      updateEpisodeUI();
      try { video.poster = media.poster || ""; } catch (e) {}
      initSource();
      showControls();
      return true;
    }

    /* ---------- 全屏 / 画中画 ---------- */
    function fsElement() {
      return doc.fullscreenElement || doc.webkitFullscreenElement || null;
    }
    function fallbackFs() {
      if (video.webkitEnterFullscreen) {
        try { video.webkitEnterFullscreen(); showToast("已进入系统全屏"); } catch (e) {}
      } else {
        showToast("当前浏览器不支持全屏");
      }
    }
    function toggleFs() {
      if (fsElement() === root) {
        if (doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
        return;
      }
      if (fsElement() && fsElement() !== root) {
        if (doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
      }
      if (root.requestFullscreen) {
        root.requestFullscreen().catch(function () { fallbackFs(); });
      } else if (root.webkitRequestFullscreen) {
        try { root.webkitRequestFullscreen(); } catch (e) { fallbackFs(); }
      } else {
        fallbackFs();
      }
      showControls();
    }
    function onFsChange() {
      var fs = fsElement() === root;
      root.classList.toggle("gz-fs", fs);
      fsBtn.innerHTML = svg(fs ? "fsExit" : "fs");
      fsBtn.title = fs ? "退出全屏 (F)" : "全屏 (F)";
      showControls();
    }
    function togglePip() {
      if (!doc.pictureInPictureEnabled || typeof video.requestPictureInPicture !== "function") {
        showToast("当前浏览器不支持画中画");
        return;
      }
      if (doc.pictureInPictureElement === video) {
        doc.exitPictureInPicture().catch(function () {});
      } else {
        video.requestPictureInPicture().catch(function () {
          showToast("无法进入画中画，请先播放视频");
        });
      }
      showControls();
    }
    function syncPipUI() {
      pipBtn.classList.toggle("gz-on", doc.pictureInPictureElement === video);
    }

    /* ---------- 进度条拖动 ---------- */
    function pctFromEvent(e) {
      var r = trackEl.getBoundingClientRect();
      if (!r.width) return 0;
      return clamp((e.clientX - r.left) / r.width, 0, 1);
    }
    function updateTip(e) {
      var d = video.duration;
      if (!isFinite(d) || d <= 0) return;
      var pct = pctFromEvent(e);
      tipEl.textContent = fmt(pct * d);
      tipEl.style.left = clamp(pct * 100, 3, 97) + "%";
      tipEl.classList.add("gz-show");
    }
    function endDrag(e) {
      if (!state.dragging) return;
      state.dragging = false;
      progressEl.classList.remove("gz-dragging");
      var d = video.duration;
      if (isFinite(d) && d > 0) {
        var t = clamp(state.dragPct * d, 0, Math.max(0, d - 0.1));
        try { video.currentTime = t; } catch (err) {}
        if (state.ended) { state.ended = false; root.classList.remove("gz-ended"); syncPlayState(); }
        showToast("已跳转到 " + fmt(t));
      }
      if (e && e.pointerId != null) {
        try { progressEl.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      syncProgress();
      showControls();
    }

    progressEl.addEventListener("pointerdown", function (e) {
      if (e.button != null && e.button !== 0) return;
      var d = video.duration;
      if (!isFinite(d) || d <= 0) return;
      e.preventDefault();
      state.dragging = true;
      state.dragPct = pctFromEvent(e);
      progressEl.classList.add("gz-dragging");
      try { progressEl.setPointerCapture(e.pointerId); } catch (err) {}
      updateTip(e);
      syncProgress();
      clearTimeout(timers.idle);
      root.classList.remove("gz-idle");
    });
    progressEl.addEventListener("pointermove", function (e) {
      if (!state.dragging) {
        var d = video.duration;
        if (isFinite(d) && d > 0) updateTip(e);
        return;
      }
      state.dragPct = pctFromEvent(e);
      updateTip(e);
      syncProgress();
    });
    progressEl.addEventListener("pointerup", endDrag);
    progressEl.addEventListener("pointercancel", endDrag);
    progressEl.addEventListener("pointerleave", function () {
      if (!state.dragging) tipEl.classList.remove("gz-show");
    });

    /* ---------- 音量滑块 ---------- */
    volRange.addEventListener("input", function () { setVolume(parseFloat(volRange.value) || 0); });
    volRange.addEventListener("change", function () { showControls(); });

    /* ---------- 画面手势 ----------
     * 左侧上下滑：亮度（CSS filter）
     * 右侧上下滑：音量
     * 横向滑动：快退 / 快进（松手时提交跳转）
     * 单击 / 双击：播放 / 暂停（双击只切换一次）
     * 长按：手指按住期间持续 3× 加速播放（左上角角标「正在3s加速」），
     *       松手立即恢复原倍速，不写入倍速偏好；加速中大幅滑动则取消并恢复
     */
    var G = null; // 当前手势

    function clearBoostTimers() {
      clearTimeout(timers.boost); timers.boost = 0;
      clearInterval(timers.boostTick); timers.boostTick = 0;
    }

    function updateBoostUI() {
      if (!state.lp) return;
      // 进度条随按住时长填充（3 秒填满后保持满格，表示仍在加速中）
      var held = Math.max(0, (Date.now() - state.boostT0) / 1000);
      if (boostFill) boostFill.style.width = (clamp(held / BOOST_FILL, 0, 1) * 100).toFixed(1) + "%";
    }

    function startBoost() {
      if (state.destroyed || state.lp) return;
      if (video.paused || video.ended || state.errorShown || state.panel || state.helpOpen) return;
      state.lp = true;
      state.gesture = true;
      state.boostStart = video.currentTime || 0;
      state.boostT0 = Date.now();
      try { video.playbackRate = LP_RATE; } catch (e) {}
      root.classList.add("gz-boosting");
      if (boostEl) boostEl.classList.add("gz-show");
      clearInterval(timers.boostTick);
      updateBoostUI();
      timers.boostTick = setInterval(updateBoostUI, 80);
    }

    /* 结束加速并恢复原倍速：松手 / 指针取消 / 大幅滑动 / 暂停切集等都会走到这里 */
    function endBoost(cancelled) {
      if (!state.lp) return;
      clearBoostTimers();
      state.lp = false;
      var advanced = Math.max(0, (video.currentTime || 0) - state.boostStart);
      var heldMs = Math.max(0, Date.now() - state.boostT0);
      try { video.playbackRate = state.rate; } catch (e) {}
      root.classList.remove("gz-boosting");
      if (boostEl) boostEl.classList.remove("gz-show");
      if (boostFill) boostFill.style.width = "0%";
      if (G && G.mode === "lp") G.mode = "done"; // 取消路径下，后续移动/松手不再触发其他动作
      state.gesture = false;
      if (!cancelled) {
        showToast("加速结束（" + (heldMs / 1000).toFixed(1) + "s）· 已前进 " + fmt(advanced));
        showControls();
      }
      return advanced;
    }

    function startLongPress() {
      if (!G || G.mode !== "pending") return;
      if (video.paused || video.ended || state.errorShown || state.panel || state.helpOpen) {
        G.mode = "hold"; // 暂停/异常/面板状态下长按不触发加速，也不当作点击
        return;
      }
      G.mode = "lp";
      startBoost();
    }

    function startVertical(zone) {
      G.mode = "v";
      G.zone = zone;
      G.curVol = G.startVol;
      state.gesture = true;
      clearTimeout(timers.idle);
      root.classList.remove("gz-idle");
    }

    function applyVertical() {
      if (!G || G.mode !== "v") return;
      var frac = -(G.y - G.y0) / Math.max(60, G.h * 0.65); // 上滑为正
      if (G.zone === "bright") {
        state.brightness = clamp(G.startBri + frac * (BRI_MAX - BRI_MIN), BRI_MIN, BRI_MAX);
        applyBrightness();
        var bp = (state.brightness - BRI_MIN) / (BRI_MAX - BRI_MIN);
        showHud(HUD_ICO.sun, "亮度 " + Math.round(state.brightness * 100) + "%", bp);
      } else {
        var v = clamp(G.startVol + frac, 0, 1);
        G.curVol = v;
        applyVolume(v, false);
        showHud(v <= 0.001 ? HUD_ICO.mute : HUD_ICO.vol, "音量 " + Math.round(v * 100) + "%", v);
      }
    }

    function startSeek() {
      G.mode = "seek";
      G.span = Math.min(Math.max(45, G.dur * 0.35), 150); // 横向滑满整宽对应的秒数
      G.delta = 0;
      G.seekTarget = G.baseT;
      state.gesture = true;
      state.dragging = true; // 复用进度条的预览状态
      state.dragPct = G.dur > 0 ? clamp(G.baseT / G.dur, 0, 1) : 0;
      clearTimeout(timers.idle);
      root.classList.remove("gz-idle");
    }

    function applySeek() {
      if (!G || G.mode !== "seek") return;
      var dx = G.x - G.x0;
      var maxEnd = Math.max(0, G.dur - 0.1);
      var delta = clamp((dx / Math.max(120, G.w)) * G.span, -G.baseT, maxEnd - G.baseT);
      G.delta = delta;
      G.seekTarget = clamp(G.baseT + delta, 0, maxEnd);
      state.dragPct = G.dur > 0 ? G.seekTarget / G.dur : 0;
      syncProgress();
      var secs = Math.round(delta);
      var label = secs === 0 ? "进度 " + fmt(G.seekTarget) :
        (secs > 0 ? "快进 +" + secs + " 秒 · " : "快退 " + Math.abs(secs) + " 秒 · ") + fmt(G.seekTarget);
      showHud(secs >= 0 ? HUD_ICO.fwd : HUD_ICO.rew, label, null);
    }

    function finishSeek(commit) {
      if (!G || G.mode !== "seek") return;
      state.dragging = false;
      state.gesture = false;
      var target = G.seekTarget;
      var delta = G.delta || 0;
      G.mode = "done";
      if (commit && Math.abs(delta) >= 1 && G.dur > 0) {
        try { video.currentTime = target; } catch (e) {}
        if (state.ended) { state.ended = false; root.classList.remove("gz-ended"); syncPlayState(); }
      }
      syncProgress();
      hideHudSoon(900); // 松手后 HUD 保留片刻显示最终目标时间，不再弹 Toast 避免重复
      showControls();
    }

    function doTapAction() {
      if (state.errorShown) { togglePlay(); return; } // 错误态：触发重试
      if (state.panel) { closePanel(); return; }
      if (state.helpOpen) { toggleHelp(false); return; }
      togglePlay();
      var playing = !video.paused && !video.ended;
      showHud(playing ? HUD_ICO.play : HUD_ICO.pause, playing ? "播放" : "暂停", null);
      hideHudSoon(520);
    }

    function handleTap() {
      // 单击：等待 240ms 确认不是双击后再切换；双击：立即切换一次（不会相互抵消）
      if (timers.tap) {
        clearTimeout(timers.tap);
        timers.tap = 0;
        doTapAction();
        return;
      }
      timers.tap = setTimeout(function () {
        timers.tap = 0;
        doTapAction();
      }, TAP_WAIT);
    }

    function onVideoPointerDown(e) {
      if (state.destroyed) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (G || state.lp) return; // 只跟踪单指；加速进行中不接受新手势
      var rect = video.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      G = {
        id: e.pointerId,
        x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
        w: rect.width, h: rect.height,
        mode: "pending",
        baseT: video.currentTime || 0,
        dur: isFinite(video.duration) && video.duration > 0 ? video.duration : 0,
        startVol: video.muted ? 0 : (video.volume || 0),
        startBri: state.brightness,
        curVol: 0, span: 0, delta: 0, seekTarget: 0,
        lpStart: 0, lpT0: 0, zone: ""
      };
      try { video.setPointerCapture(e.pointerId); } catch (err) {}
      clearTimeout(timers.lp);
      timers.lp = setTimeout(startLongPress, LP_DELAY);
    }

    function onVideoPointerMove(e) {
      if (!G || e.pointerId !== G.id) return;
      G.x = e.clientX; G.y = e.clientY;
      var dx = G.x - G.x0, dy = G.y - G.y0;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (G.mode === "pending") {
        if (dist < 10) return;
        clearTimeout(timers.lp); timers.lp = 0;
        if (Math.abs(dx) >= Math.abs(dy)) {
          startSeek();
        } else {
          var zone = G.x0 < G.w * 0.35 ? "bright" : (G.x0 > G.w * 0.65 ? "vol" : "");
          if (!zone) { G.mode = "vnone"; state.gesture = true; return; }
          startVertical(zone);
        }
      }
      if (G.mode === "lp") {
        if (dist > 28) { endBoost(true); G = null; } // 加速中大幅滑动即取消并恢复原倍速
        return;
      }
      if (G.mode === "seek") applySeek();
      else if (G.mode === "v") applyVertical();
    }

    function onVideoPointerUp(e) {
      if (!G || e.pointerId !== G.id) return;
      clearTimeout(timers.lp); timers.lp = 0;
      var g = G;
      try { video.releasePointerCapture(e.pointerId); } catch (err) {}
      if (g.mode === "pending") {
        G = null;
        handleTap();
        return;
      }
      if (g.mode === "lp") {
        G = null;
        state.gesture = false;
        endBoost(false); // 手指松开：立即恢复原倍速并汇总本次加速前进量
        return;
      }
      if (g.mode === "seek") {
        finishSeek(true);
        G = null;
        return;
      }
      if (g.mode === "v") {
        G = null;
        state.gesture = false;
        if (g.zone === "vol") applyVolume(g.curVol, true); // 松手时落盘音量偏好
        hideHudSoon(850); // HUD 已显示最终数值，不重复弹 Toast
        showControls();
        return;
      }
      G = null;
      state.gesture = false;
      hideHudNow();
    }

    function onVideoPointerCancel(e) {
      if (!G || e.pointerId !== G.id) return;
      clearTimeout(timers.lp); timers.lp = 0;
      if (G.mode === "seek") finishSeek(false);
      endBoost(true); // 指针被系统取消（来电/切后台等）同样恢复原倍速
      G = null;
      state.gesture = false;
      hideHudNow();
    }

    function abortGesture() {
      clearTimeout(timers.lp); timers.lp = 0;
      endBoost(true);
      if (!G) return;
      if (G.mode === "seek") {
        state.dragging = false;
        syncProgress();
      }
      G = null;
      state.gesture = false;
      hideHudNow();
    }

    video.addEventListener("pointerdown", onVideoPointerDown);
    video.addEventListener("pointermove", onVideoPointerMove);
    video.addEventListener("pointerup", onVideoPointerUp);
    video.addEventListener("pointercancel", onVideoPointerCancel);
    // 捕获意外丢失（系统打断 / 元素被移除）：清理未完成手势，避免卡住后续手势
    video.addEventListener("lostpointercapture", function (e) {
      if (!G || e.pointerId !== G.id) return;
      clearTimeout(timers.lp); timers.lp = 0;
      if (G.mode === "seek") finishSeek(false);
      endBoost(true); // 捕获丢失（系统打断/元素移除）兜底恢复原倍速
      G = null;
      state.gesture = false;
    });
    // 阻止鼠标右键菜单干扰长按 / 拖动
    video.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    bigPlay.addEventListener("click", function (e) {
      e.stopPropagation();
      togglePlay();
    });

    /* ---------- 按钮事件委托 ---------- */
    root.addEventListener("click", function (e) {
      var t = e.target;
      var btn = t && t.closest ? t.closest("[data-act],[data-rate],[data-level],[data-ep]") : null;
      if (!btn || !root.contains(btn)) return;
      if (btn.hasAttribute("data-rate")) {
        setRate(Number(btn.getAttribute("data-rate")));
        closePanel();
      } else if (btn.hasAttribute("data-level")) {
        setQuality(Number(btn.getAttribute("data-level")));
      } else if (btn.hasAttribute("data-ep")) {
        var i = Number(btn.getAttribute("data-ep"));
        if (i === curIdx) closePanel();
        else goEpisode(i);
      } else {
        var act = btn.getAttribute("data-act");
        if (act === "play") togglePlay();
        else if (act === "prev") goEpisode(curIdx - 1);
        else if (act === "next") goEpisode(curIdx + 1);
        else if (act === "episodes") togglePanel("episodes");
        else if (act === "quality") togglePanel("quality");
        else if (act === "rate") togglePanel("rate");
        else if (act === "mute") toggleMute();
        else if (act === "pip") togglePip();
        else if (act === "fs") toggleFs();
        else if (act === "help") toggleHelp();
        else if (act === "err-retry") retry();
        else if (act === "err-next") goEpisode(curIdx + 1);
      }
      if (btn.tagName === "BUTTON") { try { btn.blur(); } catch (err) {} }
      showControls();
    });

    helpEl.addEventListener("click", function (e) {
      if (e.target === helpEl) toggleHelp(false);
    });

    /* ---------- 指针活动 -> 显示控制栏 ---------- */
    root.addEventListener("pointermove", showControls);
    root.addEventListener("pointerdown", showControls);
    root.addEventListener("pointerleave", function () {
      if (!video.paused && !video.ended && !state.panel && !state.helpOpen && !state.dragging) {
        root.classList.add("gz-idle");
      }
    });
    root.addEventListener("contextmenu", function (e) {
      // 控制栏上右键不弹出浏览器菜单；视频区域保留
      if (e.target && e.target.closest && e.target.closest(".gz-controls,.gz-panel,.gz-help")) e.preventDefault();
    });

    /* ---------- 快捷键 ---------- */
    function onKey(e) {
      if (state.destroyed || e.isComposing) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (video.webkitDisplayingFullscreen) return; // iOS 系统全屏时不接管
      var k = e.key;
      if (k === " " || k === "Spacebar" || k === "k" || k === "K") { e.preventDefault(); togglePlay(); }
      else if (k === "ArrowLeft") { e.preventDefault(); seekBy(-5); }
      else if (k === "ArrowRight") { e.preventDefault(); seekBy(5); }
      else if (k === "j" || k === "J") { e.preventDefault(); seekBy(-10); }
      else if (k === "l" || k === "L") { e.preventDefault(); seekBy(10); }
      else if (k === "ArrowUp") { e.preventDefault(); stepVolume(0.05); }
      else if (k === "ArrowDown") { e.preventDefault(); stepVolume(-0.05); }
      else if (k === "m" || k === "M") { e.preventDefault(); toggleMute(); }
      else if (k === "f" || k === "F") { e.preventDefault(); toggleFs(); }
      else if (k === "p" || k === "P") { e.preventDefault(); togglePip(); }
      else if (k === "n" || k === "N") { e.preventDefault(); goEpisode(curIdx + 1); }
      else if (k === "b" || k === "B") { e.preventDefault(); goEpisode(curIdx - 1); }
      else if (k === "e" || k === "E") { e.preventDefault(); togglePanel("episodes"); }
      else if (k === "?" || (k === "/" && e.shiftKey)) { e.preventDefault(); toggleHelp(); }
      else if (k === "<" || (k === "," && e.shiftKey)) { e.preventDefault(); stepRate(-1); }
      else if (k === ">" || (k === "." && e.shiftKey)) { e.preventDefault(); stepRate(1); }
      else if (k === "Escape") {
        if (state.helpOpen) toggleHelp(false);
        else if (state.panel) closePanel();
      } else if (k.length === 1 && k >= "0" && k <= "9") {
        e.preventDefault();
        seekToPct(Number(k) / 10);
      }
    }

    /* ---------- 断点续播 ---------- */
    function tryResume() {
      if (!posKey || state.resumed) return;
      state.resumed = true;
      var p = getPos(posKey);
      var d = video.duration;
      if (!p || !isFinite(d) || d <= 0) return;
      if (p.t <= 5 || p.t >= d - 10) return;
      if (Math.abs(d - (p.d || 0)) > Math.max(180, d * 0.05)) return; // 时长差异过大：视为不同片源
      try { video.currentTime = p.t; } catch (e) { return; }
      showToast("已从上次观看 " + fmt(p.t) + " 继续播放");
    }

    function savePosNow() {
      if (state.destroyed || !posKey || !state.resumed) return;
      var d = video.duration;
      if (!isFinite(d) || d <= 0) return;
      var t = video.currentTime || 0;
      if (state.ended || d - t <= 10) { clearPos(posKey); return; }
      if (t < 2) return;
      setPos(posKey, t, d);
    }

    /* ---------- HLS / 源加载 ---------- */
    function destroyHls() {
      if (state.hls) {
        try { state.hls.destroy(); } catch (e) {}
        state.hls = null;
      }
    }

    function showError(msg) {
      clearTimeout(timers.net);
      state.errorShown = true;
      errMsgEl.textContent = msg || "视频加载失败";
      root.classList.remove("gz-loading", "gz-buffering");
      root.classList.add("gz-error");
      syncPlayState();
      showControls();
    }

    function onHlsError(h, data) {
      if (!data || !data.fatal) return;
      var HlsCtor = global.Hls;
      var ET = (HlsCtor && HlsCtor.ErrorTypes) || {};
      if (data.type === ET.NETWORK_ERROR && state.netRetry < 1) {
        state.netRetry++;
        root.classList.add("gz-buffering");
        clearTimeout(timers.net);
        timers.net = setTimeout(function () {
          if (!state.destroyed && !state.errorShown && root.classList.contains("gz-buffering")) {
            showError("视频加载超时，请检查网络后重试");
          }
        }, 15000);
        try { h.startLoad(); } catch (e) { showError("视频加载失败：网络错误"); }
        return;
      }
      if (data.type === ET.MEDIA_ERROR && state.mediaRetry < 1) {
        state.mediaRetry++;
        try { h.recoverMediaError(); } catch (e) { showError("视频解码出错，请重试"); }
        return;
      }
      showError("视频加载失败" + (data.details ? "（" + data.details + "）" : "，请重试或换一集"));
    }

    function initSource() {
      clearTimeout(timers.net);
      endBoost(true);
      state.lp = false;
      state.errorShown = false;
      state.canPlay = false;
      state.loaded = false;
      state.ended = false;
      state.levels = [];
      state.level = -1;
      state.autoLevel = -1;
      state.netRetry = 0;
      state.mediaRetry = 0;
      root.classList.remove("gz-error", "gz-paused", "gz-ended", "gz-playing", "gz-buffering");
      root.classList.add("gz-loading");
      syncQualityUI();
      syncPlayState();
      destroyHls();
      if (state.native) {
        state.native = false;
        try { video.removeAttribute("src"); video.load(); } catch (e) {}
      }
      if (!media.src) { showError("暂无播放地址，请换一集重试"); return; }

      var HlsCtor = global.Hls;
      if (HlsCtor && HlsCtor.isSupported && HlsCtor.isSupported()) {
        var h;
        try {
          h = new HlsCtor({ maxBufferLength: 30, backBufferLength: 60 });
        } catch (e) {
          showError("播放器初始化失败：" + (e && e.message || e));
          return;
        }
        state.hls = h;
        h.on(HlsCtor.Events.MEDIA_ATTACHED, function () {
          if (state.destroyed || state.hls !== h) return;
          h.loadSource(media.src);
        });
        h.on(HlsCtor.Events.MANIFEST_PARSED, function () {
          if (state.destroyed || state.hls !== h) return;
          state.loaded = true;
          state.canPlay = true;
          state.netRetry = 0;
          state.levels = (h.levels || []).slice();
          applySavedQuality();
          syncQualityUI();
          root.classList.remove("gz-loading", "gz-buffering");
          try { video.playbackRate = state.rate; } catch (e) {}
          syncPlayState();
          tryPlay();
          showControls();
        });
        h.on(HlsCtor.Events.LEVEL_SWITCHED, function (_, data) {
          if (state.hls !== h) return;
          state.autoLevel = data && data.level >= 0 ? data.level : -1;
          if (state.level === -1) syncQualityUI();
          if (state.panel === "quality") buildQualityPanel();
        });
        h.on(HlsCtor.Events.ERROR, function (_, data) {
          if (state.hls === h) onHlsError(h, data);
        });
        h.attachMedia(video);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Safari 原生 HLS：清晰度由系统接管
        state.native = true;
        video.src = media.src;
        timers.net = setTimeout(function () {
          if (state.native && !state.canPlay && !state.errorShown && !state.destroyed) {
            showError("视频加载超时，请检查网络后重试");
          }
        }, 20000);
      } else {
        showError("当前浏览器不支持 HLS 播放，请更换 Chrome / Edge / Firefox / Safari");
      }
    }

    function retry() {
      if (state.destroyed) return;
      initSource();
      showControls();
    }

    /* ---------- video 事件 ---------- */
    video.addEventListener("loadedmetadata", function () {
      state.duration = isFinite(video.duration) ? video.duration : 0;
      state.canPlay = true;
      state.loaded = true;
      clearTimeout(timers.net);
      root.classList.remove("gz-loading", "gz-buffering");
      try { video.playbackRate = state.rate; } catch (e) {}
      syncProgress();
      syncPlayState();
      tryResume();
      if (state.native) { tryPlay(); }
    });
    video.addEventListener("durationchange", function () {
      state.duration = isFinite(video.duration) ? video.duration : 0;
      syncProgress();
    });
    video.addEventListener("timeupdate", function () {
      if (!state.dragging) syncProgress();
    });
    video.addEventListener("progress", function () { if (!state.dragging) syncProgress(); });
    video.addEventListener("play", function () {
      state.ended = false;
      root.classList.remove("gz-ended");
      syncPlayState();
      showControls();
    });
    video.addEventListener("playing", function () {
      state.canPlay = true;
      state.ended = false;
      state.errorShown = false;
      root.classList.remove("gz-loading", "gz-buffering", "gz-error");
      syncPlayState();
      showControls();
    });
    video.addEventListener("pause", function () {
      endBoost(true); // 加速中被动暂停（系统/快捷键）：恢复原倍速，避免恢复播放时仍为 3×
      savePosNow();
      root.classList.remove("gz-buffering");
      syncPlayState();
      showControls();
    });
    video.addEventListener("waiting", function () {
      if (!state.errorShown) root.classList.add("gz-buffering");
    });
    video.addEventListener("stalled", function () {
      if (!state.errorShown) root.classList.add("gz-buffering");
    });
    video.addEventListener("canplay", function () {
      root.classList.remove("gz-loading", "gz-buffering");
    });
    video.addEventListener("seeking", function () {
      if (!state.errorShown) root.classList.add("gz-buffering");
    });
    video.addEventListener("seeked", function () {
      root.classList.remove("gz-buffering");
      syncProgress();
    });
    video.addEventListener("ratechange", function () {
      if (state.lp) return; // 按住加速期间的临时 3× 不写回偏好
      var r = clamp(video.playbackRate || 1, 0.25, 4);
      if (Math.abs(r - state.rate) > 0.001) {
        state.rate = r;
        lsSet(LS_RATE, String(r));
        syncRateUI();
      }
    });
    video.addEventListener("volumechange", syncVolumeUI);
    video.addEventListener("enterpictureinpicture", syncPipUI);
    video.addEventListener("leavepictureinpicture", syncPipUI);
    video.addEventListener("error", function () {
      if (state.destroyed || !state.native) return;
      var err = video.error;
      showError("视频加载失败" + (err && err.message ? "：" + err.message : "，请重试或换一集"));
    });
    video.addEventListener("ended", function () {
      endBoost(true); // 加速中播到结尾即结束并恢复原倍速
      state.ended = true;
      state.canPlay = true;
      root.classList.remove("gz-buffering", "gz-loading");
      if (posKey) clearPos(posKey);
      closePanels();
      if (state.helpOpen) toggleHelp(false);
      syncPlayState();
      showControls();
      if (hasNext()) {
        showToast("即将播放下一集…");
        clearTimeout(timers.next);
        timers.next = setTimeout(function () {
          if (!state.destroyed) goEpisode(curIdx + 1);
        }, 700);
      } else {
        showToast(episodes.length ? "已是最后一集" : "播放结束");
      }
    });

    doc.addEventListener("keydown", onKey);
    doc.addEventListener("fullscreenchange", onFsChange);
    doc.addEventListener("webkitfullscreenchange", onFsChange);
    global.addEventListener("beforeunload", savePosNow);
    global.addEventListener("pagehide", savePosNow);
    timers.save = setInterval(function () {
      if (!video.paused && !video.ended) savePosNow();
    }, 5000);

    /* ---------- 初始化偏好 ---------- */
    video.playsInline = true;
    video.preload = "metadata";
    if (media.poster) video.poster = media.poster;

    state.rate = clamp(parseFloat(lsGet(LS_RATE, "1")) || 1, 0.25, 4);
    try { video.playbackRate = state.rate; } catch (e) {}
    syncRateUI();

    var sv = parseFloat(lsGet(LS_VOL, "1"));
    if (!isFinite(sv)) sv = 1;
    sv = clamp(sv, 0, 1);
    video.volume = sv;
    video.muted = lsGet(LS_MUTE, "0") === "1" || sv <= 0.001;
    if (sv > 0) lastVol = sv;
    syncVolumeUI();

    syncQualityUI();
    syncProgress();
    syncPlayState();

    /* ---------- 启动 ---------- */
    initSource();
    showControls();

    /* ---------- 销毁 ---------- */
    function destroy() {
      if (state.destroyed) return;
      savePosNow();
      abortGesture();
      state.destroyed = true;
      doc.removeEventListener("keydown", onKey);
      doc.removeEventListener("fullscreenchange", onFsChange);
      doc.removeEventListener("webkitfullscreenchange", onFsChange);
      global.removeEventListener("beforeunload", savePosNow);
      global.removeEventListener("pagehide", savePosNow);
      clearTimeout(timers.idle);
      clearTimeout(timers.toast);
      clearTimeout(timers.net);
      clearTimeout(timers.click);
      clearTimeout(timers.next);
      clearTimeout(timers.lp);
      clearTimeout(timers.tap);
      clearTimeout(timers.hud);
      clearTimeout(timers.boost);
      clearInterval(timers.boostTick);
      clearInterval(timers.save);
      try {
        if (fsElement() === root) {
          if (doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
          else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
        }
      } catch (e) {}
      try {
        if (doc.pictureInPictureElement === video) doc.exitPictureInPicture().catch(function () {});
      } catch (e) {}
      destroyHls();
      try { video.pause(); } catch (e) {}
      try { video.removeAttribute("src"); video.load(); } catch (e) {}
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    return {
      destroy: destroy,
      switchEpisode: switchEpisode,
      get element() { return root; },
      get video() { return video; }
    };
  }

  global.GzPlayer = {
    mount: mount,
    fmt: fmt,
    version: "gzp-1.3.0"
  };
})(typeof window !== "undefined" ? window : this);
