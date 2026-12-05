// 관리자 화면 공통 도우미 (DOM 생성, 날짜·금액 표시, 알림)
(function () {
  var DOW = ["일", "월", "화", "수", "목", "금", "토"];
  var WD = "월화수목금";   // 정기 배달 요일 번호(1~5)

  function el(tag, props, text) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) { e[k] = props[k]; });
    if (text != null) e.textContent = text;
    return e;
  }
  function iso(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
  function md(s) { var d = new Date(s + "T00:00:00"); return (d.getMonth() + 1) + "/" + d.getDate() + "(" + DOW[d.getDay()] + ")"; }
  function won(n) { return Number(n).toLocaleString("ko-KR") + "원"; }
  function ago(ts) {
    var m = Math.round((Date.now() - new Date(ts).getTime()) / 6e4);
    if (m < 1) return "방금 전";
    if (m < 60) return m + "분 전";
    if (m < 1440) return Math.round(m / 60) + "시간 전";
    return Math.round(m / 1440) + "일 전";
  }
  // 주문의 배달 방식 문구
  function schedule(o) {
    if (o.mode === "once") return md(o.delivery_date) + " 1회";
    return o.repeat_cycle + " " + WD[o.repeat_dow - 1] + "요일 · " + md(o.repeat_start) + "부터";
  }
  var timer;
  function toast(t, bad) {
    var e = document.getElementById("uiToast");
    if (!e) {
      e = el("div", { id: "uiToast" });
      e.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);color:#fff;padding:12px 20px;border-radius:26px;font:700 15px system-ui,sans-serif;box-shadow:0 4px 14px #0004;opacity:0;pointer-events:none;transition:opacity .25s;max-width:90%;text-align:center;z-index:99";
      document.body.appendChild(e);
    }
    e.style.background = bad ? "#b3261e" : "#2e7d4f";
    e.textContent = t; e.style.opacity = 1;
    clearTimeout(timer); timer = setTimeout(function () { e.style.opacity = 0; }, bad ? 4200 : 2400);
  }
  // 서버 오류 문구를 사용자가 읽을 수 있게 정리
  function errText(e) { return (e && e.message) ? e.message : "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."; }

  // 메뉴의 '주문 확정' 옆에 접수대기 건수 표시
  function navBadge(sb) {
    var a = document.querySelector('nav.mainnav a[href="admin-orders.html"]');
    if (!a) return;
    sb.from("orders").select("id", { count: "exact", head: true }).eq("status", "접수대기").then(function (r) {
      var old = a.querySelector(".badge"); if (old) old.remove();
      if (r && r.count > 0) a.appendChild(el("span", { className: "badge", title: "확정 대기 주문" }, String(r.count > 99 ? "99+" : r.count)));
    });
  }

  window.UI = { navBadge: navBadge, $: function (id) { return document.getElementById(id); }, el: el, iso: iso, md: md, won: won, ago: ago, schedule: schedule, toast: toast, errText: errText, DOW: DOW, WD: WD };
})();
