// 공통 인증 모듈: Supabase 클라이언트 생성, 관리자 화면 보호, 로그아웃
(function () {
  // 관리자 화면은 확인이 끝나기 전까지 숨김 (login.html 은 data-public 로 예외)
  var isPublic = document.currentScript && document.currentScript.hasAttribute("data-public");
  if (!isPublic) {
    var st = document.createElement("style");
    st.textContent = "html.auth-pending body{display:none!important}";
    document.head.appendChild(st);
    document.documentElement.classList.add("auth-pending");
  }

  var cfg = window.APP_CONFIG;
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true, autoRefreshToken: true }
  });

  var forever = function () { return new Promise(function () {}); };

  // 다음 이동 주소는 같은 폴더의 .html 파일만 허용 (외부 주소로 보내는 것을 방지)
  function safeNext(n) {
    return /^[A-Za-z0-9_-]+\.html(\?[^#]*)?$/.test(n || "") ? n : "admin-delivery.html";
  }

  function showMessage(title, body, withLogout) {
    document.documentElement.classList.remove("auth-pending");
    document.body.innerHTML =
      '<div style="max-width:420px;margin:12vh auto;padding:24px;font-family:system-ui,sans-serif;text-align:center;line-height:1.6">' +
      '<div style="font-size:42px">🔒</div><h2 style="margin:8px 0"></h2><p style="color:#6b675d"></p>' +
      (withLogout ? '<button id="authOut" style="padding:12px 20px;font-size:1rem;border:0;border-radius:10px;background:#8a4a12;color:#fff;cursor:pointer">다른 계정으로 로그인</button>' : "") +
      "</div>";
    document.querySelector("h2").textContent = title;
    document.querySelector("p").textContent = body;
    var b = document.getElementById("authOut");
    if (b) b.onclick = function () { Auth.logout(); };
  }

  function addUserBar(email) {
    var bar = document.createElement("div");
    bar.style.cssText = "display:flex;justify-content:flex-end;gap:10px;align-items:center;padding:6px 14px;background:#e8efe3;font:13px system-ui,sans-serif;color:#5f6b5c;flex-wrap:wrap";
    var who = document.createElement("span");
    who.textContent = email;
    var out = document.createElement("button");
    out.textContent = "로그아웃";
    out.style.cssText = "border:1px solid #b9c9b0;background:#fff;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:13px";
    out.onclick = function () { Auth.logout(); };
    bar.appendChild(who); bar.appendChild(out);
    document.body.insertBefore(bar, document.body.firstChild);
  }

  // 메뉴 맨 아래에 '사용 설명서' 큰 버튼 추가 (모든 관리자 화면 공통)
  function addGuideButton() {
    var nav = document.querySelector("nav.mainnav");
    if (!nav || nav.querySelector("a.guide")) return;
    var a = document.createElement("a");
    var here = /admin-guide\.html$/.test(location.pathname);
    a.className = "guide" + (here ? " on" : "");
    a.href = "admin-guide.html";
    if (here) a.setAttribute("aria-current", "page");
    var ic = document.createElement("span"); ic.className = "ic"; ic.textContent = "📖";
    var t = document.createElement("span"); t.textContent = "사용 설명서";
    var s = document.createElement("small"); s.textContent = "처음이라면 여기부터 · 되돌리는 방법 · 점검표";
    a.appendChild(ic); a.appendChild(t); a.appendChild(s);
    nav.appendChild(a);
  }

  var Auth = {
    client: sb,
    safeNext: safeNext,

    // 관리자 화면 첫머리에서 호출: 로그인/관리자 여부 확인 후에만 화면을 보여줌
    guard: async function () {
      var r = await sb.auth.getSession();
      var session = r.data && r.data.session;
      if (!session) {
        var here = location.pathname.split("/").pop() + location.search;
        location.replace("login.html?next=" + encodeURIComponent(here));
        return forever();
      }
      var res = await sb.rpc("is_admin");
      if (res.error) {
        showMessage("확인할 수 없습니다", "서버와 연결하지 못했습니다. 잠시 후 새로고침해 주세요.", false);
        return forever();
      }
      if (res.data !== true) {
        showMessage("관리자 권한이 없습니다", session.user.email + " 계정은 관리자로 등록되어 있지 않습니다.", true);
        return forever();
      }
      addUserBar(session.user.email);
      addGuideButton();
      if (window.UI && UI.navBadge) { try { UI.navBadge(sb); } catch (e) {} }
      if (window.UI && UI.autoExtend) { try { UI.autoExtend(sb); } catch (e) {} }
      document.documentElement.classList.remove("auth-pending");
      return session;
    },

    login: function (next) {
      var base = location.origin + location.pathname.replace(/[^/]*$/, "");
      return sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: base + safeNext(next), queryParams: { prompt: "select_account" } }
      });
    },

    logout: async function () {
      await sb.auth.signOut();
      location.replace("login.html");
    }
  };
  window.Auth = Auth;
})();
