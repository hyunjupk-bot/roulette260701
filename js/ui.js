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
  function errText(e) {
    var m = e && e.message;
    if (!m) return "오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";
    // DB 가 아직 최신이 아닐 때 나오는 영어 오류는 해야 할 일을 안내
    if (/does not exist|schema cache|Could not find/i.test(m)) return "DB 업데이트가 필요합니다. Supabase SQL Editor에서 schema.sql 전체를 다시 실행해 주세요.";
    return m;
  }

  // 메뉴의 '주문 확정' 옆에 접수대기 건수 표시
  function navBadge(sb) {
    var a = document.querySelector('nav.mainnav a[href="admin-orders.html"]');
    if (!a) return;
    sb.from("orders").select("id", { count: "exact", head: true }).eq("status", "접수대기").then(function (r) {
      var old = a.querySelector(".badge"); if (old) old.remove();
      if (r && r.count > 0) a.appendChild(el("span", { className: "badge", title: "확정 대기 주문" }, String(r.count > 99 ? "99+" : r.count)));
    });
  }

  // 관리자가 접속하면 정기 배달 일정을 앞으로 90일까지 자동으로 채움 (세션당 하루 1번, 이미 있는 일정은 건드리지 않음)
  function autoExtend(sb) {
    var key = "ext_" + iso(new Date());
    try { if (sessionStorage.getItem(key)) return; } catch (e) {}
    return sb.rpc("extend_repeat_orders").then(function (r) {
      if (r.error) return;   // 아직 DB 가 갱신되지 않았거나 일시 오류: 조용히 넘어가고 다음 접속 때 다시 시도
      try { sessionStorage.setItem(key, "1"); } catch (e) {}
      if (r.data > 0) toast("정기 배달 일정 " + r.data + "건을 자동으로 추가했습니다");
    });
  }

  // 전화번호: 숫자만 비교하고, 형식이 맞으면 하이픈 형태로 정리 (앞자리 0이 빠진 휴대폰 번호도 복구)
  function phoneDigits(t) { return String(t == null ? "" : t).replace(/\D/g, ""); }
  function normPhone(t) { var d = phoneDigits(t); if (d.length === 10 && d.indexOf("10") === 0) d = "0" + d; return d; }
  function phoneOk(t) {
    var d = normPhone(t);
    return d.length === 10 || d.length === 11 || (d.length === 9 && d.indexOf("02") === 0) || (d.length === 12 && d.indexOf("050") === 0);
  }
  function fmtPhone(t) {
    var d = normPhone(t);
    if (d.length === 12) return d.replace(/(\d{4})(\d{4})(\d{4})/, "$1-$2-$3");
    if (d.length === 11) return d.replace(/(\d{3})(\d{4})(\d{4})/, "$1-$2-$3");
    if (d.length === 10) return d.indexOf("02") === 0 ? d.replace(/(\d{2})(\d{4})(\d{4})/, "$1-$2-$3") : d.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3");
    if (d.length === 9 && d.indexOf("02") === 0) return d.replace(/(\d{2})(\d{3})(\d{4})/, "$1-$2-$3");
    return d;
  }

  window.UI = { phoneDigits: phoneDigits, phoneOk: phoneOk, fmtPhone: fmtPhone, navBadge: navBadge, autoExtend: autoExtend, $: function (id) { return document.getElementById(id); }, el: el, iso: iso, md: md, won: won, ago: ago, schedule: schedule, toast: toast, errText: errText, DOW: DOW, WD: WD };
})();
