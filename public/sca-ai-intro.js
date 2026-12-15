/**
 * sca-ai-intro.js
 * ================
 * Shows a one-time onboarding popup when a user clicks an AI link
 * (any link pointing to scarevision.ai) for the first time.
 *
 * Fast path: keep the original localStorage flag for returning visitors.
 * Show only after the member's HasSeenAiIntro check returns false.
 *
 * Load order (in Squarespace header or code block):
 *   <link rel="stylesheet" href="https://scarevision-users-proxy.vercel.app/sca-ai-intro.css">
 *   <script defer src="https://scarevision-users-proxy.vercel.app/sca-ai-intro.js"></script>
 */

(function () {
  "use strict";

  // ── Config ──
  var LS_KEY = "sca_seen_ai_intro";
  var TOKEN_KEY = "sca_session_token";
  var PROXY_BASE = "https://scarevision-users-proxy.vercel.app";
  var AI = "https://www.scarevision.ai";
  var FLAG = PROXY_BASE + "/api/ai-intro-flag";
  var seen = false;
  var eligibility;
  var skipIntro = false;
  var checking = false;
  var dialog;

  function hasSeen() {
    if (seen) return true;
    try { return localStorage.getItem(LS_KEY) === "1"; } catch { return false; }
  }

  function markSeen() {
    seen = true;
    try { localStorage.setItem(LS_KEY, "1"); } catch {}
  }

  // Await the same lookup on a quick click or a new device. If we cannot
  // confirm this is a first visit, let the member go straight to their tool.
  async function newMemberToken() {
    try {
      var token = window.SCAAuth && window.SCAAuth.getToken
        ? await window.SCAAuth.getToken() : localStorage.getItem(TOKEN_KEY);
      if (!token) return null;
      var response = await fetch(FLAG, {
        cache: "no-store",
        headers: { Authorization: "Bearer " + token }
      });
      if (!response.ok) return null;
      var data = await response.json();
      if (data.ok && data.hasSeenAiIntro === true) markSeen();
      return data.ok && data.hasSeenAiIntro === false ? token : null;
    } catch { return null; }
  }

  function checkMember() {
    if (!eligibility) {
      eligibility = newMemberToken().then(function (token) {
        if (!token) skipIntro = true;
        return token;
      });
    }
    return eligibility;
  }

  function remember(token) {
    markSeen();
    fetch(FLAG, {
      method: "POST", keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ hasSeenAiIntro: true })
    }).catch(function () {});
  }

  function destination(el) {
    var href = el.getAttribute("href");
    if (href) {
      try {
        var url = new URL(href, window.location.href);
        if (url.origin === AI || url.origin === "https://scarevision.ai") {
          if (/^\/home\/?$/.test(url.pathname)) return null;
          if (url.pathname === "/" || url.pathname.startsWith("//")) return "/members-portal";
          return url.pathname + url.search + url.hash;
        }
      } catch { return null; }
    }
    if (el.id === "scaAiBtn" || el.classList.contains("js-random-case")) return "/members-portal";
    return null;
  }

  function showIntro(continueToAI) {
    dialog = document.createElement("dialog");
    dialog.className = "sca-ai-card sca-ai-intro";
    dialog.setAttribute("aria-labelledby", "sca-ai-heading");
    dialog.setAttribute("aria-describedby", "sca-ai-description");
    dialog.innerHTML =
      '<button class="sca-ai-close" type="button" aria-label="Close">&times;</button>' +
      '<h2 class="sca-ai-title" id="sca-ai-heading">Welcome to SCA Revision AI</h2>' +
      '<div class="sca-ai-features">' +
        '<div class="sca-ai-feat sca-ai-feat--purple"><span class="sca-ai-feat-icon"><i aria-hidden="true" class="fa-solid fa-phone"></i></span>Audio</div>' +
        '<div class="sca-ai-feat sca-ai-feat--blue"><span class="sca-ai-feat-icon"><i aria-hidden="true" class="fa-solid fa-video"></i></span>Video</div>' +
        '<div class="sca-ai-feat sca-ai-feat--green"><span class="sca-ai-feat-icon"><i aria-hidden="true" class="fa-solid fa-check"></i></span>AI marking</div>' +
      '</div>' +
      '<div id="sca-ai-description">' +
        '<p class="sca-ai-explain">Practise with an AI patient by phone or, on selected cases, by video. Get personalised feedback after your consultation.</p>' +
        '<p class="sca-ai-explain">Set up your free AI login with <strong>Google or any email address</strong>. If you use a different email, you can link your membership with a code sent to your scarevision.co.uk email.</p>' +
      '</div>' +
      '<button class="sca-ai-btn-go" type="button" autofocus>Continue to SCA Revision AI <span aria-hidden="true">&rarr;</span></button>' +
      '<div class="sca-ai-links"><button class="sca-ai-link" type="button">Maybe later</button></div>';
    var current = dialog;
    current.addEventListener("close", function () {
      current.remove();
      dialog = null;
    });
    current.querySelector(".sca-ai-close").onclick =
      current.querySelector(".sca-ai-link").onclick = function () { current.close(); };
    current.addEventListener("click", function (event) {
      if (event.target !== current) return;
      var box = current.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) current.close();
    });
    current.querySelector(".sca-ai-btn-go").onclick = function () {
      current.close();
      continueToAI();
    };
    document.body.appendChild(current);
    current.showModal();
  }

  // Replay site-owned actions so the original randomiser and toolbar keep
  // their own case selection. Never remove an existing onclick handler.
  var replaying = false;
  function replay(el) {
    replaying = true;
    try { el.click(); } finally { replaying = false; }
  }

  document.addEventListener("click", async function (event) {
    if (replaying || skipIntro || hasSeen() || event.defaultPrevented || event.button > 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    var el = event.target.closest("a, #scaAiBtn, .js-random-case");
    if (!el) return;
    var next = destination(el);
    if (!next || typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (checking || dialog) return;
    checking = true;
    var timer;
    var token = await Promise.race([checkMember(), new Promise(function (resolve) {
      timer = setTimeout(function () { resolve(null); }, 1800);
    })]);
    clearTimeout(timer);
    checking = false;
    if (!token || hasSeen()) {
      replay(el);
      return;
    }
    showIntro(function () {
      remember(token);
      if (el.classList.contains("js-random-case") || (el.id === "scaAiBtn" && !el.getAttribute("href") && el.onclick)) {
        replay(el);
      } else {
        window.location.href = AI + "/login?next=" + encodeURIComponent(next);
      }
    });
  }, true);

  function warmUp() {
    if (!hasSeen() && window.SCAAuth && window.SCAAuth.getToken) checkMember();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", warmUp);
  else warmUp();
})();
