(function () {
  "use strict";

  var API_BASE = (function () {
    var h = location.hostname;
    if (h.indexOf("github.io") !== -1) return "https://raqi.hammadmoaz3.workers.dev";
    return "";
  })();

  var PITCH_NAME = { kora: "ملعب كورة", badal: "ملعب بادل" };
  var DAYS = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
  var MONTHS = ["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"];

  var state = {
    pitch: "kora",
    date: todayCairo(),
    busy: {},          // hour -> true
    selected: [],      // sorted hours
    days: 14,
    lastFetch: 0,
    submitting: false
  };

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- time helpers (القاهرة) ---------- */
  function cairoParts(d) {
    var f = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    });
    var o = {};
    f.formatToParts(d || new Date()).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function todayCairo() {
    var p = cairoParts();
    return p.year + "-" + p.month + "-" + p.day;
  }
  function addDays(iso, n) {
    var d = new Date(iso + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dateLabel(iso) {
    var d = new Date(iso + "T12:00:00Z");
    var wd = DAYS[d.getUTCDay()];
    return { day: wd, num: d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] };
  }
  function hourLabel(h) {
    var ampm = h < 12 ? "ص" : "م";
    var x = h % 12; if (x === 0) x = 12;
    return x + ":00 " + ampm;
  }
  function nowHour() {
    var p = cairoParts();
    return { h: parseInt(p.hour, 10), m: parseInt(p.minute, 10) };
  }

  /* ---------- rendering ---------- */
  function renderDates() {
    var box = $("dates");
    box.innerHTML = "";
    for (var i = 0; i < state.days; i++) {
      var iso = addDays(todayCairo(), i);
      var lab = dateLabel(iso);
      var b = document.createElement("button");
      b.type = "button";
      b.className = "date" + (iso === state.date ? " on" : "");
      b.dataset.date = iso;
      b.innerHTML = "<b>" + (i === 0 ? "النهارده" : lab.day) + "</b><i>" + lab.num + "</i>";
      b.addEventListener("click", function () {
        state.date = this.dataset.date;
        state.selected = [];
        renderDates(); renderSlots(); updateSheet();
        fetchSlots();
      });
      box.appendChild(b);
    }
  }

  function renderSlots() {
    var box = $("slots");
    box.innerHTML = "";
    var isToday = state.date === todayCairo();
    var n = nowHour();
    for (var h = 0; h < 24; h++) {
      var busy = !!state.busy[h];
      var past = isToday && (h < n.h || (h === n.h && n.m > 20));
      var sel = state.selected.indexOf(h) !== -1;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "slot" + (busy ? " busy" : "") + (past && !busy ? " past" : "") + (sel ? " sel" : "");
      b.dataset.hour = h;
      b.innerHTML = '<span class="h">' + hourLabel(h) + "</span><span class=\"s\">" +
        (busy ? "مشغول" : past ? "عدّى" : sel ? "مختار" : "فاضي") + "</span>";
      if (!busy && !past) {
        b.addEventListener("click", function () { pick(parseInt(this.dataset.hour, 10)); });
      }
      box.appendChild(b);
    }
  }

  /* ---------- selection: 1..4 ساعات ورا بعض ---------- */
  function pick(h) {
    var s = state.selected.slice().sort(function (a, b) { return a - b; });
    var i = s.indexOf(h);
    if (i !== -1) {
      if (i === 0 || i === s.length - 1) { s.splice(i, 1); }
      else { s = [h]; }
    } else if (s.length === 0) {
      s = [h];
    } else {
      var lo = s[0], hi = s[s.length - 1];
      if (h === hi + 1 || h === lo - 1) {
        if (s.length >= 4) { note("أقصى حجز 4 ساعات ورا بعض"); return; }
        s.push(h); s.sort(function (a, b) { return a - b; });
      } else {
        s = [h];
      }
    }
    // لازم كل الساعات بين الأقل و الأكبر تكون فاضية
    for (var x = s[0]; x <= s[s.length - 1]; x++) {
      if (state.busy[x]) { s = [h]; break; }
    }
    state.selected = s;
    note("");
    renderSlots();
    updateSheet();
  }

  function updateSheet() {
    var sheet = $("sheet");
    if (!state.selected.length) { sheet.hidden = true; return; }
    sheet.hidden = false;
    var s = state.selected.slice().sort(function (a, b) { return a - b; });
    var from = hourLabel(s[0]);
    var to = hourLabel(s[s.length - 1] + 1);
    var lab = dateLabel(state.date);
    $("pickedTxt").innerHTML = PITCH_NAME[state.pitch] + " · " + lab.day + " " + lab.num +
      "<small>" + from + " — " + to + " (" + s.length + (s.length === 1 ? " ساعة" : " ساعات") + ")</small>";
    try {
      if (!localStorage.getItem("rq_name")) return;
      $("name").value = localStorage.getItem("rq_name") || "";
      $("phone").value = localStorage.getItem("rq_phone") || "";
    } catch (e) {}
  }

  function note(msg, ok) {
    var el = $("formNote");
    el.textContent = msg || "";
    el.style.color = ok ? "var(--green)" : "var(--red)";
  }

  /* ---------- api ---------- */
  function api(path, opts) {
    opts = opts || {};
    if (!opts.cache) opts.cache = "no-store";
    return fetch(API_BASE + path, opts).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; })
        .catch(function () { return { ok: false, status: r.status, body: {} }; });
    });
  }

  function fetchSlots() {
    var url = "/api/slots?pitch=" + encodeURIComponent(state.pitch) + "&date=" + encodeURIComponent(state.date) + "&_=" + Date.now();
    return api(url).then(function (r) {
      if (!r.ok || !r.body || !r.body.ok) { $("liveDot").classList.add("off"); return; }
      $("liveDot").classList.remove("off");
      var busy = {};
      (r.body.busy || []).forEach(function (h) { busy[h] = true; });
      state.busy = busy;
      state.lastFetch = Date.now();
      // لو اختياره اتحجز من حد تاني
      var clash = state.selected.some(function (h) { return busy[h]; });
      if (clash) { state.selected = []; note("المعاد اللي اخترته اتحجز من حد تاني، اختار تاني"); }
      renderSlots(); updateSheet();
      $("footNote").textContent = "آخر تحديث " + new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    });
  }

  function submit(e) {
    e.preventDefault();
    if (state.submitting) return;
    var name = ($("name").value || "").trim();
    var phone = ($("phone").value || "").replace(/\D/g, "");
    if (name.length < 2) { note("اكتب اسمك صح"); return; }
    if (!/^01[0125][0-9]{8}$/.test(phone)) { note("رقم الموبايل مش مظبوط (مثال: 01012345678)"); return; }
    if (!state.selected.length) { note("اختار المعاد الأول"); return; }

    state.submitting = true;
    $("submitBtn").disabled = true;
    note("بيتحفظ الحجز...", true);

    api("/api/book", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pitch: state.pitch, date: state.date,
        hours: state.selected.slice().sort(function (a, b) { return a - b; }),
        name: name, phone: phone
      })
    }).then(function (r) {
      state.submitting = false;
      $("submitBtn").disabled = false;
      if (r.ok && r.body && r.body.ok) {
        try { localStorage.setItem("rq_name", name); localStorage.setItem("rq_phone", phone); } catch (e2) {}
        showTicket(r.body.booking);
        state.selected = [];
        $("sheet").hidden = true;
        fetchSlots();
      } else if (r.body && r.body.error === "conflict") {
        note("المعاد ده اتحجز قبلك، اختار معاد تاني");
        state.selected = [];
        $("sheet").hidden = true;
        fetchSlots();
      } else if (r.body && r.body.error === "phone") {
        note("رقم الموبايل مش مظبوط");
      } else if (r.body && r.body.error === "rate") {
        note("حجزت كتير في يوم واحد، كلم الإدارة");
      } else {
        note("مش عارف أحفظ الحجز دلوقتي، جرب تاني");
      }
    }).catch(function () {
      state.submitting = false;
      $("submitBtn").disabled = false;
      note("النت فصل، جرب تاني");
    });
  }

  function showTicket(b) {
    var lab = dateLabel(b.date);
    var s = b.hours.slice().sort(function (a, c) { return a - c; });
    $("ticket").innerHTML =
      row("آي دي الحاجز", '<b class="id">' + b.playerId + "</b>") +
      row("الاسم", "<b>" + esc(b.name) + "</b>") +
      row("الموبايل", '<b dir="ltr">' + esc(b.phone) + "</b>") +
      row("الملعب", "<b>" + PITCH_NAME[b.pitch] + "</b>") +
      row("اليوم", "<b>" + lab.day + " " + lab.num + "</b>") +
      row("المعاد", "<b>" + hourLabel(s[0]) + " — " + hourLabel(s[s.length - 1] + 1) + "</b>") +
      row("عدد الساعات", "<b>" + s.length + "</b>");
    $("done").hidden = false;
  }
  function row(k, v) { return '<div class="row"><span>' + k + "</span>" + v + "</div>"; }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- wiring ---------- */
  document.querySelectorAll(".pitch").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".pitch").forEach(function (x) { x.classList.remove("on"); });
      this.classList.add("on");
      state.pitch = this.dataset.pitch;
      state.selected = [];
      $("sheet").hidden = true;
      fetchSlots();
    });
  });
  $("clearPick").addEventListener("click", function () {
    state.selected = []; $("sheet").hidden = true; renderSlots(); note("");
  });
  $("bookForm").addEventListener("submit", submit);
  $("againBtn").addEventListener("click", function () {
    $("done").hidden = true; state.selected = []; renderSlots();
  });

  renderDates();
  renderSlots();
  fetchSlots();
  setInterval(function () { if (!document.hidden) fetchSlots(); }, 25000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) fetchSlots(); });
  window.addEventListener("pageshow", function () { fetchSlots(); });
})();
