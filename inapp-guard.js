/* 微信 / QQ 内置浏览器访问提示：引导用户在系统浏览器中打开 */
/* BUILD: gz-20261220-b12 */
(function () {
  "use strict";

  var ua = navigator.userAgent || "";

  // 微信（含企业微信，UA 均带 MicroMessenger）
  var isWeChat = /MicroMessenger/i.test(ua);
  // QQ 内置 WebView：UA 带 " QQ/8.x.x" 或 V1_AND_SQ_ / QQTheme；TIM 同源
  // 注意：独立 QQ 浏览器 UA 为 MQQBrowser/... 且无 QQ/ 版本段，不会被命中
  var isQQ = !isWeChat && (
    /(?:^|[\s;])QQ\/[\d.]+/i.test(ua) ||
    /V1_AND_SQ_/i.test(ua) ||
    /QQTheme/i.test(ua) ||
    /(?:^|[\s;])TIM\/[\d.]+/i.test(ua)
  );
  var app = isWeChat ? "wechat" : (isQQ ? "qq" : "");

  // 暴露给外部（便于调试/自动化判断）
  window.GzInAppGuard = { app: app || null, isWeChat: isWeChat, isQQ: isQQ };

  if (!app) return;

  var appName = isWeChat ? "微信" : "QQ";

  var STYLE_ID = "gzGuardStyle";
  var CSS = [
    "html.gz-guard-lock, html.gz-guard-lock body { overflow: hidden !important; overscroll-behavior: none; }",
    ".gz-guard { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 99999; overflow-y: auto; -webkit-overflow-scrolling: touch; color: #e6e9f0; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; text-align: left; background: radial-gradient(560px 360px at 88% -6%, rgba(108,140,255,.28), rgba(108,140,255,0) 62%), radial-gradient(520px 320px at 6% 108%, rgba(56,225,194,.16), rgba(56,225,194,0) 60%), #0d1117; animation: gz-guard-fade .2s ease-out both; }",
    ".gz-guard *, .gz-guard *::before, .gz-guard *::after { box-sizing: border-box; }",
    ".gz-guard-inner { min-height: 100%; display: flex; align-items: center; justify-content: center; padding: calc(62px + env(safe-area-inset-top, 0px)) 18px calc(26px + env(safe-area-inset-bottom, 0px)); }",
    ".gz-guard-arrow { position: fixed; top: calc(12px + env(safe-area-inset-top, 0px)); right: 14px; z-index: 2; display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; border-radius: 999px; background: rgba(108,140,255,.16); border: 1px solid rgba(108,140,255,.55); color: #b9c6ff; font-size: 13px; font-weight: 600; line-height: 1.2; white-space: nowrap; animation: gz-guard-bob 1.4s ease-in-out infinite; pointer-events: none; }",
    ".gz-guard-arrow svg { display: block; }",
    ".gz-guard-card { width: 100%; max-width: 420px; padding: 28px 24px 26px; border-radius: 18px; text-align: center; background: linear-gradient(180deg, #1b2233, #141a28); border: 1px solid #2a3348; box-shadow: 0 24px 60px rgba(0,0,0,.55); animation: gz-guard-rise .26s ease-out both; }",
    ".gz-guard-ico { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: #fff; background: linear-gradient(135deg, #6c8cff, #8a6cff); box-shadow: 0 10px 26px rgba(108,140,255,.4); }",
    ".gz-guard-badge { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 12px; padding: 4px 11px; border-radius: 999px; font-size: 12px; line-height: 1.4; color: #9aa6c2; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08); }",
    ".gz-guard-badge i { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #38e1c2; }",
    ".gz-guard-card h2 { margin: 0 0 12px; font-size: 22px; font-weight: 800; letter-spacing: .5px; color: #fff; }",
    ".gz-guard-lead { margin: 0 0 10px; font-size: 15px; line-height: 1.75; color: #dfe5f3; }",
    ".gz-guard-lead b { color: #38e1c2; font-weight: 700; }",
    ".gz-guard-dots { display: inline-block; margin: 0 2px; padding: 0 9px; border-radius: 8px; background: rgba(108,140,255,.18); border: 1px solid rgba(108,140,255,.55); color: #c9d4ff; font-weight: 800; letter-spacing: 2px; line-height: 1.5; vertical-align: 1px; }",
    ".gz-guard-sub { margin: 0; font-size: 13px; line-height: 1.7; color: #8b93a7; }",
    "@keyframes gz-guard-fade { from { opacity: 0; } to { opacity: 1; } }",
    "@keyframes gz-guard-rise { from { opacity: 0; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }",
    "@keyframes gz-guard-bob { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(4px, -4px); } }",
    "@media (max-height: 480px) { .gz-guard-inner { align-items: flex-start; padding-top: calc(50px + env(safe-area-inset-top, 0px)); } .gz-guard-card { padding: 18px 16px 16px; } .gz-guard-ico { width: 44px; height: 44px; margin-bottom: 8px; border-radius: 12px; } .gz-guard-ico svg { width: 22px; height: 22px; } .gz-guard-badge { margin-bottom: 8px; } .gz-guard-card h2 { font-size: 20px; margin-bottom: 8px; } .gz-guard-lead { margin-bottom: 6px; line-height: 1.6; } .gz-guard-sub { line-height: 1.55; } }",
    "@media (max-width: 340px) { .gz-guard-card { padding: 22px 16px 20px; } .gz-guard-card h2 { font-size: 20px; } .gz-guard-lead { font-size: 14px; } }",
    "@media (prefers-reduced-motion: reduce) { .gz-guard, .gz-guard-card, .gz-guard-arrow { animation: none !important; } }"
  ].join("\n");

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  var ICONS = {
    globe: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg>'
  };

  function build() {
    injectStyle();
    var el = document.createElement("div");
    el.id = "gzGuard";
    el.className = "gz-guard";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "gzGuardTitle");
    el.innerHTML =
      '<div class="gz-guard-arrow" aria-hidden="true"><span>点这里</span>' + ICONS.arrow + '</div>' +
      '<div class="gz-guard-inner">' +
        '<div class="gz-guard-card">' +
          '<div class="gz-guard-ico">' + ICONS.globe + '</div>' +
          '<div class="gz-guard-badge"><i></i>检测到你在「' + appName + '」内访问</div>' +
          '<h2 id="gzGuardTitle">请使用浏览器打开</h2>' +
          '<p class="gz-guard-lead">点击右上角 <span class="gz-guard-dots">···</span> 选择 <b>「在浏览器打开」</b></p>' +
          '<p class="gz-guard-sub">' + appName + '内置浏览器会限制视频播放、全屏与画中画，改用系统浏览器可获得完整观看体验。</p>' +
        '</div>' +
      '</div>';

    var mount = function () { document.body.appendChild(el); };
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount);

    document.documentElement.classList.add("gz-guard-lock");
  }

  build();
})();
