/* 자라다 모발일기 - 화면 */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  var M = JaradaCore.MILESTONES, U = JaradaCore.util, ANGLES = JaradaCore.ANGLES;
  var app = document.getElementById('app');
  var state = { sess: undefined, me: null, ap: null, dash: null, consultDraft: { cat: '', imgs: [] }, photoAngle: '전체', cmp: {}, pTab: 'visits', cFilter: 'waiting', medMonth: 0 };
  var imgCache = {};
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });

  /* ---------- 유틸 ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return (n || 0).toLocaleString('ko-KR'); }
  function D(s) { s = String(s); return new Date(s.length <= 10 ? s + 'T00:00:00' : s); }
  function md(s) { var d = D(s); return (d.getMonth() + 1) + '.' + d.getDate(); }
  function ymdDot(s) { var d = D(s); return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); }
  function ago(s) { var m = Math.round((Date.now() - D(s)) / 60000); if (m < 1) return '방금'; if (m < 60) return m + '분 전'; var h = Math.round(m / 60); if (h < 24) return h + '시간 전'; var d = Math.round(h / 24); return d < 30 ? d + '일 전' : ymdDot(s); }
  function apptText(ap) { var d = D(ap.date); return (d.getMonth() + 1) + '/' + d.getDate() + '(' + '일월화수목금토'[d.getDay()] + ')' + (ap.time ? ' ' + ap.time : ''); }
  function apptFor(p, key) { var list = (p.appts || []); return list.filter(function (x) { return x.key === key; })[0] || null; }
  function dday(n) { return n === 0 ? 'D-DAY' : (n > 0 ? 'D-' + n : 'D+' + (-n)); }
  function stageLabel(k) { if (k === 'pre') return '수술 전'; var m = M.filter(function (x) { return x.key === k; })[0]; return m ? m.label : k; }
  function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone; }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:'; }
  function b64ToU8(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '==='.slice((s.length + 3) % 4); var raw = atob(s), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }
  function deviceSub() { if (!pushSupported()) return Promise.resolve(null); return navigator.serviceWorker.getRegistration().then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).catch(function () { return null; }); }
  function enablePush() {
    if (!pushSupported()) return Promise.reject(new Error(isIOS() && !isStandalone() ? '아이폰은 Safari에서 홈 화면에 추가한 앱으로 열어야 알림을 켤 수 있어요' : '이 브라우저는 알림을 지원하지 않아요'));
    if (!CFG.VAPID_PUBLIC || API.mode === 'demo') return Promise.reject(new Error('체험 모드에서는 알림을 켤 수 없어요'));
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('알림이 차단돼 있어요. 브라우저나 휴대폰 설정에서 알림을 허용해 주세요');
      return navigator.serviceWorker.ready;
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(CFG.VAPID_PUBLIC) }); });
    }).then(function (sub) { if (window.JHDAuthCache) window.JHDAuthCache(localStorage.getItem('jhd_token') || ''); return API.savePushSub(sub.toJSON(), { ua: navigator.userAgent }); });
  }
  function disablePush() {
    return deviceSub().then(function (sub) { var ep = sub ? sub.endpoint : ''; return (sub ? sub.unsubscribe() : Promise.resolve()).then(function () { return API.removePushSub(ep); }); });
  }

  var IC = {
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    img: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    gift: '<polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    right: '<polyline points="9 18 15 12 9 6"/>', left: '<polyline points="15 18 9 12 15 6"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    pill: '<path d="M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    award: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    sprout: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    swap: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'
  };
  function ic(n, cls) { return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24">' + (IC[n] || '') + '</svg>'; }
  var BADGE_IC = { v1: 'sprout', v3: 'cal', v5: 'award', s7: 'pill', s30: 'flame', s100: 'star', r1: 'edit' };

  function toast(msg, isErr) {
    var t = document.createElement('div'); t.className = 'toast' + (isErr ? ' err' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, isErr ? 4200 : 2800);
  }
  var busyN = 0;
  function busy(on) {
    busyN += on ? 1 : -1;
    var el = document.querySelector('.loading');
    if (busyN > 0 && !el) { el = document.createElement('div'); el.className = 'loading'; document.body.appendChild(el); }
    if (busyN <= 0 && el) el.remove();
  }
  function run(p) {
    busy(true);
    return Promise.resolve(p).then(function (v) { busy(false); return v; }, function (e) { busy(false); toast(e && e.message ? e.message : '문제가 생겼어요', true); throw e; });
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function openSheet(html) {
    closeSheet();
    var bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
    bg.innerHTML = '<div class="sheet"><div class="grab"></div>' + html + '</div>';
    bg.addEventListener('click', function (e) { if (e.target === bg) closeSheet(); });
    document.body.appendChild(bg); hydrate(bg);
  }
  function closeSheet() { var s = document.getElementById('sheet'); if (s) s.remove(); }

  function imgTag(ref, alt) { return '<img data-ref="' + esc(ref) + '" alt="' + esc(alt || '') + '" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'; }
  function hydrate(root) {
    (root || app).querySelectorAll('img[data-ref]').forEach(function (el) {
      var ref = el.getAttribute('data-ref');
      if (imgCache[ref]) { el.src = imgCache[ref]; return; }
      API.getImage(ref).then(function (src) { imgCache[ref] = src; el.src = src; }).catch(function () {});
    });
  }

  function resizeFile(file) {
    var max = API.mode === 'demo' ? 1000 : 1600, q = API.mode === 'demo' ? 0.72 : 0.85;
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', q));
      };
      im.onerror = function () { rej(new Error('사진을 읽지 못했어요')); }; im.src = url;
    });
  }

  function icsDownload(filename, events) {
    function dt(s) { return s.replace(/-/g, ''); }
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jarada//HairDiary//KO', 'CALSCALE:GREGORIAN'];
    events.forEach(function (e, i) {
      L.push('BEGIN:VEVENT', 'UID:' + Date.now() + '-' + i + '@jarada', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z');
      if (e.time) { L.push('DTSTART:' + dt(e.date) + 'T' + e.time.replace(':', '') + '00', 'DURATION:PT10M'); }
      else { L.push('DTSTART;VALUE=DATE:' + dt(e.date), 'DTEND;VALUE=DATE:' + dt(U.addDays(e.date, 1))); }
      if (e.rrule) L.push('RRULE:' + e.rrule);
      L.push('SUMMARY:' + e.title, 'DESCRIPTION:' + (e.desc || '').replace(/\n/g, '\\n'));
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e.title, 'TRIGGER:' + (e.alarm || '-P1D'), 'END:VALARM', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([L.join('\r\n')], { type: 'text/calendar' })); a.download = filename;
    document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }

  /* ---------- 공통 레이아웃 ---------- */
  function demoBar() { return API.mode === 'demo' ? '<div class="demo-bar"><b>체험 모드</b> · 샘플 데이터로 동작해요. 실제 고객 정보는 저장되지 않아요.</div>' : ''; }
  function shellPatient(active, body, title, back) {
    var me = state.me, unread = me ? me.consults.filter(function (c) { return c.answer && !c.readAt; }).length : 0;
    var tabs = [['home', 'home', '홈'], ['followup', 'cal', '팔로업'], ['photos', 'img', '내 사진'], ['consult', 'chat', '상담'], ['benefits', 'gift', '혜택']];
    return demoBar() + '<header class="top">' +
      (back ? '<button class="icon-btn" data-act="back">' + ic('left') + '</button><div class="title">' + esc(title) + '</div>'
            : '<div class="brand"><img src="icons/icon-192.png" alt="">자라다 모발일기</div>') +
      '<div class="sp"></div><button class="icon-btn" data-act="nav" data-to="#/profile" aria-label="내 정보">' + ic('user') + '</button></header>' +
      '<main class="view">' + body + '</main>' +
      '<nav class="tabbar">' + tabs.map(function (t) {
        return '<button class="' + (active === t[0] ? 'on' : '') + '" data-act="nav" data-to="#/' + t[0] + '">' + ic(t[1]) + t[2] + (t[0] === 'consult' && unread ? '<i class="dot"></i>' : '') + '</button>';
      }).join('') + '</nav>';
  }
  function shellAdmin(active, body, title, back) {
    var d = state.dash, w = d ? d.waitingConsults.length : 0;
    var tabs = [['a', 'grid', '대시보드'], ['a/patients', 'users', '고객'], ['a/consults', 'chat', '상담'], ['a/settings', 'sliders', '설정']];
    return demoBar() + '<header class="top">' +
      (back ? '<button class="icon-btn" data-act="back">' + ic('left') + '</button><div class="title">' + esc(title) + '</div>'
            : '<div class="brand"><img src="icons/icon-192.png" alt="">병원 관리</div>') +
      '<div class="sp"></div><span class="pill gray">' + esc(state.sess.staff || '직원') + '</span></header>' +
      '<main class="view">' + body + '</main>' +
      '<nav class="tabbar">' + tabs.map(function (t) {
        return '<button class="' + (active === t[0] ? 'on' : '') + '" data-act="nav" data-to="#/' + t[0] + '">' + ic(t[1]) + t[2] + (t[0] === 'a/consults' && w ? '<i class="dot"></i>' : '') + '</button>';
      }).join('') + '</nav>';
  }

  /* ---------- 로그인 ---------- */
  function viewLogin(staff) {
    var demo = API.mode === 'demo';
    if (staff) {
      return '<div class="login"><img class="logo" src="icons/icon-192.png" alt=""><h1>병원 직원 로그인</h1><p class="sub">고객 관리, 사진 등록, 상담 답변을 할 수 있어요.</p>' +
        '<form data-form="adminLogin"><label class="f"><span>이름</span><input class="inp" name="staff" placeholder="예: 상담실 오세희" required></label>' +
        '<label class="f"><span>직원 비밀번호</span><input class="inp" name="pin" type="password" inputmode="numeric" required></label>' +
        (demo ? '<p class="xs muted">체험 모드 비밀번호: <b>0000</b></p>' : '') +
        '<button class="btn">로그인</button></form><div class="sp" style="flex:1"></div><button class="link" style="margin-top:24px" data-act="nav" data-to="#/">고객 로그인으로 돌아가기</button></div>';
    }
    return '<div class="login"><img class="logo" src="icons/icon-192.png" alt=""><h1>자라다 모발일기</h1><p class="sub">수술 후 1년, 자라나는 과정을 함께 기록해요.</p>' +
      '<form data-form="login"><label class="f"><span>휴대폰 번호</span><input class="inp" name="phone" type="tel" inputmode="numeric" placeholder="010-0000-0000" required></label>' +
      '<label class="f"><span>접속 코드 (병원에서 받은 6자리)</span><input class="inp" name="code" inputmode="numeric" maxlength="6" placeholder="000000" required></label>' +
      '<button class="btn">시작하기</button></form>' +
      (demo ? '<div class="sec-title">체험용 계정 (눌러서 바로 입장)</div><div class="demo-acc">' +
        '<button data-act="demoLogin" data-p="010-1234-5678" data-c="123456"><b>김민준</b> · 수술 101일차 · 내원 2회, 후기 인증, 상담 답변 완료</button>' +
        '<button data-act="demoLogin" data-p="010-2222-3333" data-c="222333"><b>박지훈</b> · 수술 19일차 · 14일차 내원 시기, 약정 서명 전</button>' +
        '<button data-act="demoLogin" data-p="010-7777-8888" data-c="777888"><b>한지성</b> · 수술 70일차 · 후기 기한 지남</button></div>' : '') +
      '<div style="flex:1"></div><p class="xs muted" style="margin-top:28px">접속 코드를 잊으셨다면 ' + esc(CFG.CLINIC_NAME || '병원') + '에 문의해 주세요.</p>' +
      '<button class="link" data-act="nav" data-to="#/staff">병원 직원이신가요?</button><a class="xs muted" href="privacy.html" target="_blank" style="margin-top:10px;text-align:center">개인정보처리방침</a></div>';
  }

  /* ---------- 고객: 홈 ---------- */
  function nextVisit(me) { for (var i = 0; i < me.plan.length; i++) if (me.plan[i].status !== 'done') return me.plan[i]; return null; }
  function trackHtml(me) {
    var total = 395, pos = Math.max(0, Math.min(1, me.dplus / total));
    var mk = me.plan.map(function (m) {
      var x = Math.min(1, U.diffDays(me.patient.surgeryDate, m.due) / total);
      return '<i class="mk ' + m.status + '" style="left:' + (x * 100).toFixed(1) + '%"><span>' + m.short + '</span></i>';
    }).join('');
    return '<div class="track"><div class="fill" style="width:' + (pos * 100).toFixed(1) + '%"></div>' + mk + '<b class="me" style="left:' + (pos * 100).toFixed(1) + '%">오늘</b></div>';
  }
  function medsCard(me, compact) {
    var t = me.today, log = me.medlogs.filter(function (l) { return l.date === t; })[0], taken = log ? log.taken : {};
    var meds = me.patient.meds || [];
    return '<div class="card"><h3>' + ic('pill') + '오늘의 관리 <span class="more" data-act="nav" data-to="#/meds">기록 보기' + ic('right') + '</span></h3>' +
      (meds.length ? meds.map(function (m) {
        var on = !!taken[m.id];
        return '<button class="med ' + (on ? 'on' : '') + '" data-act="toggleMed" data-date="' + t + '" data-id="' + esc(m.id) + '" data-v="' + (on ? 0 : 1) + '"><span class="ck">' + ic('check') + '</span><span class="tx"><div class="nm">' + esc(m.name) + '</div><div class="dt">' + esc([m.time, m.detail].filter(Boolean).join(' · ')) + '</div></span></button>';
      }).join('') : '<p class="small muted">관리할 약을 추가해 보세요.</p>') +
      '<div class="row" style="margin-top:4px"><span class="streak">' + ic('flame') + (me.medStats.streak ? me.medStats.streak + '일 연속 관리 중' : '오늘부터 연속 기록을 시작해요') + '</span><span class="sp"></span><span class="xs muted">최근 30일 ' + me.medStats.rate30 + '%</span></div></div>';
  }
  function viewHome() {
    var me = state.me, p = me.patient, nv = nextVisit(me);
    var passed = me.plan.filter(function (m) { return m.due <= me.today; }), cur = passed.length ? passed[passed.length - 1] : me.plan[0];
    var doneN = me.plan.filter(function (m) { return m.status === 'done'; }).length;
    var unread = me.consults.filter(function (c) { return c.answer && !c.readAt; });
    var h = '<div class="hello"><div class="hi">' + esc(p.name) + '님, 오늘도 잘 자라고 있어요</div><div class="big">수술 후 <em>' + Math.max(0, me.dplus) + '일</em></div>' +
      '<div class="xs muted">' + ymdDot(p.surgeryDate) + ' 수술 · ' + won(p.grafts) + '모낭 · ' + esc(p.doctor || '') + '</div></div>';
    if (unread.length) h += '<button class="card row" style="width:100%;text-align:left;background:var(--g3)" data-act="nav" data-to="#/consult/' + unread[0].id + '">' + ic('chat') + '<span class="tx" style="flex:1"><b>원장님 답변이 도착했어요</b><div class="xs muted">' + esc(unread[0].text.slice(0, 30)) + '…</div></span>' + ic('right') + '</button>';
    if (!isStandalone()) h += '<div class="install"><img src="icons/icon-192.png" alt=""><div style="flex:1"><b class="small">홈 화면에 앱 추가</b><div class="xs muted">알림 없이도 바로 열 수 있어요</div></div><button class="btn sm sec" data-act="install">추가</button></div>';
    h += '<div class="hero"><div class="lbl">' + (doneN === 5 ? '1년 팔로업 완주' : (passed.length ? '지금은 ' + cur.label + ' 이후의 시기' : '첫 2주, ' + cur.label + '까지')) + '</div>' +
      '<div class="stage">' + (doneN === 5 ? '1년 동안 꾸준히 와주셔서 감사해요.' : esc(cur.stage)) + '</div>' +
      '<div class="desc">경과 속도는 사람마다 달라요. 궁금한 점은 상담으로 물어봐 주세요.</div>' + trackHtml(me) + '</div>';
    if (nv) {
      var cls = nv.status === 'open' ? 'open' : (nv.status === 'missed' ? 'missed' : '');
      var msg = nv.status === 'open' ? '지금이 내원하실 시기예요. 예약해 주세요.' : nv.status === 'missed' ? '권장 기간이 지났어요. 병원에 연락 주시면 일정을 다시 잡아 드려요.' : '권장 기간 ' + md(nv.start) + ' ~ ' + md(nv.end);
      h += '<div class="card"><h3>' + ic('cal') + '다음 팔로업 <span class="more" data-act="nav" data-to="#/followup">전체 일정' + ic('right') + '</span></h3>' +
        '<div class="next ' + cls + '"><div class="dd"><b>' + (nv.status === 'missed' ? '!' : (nv.dday <= 0 ? 'NOW' : nv.dday)) + '</b><small>' + (nv.status === 'missed' ? '연락' : (nv.dday <= 0 ? '' : '일 남음')) + '</small></div>' +
        '<div style="flex:1"><b>' + nv.label + ' · ' + ymdDot(nv.due) + '</b><div class="small muted">' + msg + '</div>' +
        (apptFor(p, nv.key) ? '<div class="small" style="margin-top:4px;color:var(--g);font-weight:700">' + ic('check') + ' 예약됨 ' + apptText(apptFor(p, nv.key)) + '</div>' : '') +
        (nv.points ? '<span class="pill gold" style="margin-top:6px">내원하면 +' + won(nv.points) + 'P</span>' : '') + '</div></div>' +
        (nv.status !== 'upcoming' && !apptFor(p, nv.key) && (CFG.BOOKING_URL || CFG.CLINIC_TEL) ? '<div class="btns" style="margin-top:12px">' + (CFG.BOOKING_URL ? '<a class="btn sm" style="flex:1" href="' + esc(CFG.BOOKING_URL) + '" target="_blank">예약하기</a>' : '') + (CFG.CLINIC_TEL ? '<a class="btn sm sec" style="flex:1" href="tel:' + esc(CFG.CLINIC_TEL) + '">' + ic('phone') + '전화</a>' : '') + '</div>' : '') +
        '</div>';
    }
    h += medsCard(me);
    if (pushSupported() && API.mode !== 'demo') h += notifyCard(me, true);
    var pend = [];
    me.pledges.forEach(function (pg) { if (pg.status === 'cancelled') return; if (!pg.signedAt) pend.push({ sign: true, pg: pg }); pg.items.forEach(function (it) { if (it.status !== 'done') pend.push({ pg: pg, it: it }); }); });
    if (pend.length) {
      var f = pend[0];
      h += '<button class="card mission" style="width:100%;text-align:left" data-act="nav" data-to="#/benefits"><h3>' + ic('edit') + '후기 미션' + '<span class="more">' + ic('right') + '</span></h3>' +
        (f.sign ? '<b>선할인 약정 확인이 필요해요</b><div class="small muted">수술비 ' + won(f.pg.amount) + '원 선할인 조건을 확인하고 서명해 주세요.</div>'
                : '<div class="row"><b style="flex:1">' + esc(f.it.label) + '</b>' + missionPill(f.it) + '</div><div class="small muted">' + (f.it.status === 'notyet' ? ymdDot(f.it.from) + '부터 ' + ymdDot(f.it.due) + '까지 작성하면 돼요.' : '기한 ' + ymdDot(f.it.due) + ' · 대다모에 작성 후 링크로 인증해 주세요.') + '</div>') + '</button>';
    }
    h += '<div class="card row" data-act="nav" data-to="#/benefits" style="cursor:pointer"><div style="flex:1"><div class="xs muted" style="font-weight:700">내 포인트</div><div style="font-size:22px;font-weight:800">' + won(me.points.balance) + '<small style="font-size:14px">P</small></div></div><span class="btn sm sec">후기 인증하고 적립</span></div>';
    h += '<div class="sec-title">' + ic('award') + '나의 배지</div><div class="badges">' + me.badges.map(function (b) {
      return '<div class="badge ' + (b.on ? 'on' : '') + '"><div class="ic">' + ic(BADGE_IC[b.id] || 'star') + '</div>' + esc(b.name) + '</div>';
    }).join('') + '</div>';
    return shellPatient('home', h);
  }
  function missionPill(it) {
    if (it.status === 'done') return '<span class="pill">완료</span>';
    if (it.status === 'overdue') return '<span class="pill red">기한 ' + (-it.dday) + '일 지남</span>';
    if (it.status === 'soon') return '<span class="pill amber">' + dday(it.dday) + '</span>';
    if (it.status === 'notyet') return '<span class="pill gray">' + md(it.from) + '부터</span>';
    return '<span class="pill gray">' + dday(it.dday) + '</span>';
  }

  /* ---------- 고객: 팔로업 ---------- */
  function viewFollowup() {
    var me = state.me, r = me.rules, done = me.plan.filter(function (m) { return m.status === 'done'; }).length;
    var h = '<div class="card"><h3>' + ic('award') + '팔로업 스탬프</h3><div class="stamps">' + me.plan.map(function (m) {
      return '<div class="stamp ' + m.status + '">' + (m.status === 'done' ? ic('check') + m.short + '<br><small>' + md(m.visit.date) + '</small>' : m.short) + '</div>';
    }).join('') + '</div><div class="small" style="margin-top:10px">' + (done === 5 ? '<b>1년 팔로업을 모두 마쳤어요!</b>' : '완주까지 <b>' + (5 - done) + '회</b> 남았어요.' + (r.allVisitBonus ? ' 5회 모두 오시면 <b style="color:var(--gold)">보너스 ' + won(r.allVisitBonus) + 'P</b>' : '')) + '</div></div>';
    h += '<div class="btns" style="margin-bottom:6px"><button class="btn sec" data-act="icsVisits">' + ic('down') + '내 캘린더에 일정 넣기</button></div>';
    h += '<div class="sec-title">1년 경과 일정</div><div class="tl">' + me.plan.map(function (m) {
      var st = m.status === 'done' ? '<span class="pill">내원 완료 ' + md(m.visit.date) + '</span>' : { open: '<span class="pill amber">지금 내원 시기</span>', upcoming: '<span class="pill gray">' + dday(m.dday) + '</span>', missed: '<span class="pill red">기간 지남</span>' }[m.status];
      return '<div class="tl-item ' + m.status + '"><i class="nd">' + (m.status === 'done' ? ic('check') : '') + '</i><div class="card" style="margin:0"><div class="row"><b style="font-size:16px">' + m.label + '</b><span class="sp"></span>' + st + '</div>' +
        '<div class="xs muted" style="margin:2px 0 8px">' + ymdDot(m.due) + ' 전후 · 권장 ' + md(m.start) + '~' + md(m.end) + (m.points ? ' · +' + won(m.points) + 'P' : '') + '</div>' +
        (m.status !== 'done' && apptFor(me.patient, m.key) ? '<div style="margin:-2px 0 8px"><span class="pill blue">예약 ' + apptText(apptFor(me.patient, m.key)) + '</span></div>' : '') +
        '<div class="small">' + esc(m.stage) + '</div><div class="small muted" style="margin-top:4px">' + esc(m.todo) + '</div></div></div>';
    }).join('') + '</div><p class="xs muted">일정은 수술일 기준 권장 시기예요. 실제 예약은 병원과 맞춰 정해요.</p>';
    return shellPatient('followup', h);
  }

  /* ---------- 고객/관리자 공용: 사진 ---------- */
  function photoGroups(photos, angle) {
    var list = photos.filter(function (x) { return angle === '전체' || x.angle === angle; });
    var order = ['pre'].concat(M.map(function (m) { return m.key; })), groups = {};
    list.forEach(function (x) { (groups[x.stage] = groups[x.stage] || []).push(x); });
    return order.filter(function (k) { return groups[k]; }).map(function (k) { return { stage: k, items: groups[k] }; })
      .concat(Object.keys(groups).filter(function (k) { return order.indexOf(k) < 0; }).map(function (k) { return { stage: k, items: groups[k] }; }));
  }
  function photoGrid(photos, admin) {
    var angles = ['전체'].concat(ANGLES.filter(function (a) { return photos.some(function (x) { return x.angle === a; }); }));
    if (angles.indexOf(state.photoAngle) < 0) state.photoAngle = '전체';
    var gs = photoGroups(photos, state.photoAngle);
    return (angles.length > 2 ? '<div class="seg" style="margin-bottom:12px">' + angles.map(function (a) { return '<button class="' + (state.photoAngle === a ? 'on' : '') + '" data-act="angle" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div>' : '') +
      (gs.length ? gs.map(function (g) {
        return '<div class="sec-title">' + stageLabel(g.stage) + ' <span class="xs" style="font-weight:500">' + ymdDot(g.items[0].date) + '</span></div><div class="ph-grid">' + g.items.map(function (x) {
          return '<div class="ph" data-act="viewPhoto" data-ref="' + x.ref + '" data-cap="' + esc(stageLabel(x.stage) + ' · ' + x.angle + ' · ' + ymdDot(x.date)) + '">' + imgTag(x.ref) + '<div class="cap">' + esc(x.angle) + '</div>' +
            (admin ? '<button class="del" data-act="delPhoto" data-id="' + x.id + '">' + ic('x') + '</button>' : '') + '</div>';
        }).join('') + '</div>';
      }).join('') : '<div class="empty">' + (admin ? '등록된 사진이 없어요.' : '병원에서 촬영한 사진이 여기에 올라와요.<br>내원할 때마다 경과 사진이 쌓여요.') + '</div>');
  }
  function viewPhotos() {
    var me = state.me;
    var h = '<div class="hello"><div class="big" style="font-size:22px">내 경과 사진</div><div class="xs muted">병원에서 촬영한 사진을 언제든 볼 수 있어요. 본인만 볼 수 있어요.</div></div>';
    if (me.photos.length >= 2) h += '<button class="btn" style="margin-bottom:6px" data-act="nav" data-to="#/compare">' + ic('swap') + '수술 전과 비교하기</button>';
    h += photoGrid(me.photos, false);
    return shellPatient('photos', h);
  }
  function viewCompare(photos, back) {
    var angles = ANGLES.filter(function (a) { return photos.some(function (x) { return x.angle === a; }); });
    var c = state.cmp; if (!c.angle || angles.indexOf(c.angle) < 0) c.angle = angles[0];
    var list = photos.filter(function (x) { return x.angle === c.angle; });
    var L = list.filter(function (x) { return x.id === c.l; })[0] || list[0], R = list.filter(function (x) { return x.id === c.r; })[0] || list[list.length - 1];
    c.l = L && L.id; c.r = R && R.id;
    var h = '<div class="seg" style="margin-bottom:12px">' + angles.map(function (a) { return '<button class="' + (c.angle === a ? 'on' : '') + '" data-act="cmpAngle" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div>';
    if (!L) return h + '<div class="empty">비교할 사진이 없어요.</div>';
    h += '<div class="cmp" id="cmp">' + imgTag(R.ref) + '<div class="top-img" style="position:absolute;inset:0">' + imgTag(L.ref) + '</div><i class="bar"></i>' +
      '<span class="tag" style="left:10px">' + stageLabel(L.stage) + '</span><span class="tag" style="right:10px">' + stageLabel(R.stage) + '</span></div>' +
      '<p class="xs muted" style="text-align:center">가운데 막대를 좌우로 밀어 비교해 보세요</p>';
    function strip(side, cur) {
      return '<div class="thumbs">' + list.map(function (x) { return '<button class="' + (x.id === cur ? 'on' : '') + '" data-act="cmpPick" data-side="' + side + '" data-id="' + x.id + '">' + imgTag(x.ref) + '<small>' + stageLabel(x.stage) + '</small></button>'; }).join('') + '</div>';
    }
    h += '<div class="sec-title">왼쪽 사진</div>' + strip('l', L.id) + '<div class="sec-title">오른쪽 사진</div>' + strip('r', R.id);
    return h;
  }
  function bindCompare() {
    var box = document.getElementById('cmp'); if (!box) return;
    var top = box.querySelector('.top-img'), bar = box.querySelector('.bar');
    function set(x) { var r = box.getBoundingClientRect(), p = Math.max(0, Math.min(1, (x - r.left) / r.width)); top.style.clipPath = 'inset(0 ' + ((1 - p) * 100) + '% 0 0)'; bar.style.left = (p * 100) + '%'; }
    var down = false;
    box.addEventListener('pointerdown', function (e) { down = true; box.setPointerCapture(e.pointerId); set(e.clientX); });
    box.addEventListener('pointermove', function (e) { if (down) set(e.clientX); });
    box.addEventListener('pointerup', function () { down = false; });
  }

  /* ---------- 고객: 상담 ---------- */
  var EMERGENCY = '<div class="notice">' + ic('alert') + '<div>출혈이 멈추지 않거나, 통증·열·고름이 심하면 앱 답변을 기다리지 말고 바로 병원에 전화하거나 응급실을 이용해 주세요.</div></div>';
  function consultStatus(c) { return c.status === 'answered' ? (c.readAt ? '<span class="pill">답변 완료</span>' : '<span class="pill red">새 답변</span>') : '<span class="pill amber">답변 대기</span>'; }
  function viewConsult() {
    var me = state.me;
    var h = '<div class="hello"><div class="big" style="font-size:22px">원장님 사진 상담</div><div class="xs muted">걱정되는 부위를 찍어 보내주시면 원장님이 확인하고 답변드려요.</div></div>' + EMERGENCY +
      '<button class="btn" data-act="nav" data-to="#/consult/new">' + ic('camera') + '사진 찍어 상담하기</button><div class="sec-title">내 상담</div>';
    h += me.consults.length ? '<div class="card" style="padding:4px 16px">' + me.consults.map(function (c) {
      return '<button class="li" data-act="nav" data-to="#/consult/' + c.id + '"><div class="tx"><div class="t1">' + esc(c.text) + '</div><div class="t2">' + esc(c.category) + ' · ' + ago(c.at) + (c.images.length ? ' · 사진 ' + c.images.length + '장' : '') + '</div></div>' + consultStatus(c) + '</button>';
    }).join('') + '</div>' : '<div class="empty">아직 상담 내역이 없어요.</div>';
    return shellPatient('consult', h);
  }
  function consultThread(c, p) {
    return '<div class="bubble q"><div class="who" style="color:var(--ink2)">' + esc(p ? p.name + '님' : '나') + ' · ' + esc(c.category) + ' · ' + ago(c.at) + '</div><div style="white-space:pre-wrap">' + esc(c.text) + '</div>' +
      (c.images.length ? '<div class="ph-grid" style="margin-top:10px">' + c.images.map(function (r) { return '<div class="ph" data-act="viewPhoto" data-ref="' + r + '" data-cap="상담 사진">' + imgTag(r) + '</div>'; }).join('') + '</div>' : '') + '</div>' +
      (c.answer ? '<div class="bubble"><div class="who">' + ic('shield') + esc(c.answer.doctor || '자라다의원') + ' · ' + ago(c.answer.at) + '</div><div style="white-space:pre-wrap">' + esc(c.answer.text) + '</div></div>'
                : '<div class="bubble" style="background:#F1EFE9"><div class="small muted">원장님이 확인 중이에요. 답변이 오면 홈과 상담 탭에 표시돼요.</div></div>');
  }
  function viewConsultDetail(id) {
    var c = state.me.consults.filter(function (x) { return x.id === id; })[0];
    if (!c) return shellPatient('consult', '<div class="empty">상담을 찾을 수 없어요.</div>', '상담', true);
    if (c.answer && !c.readAt) { API.markConsultRead(id).then(function () { c.readAt = new Date().toISOString(); render(); }); }
    return shellPatient('consult', consultThread(c) + '<p class="xs muted" style="margin-top:14px">앱 답변은 사진을 바탕으로 한 참고 안내예요. 정확한 판단은 내원 진료로 확인해요.</p>', '상담 내용', true);
  }
  function viewConsultNew() {
    var d = state.consultDraft, cats = state.me.rules.consultCategories;
    var h = EMERGENCY + '<form data-form="consult"><div class="sec-title" style="margin-top:4px">어떤 부분이 걱정되세요?</div><div class="chips">' + cats.map(function (c) { return '<button type="button" class="chip ' + (d.cat === c ? 'on' : '') + '" data-act="cat" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="sec-title">사진 (최대 4장)</div><div class="up-grid">' + d.imgs.map(function (src, i) { return '<div class="up"><img src="' + src + '"><button type="button" class="x" data-act="rmImg" data-i="' + i + '">' + ic('x') + '</button></div>'; }).join('') +
      (d.imgs.length < 4 ? '<label class="up">' + ic('camera') + '<input type="file" accept="image/*" multiple hidden data-change="addImgs"></label>' : '') + '</div>' +
      '<p class="xs muted">밝은 곳에서 걱정되는 부위가 잘 보이게 가까이, 한 장은 조금 멀리서 찍어 주세요.</p>' +
      '<label class="f" style="margin-top:12px"><span>궁금한 점</span><textarea class="inp" name="text" placeholder="언제부터, 어떤 증상이 있는지 적어 주세요.">' + esc(d.text || '') + '</textarea></label>' +
      '<button class="btn">상담 보내기</button></form>';
    return shellPatient('consult', h, '사진 상담하기', true);
  }

  /* ---------- 고객: 혜택 (후기/포인트) ---------- */
  function reviewStatus(r) {
    if (r.status === 'verified') return '<span class="pill">' + (r.pledgeItem && !r.points ? '약정 이행' : '인증 완료') + (r.points ? ' +' + won(r.points) + 'P' : '') + '</span>';
    if (r.status === 'pending') return '<span class="pill amber">병원 확인 중</span>';
    if (r.status === 'removed') return '<span class="pill red">글 삭제 확인</span>';
    return '<span class="pill gray">반려</span>';
  }
  function pledgeCard(pg, admin) {
    var st = { active: '<span class="pill amber">진행 중</span>', overdue: '<span class="pill red">기한 지남</span>', fulfilled: '<span class="pill">이행 완료</span>', cancelled: '<span class="pill gray">취소됨</span>' }[pg.status];
    return '<div class="card mission"><div class="row"><b>수술비 ' + won(pg.amount) + '원 선할인</b><span class="sp"></span>' + st + '</div>' +
      '<div class="xs muted" style="margin:2px 0 10px">' + (pg.signedAt ? pg.signedName + ' 서명 · ' + ymdDot(pg.signedAt) : '고객 서명 전') + '</div>' +
      pg.items.map(function (it) { return '<div class="mi ' + (it.status === 'done' ? 'done' : '') + '"><span class="bx">' + ic('check') + '</span><div style="flex:1"><b class="small">' + esc(it.label) + '</b><div class="xs muted">' + (it.from ? '작성 ' + md(it.from) + ' ~ ' : '') + '기한 ' + ymdDot(it.due) + '</div></div>' + missionPill(it) + '</div>'; }).join('') +
      (!admin && !pg.signedAt && pg.status !== 'cancelled' ? '<button class="btn" style="margin-top:12px;background:var(--gold)" data-act="signPledge" data-id="' + pg.id + '">약정 내용 확인하고 서명하기</button>' : '') +
      (admin && pg.status !== 'cancelled' ? '<button class="btn sm ghost" style="margin-top:10px" data-act="cancelPledge" data-id="' + pg.id + '">약정 취소</button>' : '') + '</div>';
  }
  function viewBenefits() {
    var me = state.me, r = me.rules, p = me.patient;
    var h = '<div class="pts"><div class="lbl">' + esc(r.clinicName) + ' 포인트</div><div class="num">' + won(me.points.balance) + '<small>P</small></div><div class="xs" style="opacity:.75;margin-top:4px">내원 때 원내 결제에 사용할 수 있어요. 사용은 데스크에 말씀해 주세요.</div></div>';
    var pl = me.pledges.filter(function (x) { return x.status !== 'cancelled'; });
    if (pl.length) h += '<div class="sec-title">' + ic('edit') + '선할인 후기 미션</div>' + pl.map(function (pg) { return pledgeCard(pg, false); }).join('');
    h += '<div class="sec-title">' + ic('link') + '대다모 후기 인증</div><div class="card">' +
      '<ol class="steps"><li>대다모 <b>모발이식 후기</b> 게시판에서 병원을 <b>' + esc(r.clinicName) + '</b>로 선택해 글을 써요.</li><li>올린 글의 주소를 복사해요.</li><li>아래에 붙여넣고 인증하면 자동으로 확인돼요.</li></ol>' +
      '<div class="rules"><div class="rule"><b>+' + won(r.reviewPoints.text) + 'P</b><span>일반 후기</span></div><div class="rule"><b>+' + won(r.reviewPoints.photo) + 'P</b><span>사진 포함 후기</span></div></div>' +
      '<p class="xs muted" style="margin:0 0 12px">본문 ' + r.reviewMinChars + '자 이상 · 적립 후기끼리 ' + r.reviewMinGapDays + '일 간격 · 최대 ' + r.reviewMaxRewarded + '회' + (pl.length && !r.pledgeEarnsPoints ? ' · 선할인 미션 후기는 포인트 대신 미션 완료로 처리돼요' : '') + '</p>' +
      (p.ddmMbId ? '<div class="row small" style="margin-bottom:10px">' + ic('shield') + '<span>대다모 닉네임 <b>' + esc(p.ddmNick) + '</b> (인증됨)</span></div>'
        : '<form data-form="ddmNick" class="row" style="margin-bottom:10px;gap:6px"><input class="inp" name="nick" placeholder="내 대다모 닉네임" value="' + esc(p.ddmNick || '') + '" style="height:42px"><button class="btn sm sec" style="height:42px">' + (p.ddmNick ? '변경' : '등록') + '</button></form>') +
      '<form data-form="review"><input class="inp" name="url" type="url" inputmode="url" placeholder="https://daedamo.com/graftafter/..." required><button class="btn" style="margin-top:8px">후기 인증하기</button></form>' +
      '<a class="link" href="' + esc(CFG.DDM_WRITE_URL || 'https://daedamo.com/graftafter') + '" target="_blank" style="display:inline-block;margin-top:10px">대다모 후기 게시판 열기 ›</a></div>';
    if (me.reviews.length) h += '<div class="sec-title">내가 인증한 후기</div><div class="card" style="padding:4px 16px">' + me.reviews.map(function (rv) {
      return '<div class="li"><div class="tx"><div class="t1">' + esc(rv.title || rv.url) + '</div><div class="t2">' + ago(rv.at) + (rv.status !== 'verified' && rv.reason ? ' · ' + esc(rv.reason) : '') + '</div></div>' + reviewStatus(rv) + '</div>';
    }).join('') + '</div>';
    h += '<div class="sec-title">포인트 내역</div><div class="card ledger" style="padding:4px 16px">' + (me.points.ledger.length ? me.points.ledger.map(function (x) {
      return '<div class="li"><div class="tx"><div class="t1" style="font-weight:600">' + esc(x.reason) + '</div><div class="t2">' + ymdDot(x.at) + '</div></div><span class="amt ' + (x.amount > 0 ? 'plus' : 'minus') + '">' + (x.amount > 0 ? '+' : '') + won(x.amount) + 'P</span></div>';
    }).join('') : '<div class="empty">아직 포인트 내역이 없어요.</div>') + '</div>';
    return shellPatient('benefits', h);
  }

  /* ---------- 고객: 복약 기록 ---------- */
  function viewMeds() {
    var me = state.me, ms = me.medStats, meds = me.patient.meds || [];
    var base = new Date(D(me.today)); base.setDate(1); base.setMonth(base.getMonth() + state.medMonth);
    var y = base.getFullYear(), mo = base.getMonth(), first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
    var logs = {}; me.medlogs.forEach(function (l) { logs[l.date] = l.taken; });
    var cells = ['일', '월', '화', '수', '목', '금', '토'].map(function (w) { return '<div class="wd">' + w + '</div>'; }).join('');
    for (var i = 0; i < first; i++) cells += '<div></div>';
    for (var d = 1; d <= days; d++) {
      var ds = U.ymd(new Date(y, mo, d)), t = logs[ds] || {}, n = meds.filter(function (m) { return t[m.id]; }).length;
      var cls = ds > me.today ? 'fut' : ds < me.patient.surgeryDate ? 'pre' : (meds.length && n === meds.length ? 'full' : n ? 'part' : 'miss');
      var editable = ds <= me.today && U.diffDays(ds, me.today) <= 7;
      cells += '<div class="d ' + cls + (ds === me.today ? ' today' : '') + '"' + (editable ? ' data-act="editDay" data-date="' + ds + '" style="cursor:pointer"' : '') + '>' + d + '</div>';
    }
    var h = '<div class="grid2" style="margin-bottom:12px"><div class="card" style="margin:0"><div class="xs muted" style="font-weight:700">연속 관리</div><div style="font-size:24px;font-weight:800;color:#C56A1F">' + ms.streak + '일</div><div class="xs muted">최고 ' + Math.max(ms.streak, me.patient.bestStreak || 0) + '일</div></div>' +
      '<div class="card" style="margin:0"><div class="xs muted" style="font-weight:700">최근 30일</div><div style="font-size:24px;font-weight:800;color:var(--g)">' + ms.rate30 + '%</div><div class="xs muted">' + ms.ok30 + ' / ' + ms.days30 + '일 완료</div></div></div>';
    h += '<div class="card"><div class="row" style="margin-bottom:10px"><button class="icon-btn" data-act="medMonth" data-d="-1">' + ic('left') + '</button><b style="flex:1;text-align:center">' + y + '년 ' + (mo + 1) + '월</b><button class="icon-btn" data-act="medMonth" data-d="1"' + (state.medMonth >= 0 ? ' disabled style="opacity:.3"' : '') + '>' + ic('right') + '</button></div>' +
      '<div class="cal">' + cells + '</div><div class="legend"><span><i style="background:var(--g)"></i>모두 완료</span><span><i style="background:#BFD6C8"></i>일부</span><span><i style="background:#F3E4E1"></i>기록 없음</span></div>' +
      '<p class="xs muted" style="margin:8px 0 0">최근 7일은 날짜를 눌러 빠뜨린 기록을 채울 수 있어요.</p></div>';
    h += '<div class="card"><h3>' + ic('pill') + '내 관리 항목</h3>' + meds.map(function (m, i) {
      return '<div class="li"><div class="tx"><div class="t1">' + esc(m.name) + '</div><div class="t2">' + esc([m.time, m.detail].filter(Boolean).join(' · ')) + '</div></div><button class="icon-btn" data-act="rmMed" data-i="' + i + '">' + ic('x') + '</button></div>';
    }).join('') + '<form data-form="addMed" style="margin-top:10px"><div class="grid2"><input class="inp" name="name" placeholder="이름 (예: 먹는 약)" required><select class="inp" name="time"><option>아침</option><option>점심</option><option>저녁</option><option>자기 전</option></select></div>' +
      '<input class="inp" name="detail" placeholder="메모 (선택)" style="margin-top:8px"><button class="btn sec" style="margin-top:8px">' + ic('plus') + '항목 추가</button></form></div>' +
      '<button class="btn ghost" data-act="icsMeds">' + ic('down') + '매일 알림을 캘린더에 넣기</button><p class="xs muted">약 복용은 처방과 원장님 안내를 따라 주세요. 이 기록은 스스로 챙기기 위한 체크용이에요.</p>';
    return shellPatient('home', h, '관리 기록', true);
  }

  /* ---------- 고객: 개인정보 동의 ---------- */
  function viewConsent() {
    var p = state.me.patient;
    return '<div class="login" style="padding-top:36px"><img class="logo" src="icons/icon-192.png" alt=""><h1 style="font-size:24px">' + esc(p.name) + '님, 반가워요</h1>' +
      '<p class="sub" style="margin-bottom:18px">앱을 쓰시려면 아래 내용에 동의해 주세요.</p>' +
      '<form data-form="consent">' +
      '<label class="card row" style="margin-bottom:8px;align-items:flex-start;gap:10px"><input type="checkbox" name="all" data-change="consentAll" style="width:22px;height:22px;margin-top:2px;flex:none"><b>모두 동의</b></label>' +
      [['c1', '[필수] 개인정보 수집·이용', '이름, 휴대폰 번호, 수술일·모낭 수·부위, 팔로업 내원·예약 일정, 포인트 내역을 경과 관리와 혜택 제공에 사용해요.'],
       ['c2', '[필수] 민감정보(건강정보) 처리', '병원에서 촬영한 경과 사진, 복약 기록, 사진 상담 내용을 경과 관리와 의료진 답변에 사용해요.'],
       ['c3', '[필수] 개인정보 국외 이전', '앱 데이터는 Google 클라우드(미국 등)에 암호화해 저장돼요.'],
       ['c4', '[선택] 알림 받기', '팔로업 일정, 원장님 답변, 후기 미션 기한, 복약 시간을 알려드려요.']].map(function (x) {
        return '<label class="card row" style="margin-bottom:8px;align-items:flex-start;gap:10px;padding:14px"><input type="checkbox" name="' + x[0] + '" style="width:20px;height:20px;margin-top:2px;flex:none"><span><b class="small">' + x[1] + '</b><div class="xs muted">' + x[2] + '</div></span></label>';
      }).join('') +
      '<a class="link" href="privacy.html" target="_blank" style="display:inline-block;margin:4px 2px 16px">개인정보처리방침 전문 보기 ›</a>' +
      '<button class="btn">동의하고 시작하기</button></form>' +
      '<button class="link" style="margin-top:18px" data-act="logout">다음에 할게요 (로그아웃)</button></div>';
  }
  function notifyCard(me, compact) {
    var pr = me.notifyPrefs || {}, on = me.pushCount > 0;
    var times = [['', '끄기'], ['08:00', '오전 8시'], ['09:00', '오전 9시'], ['12:00', '낮 12시'], ['19:00', '저녁 7시'], ['21:00', '밤 9시'], ['22:00', '밤 10시']];
    if (compact) return on ? '' : '<div class="card row" style="gap:12px"><div style="flex:1"><b class="small">알림 켜기</b><div class="xs muted">팔로업 일정과 원장님 답변을 바로 알려드려요</div></div><button class="btn sm" data-act="pushOn">켜기</button></div>';
    return '<div class="card"><h3>' + ic('alert') + '알림</h3>' +
      '<div class="row" style="margin-bottom:10px"><div style="flex:1"><b class="small">' + (on ? '알림 받는 중' : '알림 꺼짐') + '</b><div class="xs muted" id="devPush">' + (on ? '등록된 기기 ' + me.pushCount + '대' : '이 기기에서 알림을 켜 주세요') + '</div></div>' +
      (on ? '<button class="btn sm ghost" data-act="pushOff">이 기기 끄기</button>' : '<button class="btn sm" data-act="pushOn">켜기</button>') + '</div>' +
      (on ? '<label class="row small" style="gap:8px;margin-bottom:8px"><input type="checkbox" data-change="prefFollowup"' + (pr.followup ? ' checked' : '') + ' style="width:20px;height:20px">팔로업 일정·예약 알림</label>' +
        '<label class="row small" style="gap:8px;margin-bottom:8px"><input type="checkbox" data-change="prefReview"' + (pr.review ? ' checked' : '') + ' style="width:20px;height:20px">후기 미션 기한 알림</label>' +
        '<div class="row small" style="gap:8px;margin-bottom:10px"><span style="flex:1">복약 알림 시간</span><select class="inp" data-change="prefMed" style="width:130px;height:40px;font-size:14px">' + times.map(function (t) { return '<option value="' + t[0] + '"' + (pr.medTime === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select></div>' +
        '<button class="btn sm sec" data-act="pushTest">테스트 알림 보내기</button>' : '') +
      (isIOS() && !isStandalone() ? '<p class="xs muted" style="margin:10px 0 0">아이폰은 Safari에서 홈 화면에 추가한 앱으로 열어야 알림을 받을 수 있어요.</p>' : '') +
      '<p class="xs muted" style="margin:8px 0 0">원장님 답변 알림은 항상 보내드려요.</p></div>';
  }

  /* ---------- 고객: 내 정보 ---------- */
  function viewProfile() {
    var p = state.me.patient;
    var h = '<div class="card"><div class="row"><div class="avatar">' + esc(p.name.slice(0, 1)) + '</div><div><b style="font-size:17px">' + esc(p.name) + '님</b><div class="xs muted">' + esc(p.phone) + '</div></div></div><div class="hr"></div>' +
      '<dl class="kv"><dt>수술일</dt><dd>' + ymdDot(p.surgeryDate) + '</dd><dt>이식</dt><dd>' + esc(p.method || '') + ' ' + won(p.grafts) + '모낭</dd><dt>부위</dt><dd>' + esc(p.area || '-') + '</dd><dt>담당</dt><dd>' + esc(p.doctor || '-') + '</dd><dt>대다모</dt><dd>' + esc(p.ddmNick || '미등록') + (p.ddmMbId ? ' (인증됨)' : '') + '</dd></dl>' +
      '<p class="xs muted" style="margin:10px 0 0">정보가 다르면 병원에 말씀해 주세요.</p></div>';
    h += '<div class="card"><h3>' + ic('down') + '앱으로 설치하기</h3>' + (isStandalone() ? '<p class="small muted" style="margin:0">이미 앱으로 쓰고 계세요.</p>' :
      isIOS() ? '<p class="small" style="margin:0">Safari 아래쪽 <b>공유 버튼</b>을 누르고 <b>홈 화면에 추가</b>를 선택하세요.</p>' : '<button class="btn sec" data-act="install">홈 화면에 추가</button>') + '</div>';
    h += notifyCard(state.me);
    h += '<div class="card"><h3>' + ic('shield') + '개인정보</h3><p class="small muted" style="margin:0 0 8px">사진과 상담 내용은 본인과 ' + esc(CFG.CLINIC_NAME || '병원') + ' 의료진만 볼 수 있어요.' + (p.consent ? ' (' + ymdDot(p.consent.at) + ' 동의)' : '') + '</p><a class="link" href="privacy.html" target="_blank">개인정보처리방침 보기 ›</a></div>';
    h += '<button class="btn ghost" data-act="logout">' + ic('logout') + '로그아웃</button>' + (API.mode === 'demo' ? '<button class="btn ghost" style="margin-top:8px" data-act="resetDemo">체험 데이터 처음으로</button>' : '');
    return shellPatient('home', h, '내 정보', true);
  }

  /* ---------- 관리자 ---------- */
  function viewAdminDash() {
    var d = state.dash;
    var h = '<div class="hello"><div class="hi">' + ymdDot(d.today) + ' · 관리 고객 ' + d.patientCount + '명</div><div class="big" style="font-size:22px">오늘 챙길 일</div></div>' +
      '<div class="kpis"><button class="kpi ' + (d.waitingConsults.length ? 'alert' : '') + '" data-act="nav" data-to="#/a/consults"><b>' + d.waitingConsults.length + '</b><span>답변 대기 상담</span></button>' +
      '<div class="kpi"><b>' + d.visitsDue.length + '</b><span>이번 주 팔로업 대상</span></div>' +
      '<div class="kpi ' + (d.pledgeAlerts.filter(function (x) { return x.status === 'overdue'; }).length ? 'alert' : '') + '"><b>' + d.pledgeAlerts.filter(function (x) { return x.status === 'overdue'; }).length + '</b><span>후기 기한 지남</span></div>' +
      '<div class="kpi"><b>' + d.pendingReviews.length + '</b><span>확인 필요 후기</span></div></div>';
    function block(title, items, fn, empty) {
      return '<div class="sec-title">' + title + ' <span class="pill gray">' + items.length + '</span></div><div class="card" style="padding:4px 16px">' + (items.length ? items.map(fn).join('') : '<div class="empty" style="padding:16px">' + empty + '</div>') + '</div>';
    }
    if (d.uninvitedTotal) h += '<div class="sec-title">앱 초대가 필요한 최근 수술 고객 (30일) <span class="pill gray">' + d.uninvited.length + '</span></div><div class="card" style="padding:4px 16px">' + (d.uninvited.length ? d.uninvited.slice(0, 15).map(function (u) { return '<button class="li" data-act="nav" data-to="#/a/p/' + u.pid + '/info"><div class="tx"><div class="t1">' + esc(u.name) + '</div><div class="t2">' + ymdDot(u.surgeryDate) + ' 수술 · 닥터팔레트에서 자동 등록</div></div><span class="pill amber">초대 전</span></button>'; }).join('') : '<div class="empty" style="padding:16px">최근 30일 대상자가 없어요</div>') + '<button class="li link" data-act="uninvitedAll">초대 전 고객 전체 보기 (' + d.uninvitedTotal + '명)</button></div>';
    h += block('답변 대기 상담', d.waitingConsults, function (c) {
      return '<button class="li" data-act="nav" data-to="#/a/c/' + c.id + '"><div class="avatar">' + esc(c.name.slice(0, 1)) + '</div><div class="tx"><div class="t1">' + esc(c.name) + ' · ' + esc(c.category) + '</div><div class="t2">' + esc(c.text.slice(0, 40)) + ' · ' + ago(c.at) + '</div></div>' + ic('right', 'chev') + '</button>';
    }, '대기 중인 상담이 없어요');
    h += block('팔로업 내원 대상 (7일 이내)', d.visitsDue, function (v) {
      return '<button class="li" data-act="nav" data-to="#/a/p/' + v.pid + '/visits"><div class="tx"><div class="t1">' + esc(v.name) + ' · ' + v.label + '</div><div class="t2">권장일 ' + ymdDot(v.due) + '</div></div>' + (v.status === 'open' ? '<span class="pill amber">내원 시기</span>' : '<span class="pill gray">' + dday(v.dday) + '</span>') + '</button>';
    }, '이번 주 대상자가 없어요');
    h += block('선할인 후기 기한 지남 · 임박', d.pledgeAlerts, function (v) {
      return '<button class="li" data-act="nav" data-to="#/a/p/' + v.pid + '/reviews"><div class="tx"><div class="t1">' + esc(v.name) + ' · ' + esc(v.label) + '</div><div class="t2">기한 ' + ymdDot(v.due) + ' · 선할인 ' + won(v.amount) + '원</div></div>' + missionPill(v) + '</button>';
    }, '기한이 걸린 후기가 없어요');
    h += block('확인 필요 후기', d.pendingReviews, function (r) {
      return '<div class="li"><div class="tx"><div class="t1">' + esc(r.name) + ' · <a href="' + esc(r.url) + '" target="_blank">' + esc(r.title || r.url.replace('https://', '')) + '</a></div><div class="t2">' + esc(r.reason) + '</div></div><div class="btns"><button class="btn sm" data-act="reviewOk" data-id="' + r.id + '">승인</button><button class="btn sm ghost" data-act="reviewNo" data-id="' + r.id + '">반려</button></div></div>';
    }, '확인할 후기가 없어요');
    if (d.visitsMissed.length) h += block('팔로업 기간 지남 (연락 필요)', d.visitsMissed, function (v) {
      return '<button class="li" data-act="nav" data-to="#/a/p/' + v.pid + '/visits"><div class="tx"><div class="t1">' + esc(v.name) + ' · ' + v.label + '</div><div class="t2">권장 기간 ~' + ymdDot(v.end) + '</div></div><span class="pill red">미내원</span></button>';
    }, '');
    if (d.removedReviews.length) h += block('삭제된 후기', d.removedReviews, function (r) {
      return '<button class="li" data-act="nav" data-to="#/a/p/' + r.pid + '/reviews"><div class="tx"><div class="t1">' + esc(r.name) + ' · ' + esc(r.title || r.url) + '</div><div class="t2">삭제 확인 ' + ymdDot(r.at) + '</div></div><span class="pill red">삭제</span></button>';
    }, '');
    h += '<button class="btn ghost" style="margin-top:8px" data-act="recheckAll">' + ic('refresh') + '인증된 후기 유지 여부 다시 확인</button><p class="xs muted">서버 연결 시 매일 자동으로 확인해요. 삭제된 글은 약정 미이행으로 되돌려요.</p>';
    return shellAdmin('a', h);
  }

  function viewAdminPatients(q) {
    return API.listPatients(q || '').then(function (rows) {
      var h = '<form data-form="search" class="row" style="gap:6px;margin-bottom:12px"><input class="inp" name="q" placeholder="이름, 전화번호, 대다모 닉네임" value="' + esc(q || '') + '"><button class="btn sm" style="height:48px">검색</button></form>' +
        '<div class="chips" style="margin-bottom:10px"><button class="chip ' + (!q ? 'on' : '') + '" data-act="pFilter" data-q="">전체</button><button class="chip ' + (q === '초대전' ? 'on' : '') + '" data-act="pFilter" data-q="초대전">앱 초대 전</button></div>' +
        '<button class="btn sec" data-act="nav" data-to="#/a/new" style="margin-bottom:12px">' + ic('plus') + '수술 고객 등록</button>' +
        '<div class="card" style="padding:4px 16px">' + (rows.length ? rows.map(function (r) {
          var pg = { overdue: '<span class="pill red">후기 지남</span>', active: '<span class="pill amber">약정 중</span>', fulfilled: '<span class="pill">약정 완료</span>' }[r.pledge] || '';
          return '<button class="li" data-act="nav" data-to="#/a/p/' + r.id + '"><div class="avatar">' + esc(r.name.slice(0, 1)) + '</div><div class="tx"><div class="t1">' + esc(r.name) + ' <span class="xs muted" style="font-weight:500">' + r.phoneTail + '</span></div>' +
            '<div class="t2">D+' + r.dplus + ' · ' + won(r.grafts) + '모낭 · 팔로업 ' + r.done + '/5' + (r.next ? ' · 다음 ' + r.next.label : '') + '</div><div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">' + (r.invited ? '' : '<span class="pill gray">앱 초대 전</span>') + pg +
            (r.waiting ? '<span class="pill blue">상담 ' + r.waiting + '</span>' : '') + (r.next && r.next.status === 'open' ? '<span class="pill amber">내원 시기</span>' : '') + (r.next && r.next.status === 'missed' ? '<span class="pill red">미내원</span>' : '') + '</div></div>' + ic('right', 'chev') + '</button>';
        }).join('') : '<div class="empty">고객이 없어요.</div>') + '</div>';
      return shellAdmin('a/patients', h);
    });
  }

  function patientForm(p) {
    p = p || {}; var docs = (state.settings && state.settings.doctors) || JaradaCore.DEFAULT_SETTINGS.doctors;
    return '<form data-form="savePatient"><input type="hidden" name="id" value="' + esc(p.id || '') + '">' +
      '<div class="grid2"><label class="f"><span>이름 *</span><input class="inp" name="name" value="' + esc(p.name || '') + '" required></label><label class="f"><span>휴대폰 *</span><input class="inp" name="phone" type="tel" value="' + esc(p.phone || '') + '" placeholder="010-" required></label></div>' +
      '<div class="grid2"><label class="f"><span>수술일 *</span><input class="inp" name="surgeryDate" type="date" value="' + esc(p.surgeryDate || U.ymd(new Date())) + '" required></label><label class="f"><span>모낭 수</span><input class="inp" name="grafts" type="number" inputmode="numeric" value="' + esc(p.grafts || '') + '"></label></div>' +
      '<div class="grid2"><label class="f"><span>방식</span><select class="inp" name="method">' + ['비절개', '절개', '혼합'].map(function (x) { return '<option' + (p.method === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>담당 원장</span><select class="inp" name="doctor">' + docs.map(function (x) { return '<option' + (p.doctor === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="f"><span>수술 부위</span><input class="inp" name="area" value="' + esc(p.area || '') + '" placeholder="예: 헤어라인·M자"></label>' +
      '<div class="grid2"><label class="f"><span>차트번호</span><input class="inp" name="chartNo" value="' + esc(p.chartNo || '') + '"></label><label class="f"><span>대다모 닉네임</span><input class="inp" name="ddmNick" value="' + esc(p.ddmNick || '') + '"></label></div>' +
      '<label class="f"><span>메모 (고객에게 안 보여요)</span><textarea class="inp" name="memo" style="min-height:70px">' + esc(p.memo || '') + '</textarea></label>' +
      '<button class="btn">' + (p.id ? '저장' : '등록하고 접속 코드 받기') + '</button></form>';
  }
  function codeSheet(name, phone, code) {
    var msg = '[' + (CFG.CLINIC_NAME || '자라다의원') + '] ' + name + '님, 수술 후 1년 경과 관리 앱 "자라다 모발일기"에 초대합니다.\n' + location.origin + location.pathname + '\n휴대폰 번호와 접속 코드 ' + code + ' 로 로그인해 주세요.';
    openSheet('<h2>접속 코드 발급</h2><p class="small muted" style="margin:0">' + esc(name) + '님(' + esc(phone) + ')에게 안내해 주세요. 이 화면을 닫으면 다시 볼 수 없고, 재발급만 가능해요.</p><div class="code-box">' + code + '</div>' +
      '<textarea class="inp" id="invite" style="min-height:110px;font-size:13px">' + esc(msg) + '</textarea><button class="btn" style="margin-top:10px" data-act="copyInvite">안내 문자 복사</button><button class="btn ghost" style="margin-top:8px" data-act="closeSheet">닫기</button>');
  }

  function viewAdminPatient(pid, tab) {
    return API.getPatient(pid).then(function (b) {
      state.ap = b; tab = tab || 'visits';
      var p = b.patient;
      var tabs = [['visits', '팔로업'], ['photos', '사진'], ['reviews', '후기·약정'], ['points', '포인트'], ['consults', '상담'], ['info', '정보']];
      var h = '<div class="card"><div class="row"><div class="avatar">' + esc(p.name.slice(0, 1)) + '</div><div style="flex:1"><b style="font-size:17px">' + esc(p.name) + '</b> <span class="xs muted">' + esc(p.phone) + '</span>' +
        '<div class="xs muted">' + ymdDot(p.surgeryDate) + ' 수술 (D+' + b.dplus + ') · ' + esc(p.method || '') + ' ' + won(p.grafts) + '모낭 · ' + esc(p.area || '') + ' · ' + esc(p.doctor || '') + '</div></div></div>' +
        '<div class="row xs" style="margin-top:10px;gap:6px;flex-wrap:wrap"><span class="pill">팔로업 ' + b.plan.filter(function (m) { return m.status === 'done'; }).length + '/5</span><span class="pill gold">' + won(b.points.balance) + 'P</span><span class="pill gray">관리 ' + b.medStats.rate30 + '% (30일)</span>' + (p.ddmNick ? '<span class="pill blue">대다모 ' + esc(p.ddmNick) + '</span>' : '') + '</div></div>' +
        (p.invited === false ? '<div class="card mission"><b>아직 앱에 초대하지 않은 고객이에요</b><div class="small muted" style="margin:4px 0 10px">닥터팔레트 수술 기록으로 자동 등록됐어요. 접속 코드를 발급해 안내 문자를 보내 주세요.</div><button class="btn" data-act="resetCode">접속 코드 발급하고 초대하기</button></div>' : '') +
        (p.paletteId ? '<p class="xs muted" style="margin:-4px 4px 10px">닥터팔레트 연동 · 마지막 동기화 ' + (p.syncedAt ? ago(p.syncedAt) : '-') + (p.appts && p.appts.length ? ' · 다음 예약 ' + apptText(p.appts[0]) + ' ' + esc(p.appts[0].label || '') : '') + '</p>' : '') +
        '<div class="ptabs">' + tabs.map(function (t) { return '<button class="' + (tab === t[0] ? 'on' : '') + '" data-act="nav" data-to="#/a/p/' + pid + '/' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
      if (tab === 'visits') {
        h += b.plan.map(function (m) {
          var st = m.status === 'done' ? '<span class="pill">완료 ' + md(m.visit.date) + '</span>' : { open: '<span class="pill amber">내원 시기</span>', upcoming: '<span class="pill gray">' + dday(m.dday) + '</span>', missed: '<span class="pill red">기간 지남</span>' }[m.status];
          return '<div class="card"><div class="row"><b>' + m.label + '</b><span class="xs muted">' + ymdDot(m.due) + ' (' + md(m.start) + '~' + md(m.end) + ')</span><span class="sp"></span>' + st + '</div>' +
            (m.status !== 'done' && apptFor(p, m.key) ? '<div class="xs" style="margin-top:6px"><span class="pill blue">닥터팔레트 예약 ' + apptText(apptFor(p, m.key)) + '</span></div>' : '') +
            (m.status === 'done' ? '<div class="row" style="margin-top:8px"><span class="xs muted" style="flex:1">' + esc([m.visit.note, m.visit.by].filter(Boolean).join(' · ')) + '</span><button class="btn sm ghost" data-act="unmarkVisit" data-key="' + m.key + '">체크 취소</button></div>'
              : (m.status === 'upcoming' && m.dday > 14 ? '' : '<form data-form="markVisit" style="margin-top:10px"><input type="hidden" name="key" value="' + m.key + '"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><input class="inp" type="date" name="date" value="' + b.today + '" style="height:40px;min-width:0;font-size:14px"><input class="inp" name="note" placeholder="메모 (선택)" style="height:40px;min-width:0;font-size:14px"></div><button class="btn sm" style="width:100%;margin-top:6px">내원 체크' + (m.points ? ' (+' + won(m.points) + 'P 지급)' : '') + '</button></form>')) + '</div>';
        }).join('');
      } else if (tab === 'photos') {
        h += '<div class="card"><h3>' + ic('camera') + '사진 등록</h3><form data-form="addPhoto"><div class="grid2"><label class="f"><span>시기</span><select class="inp" name="stage"><option value="pre">수술 전</option>' + M.map(function (m) { return '<option value="' + m.key + '"' + (b.plan.filter(function (x) { return x.status === 'open'; })[0] && b.plan.filter(function (x) { return x.status === 'open'; })[0].key === m.key ? ' selected' : '') + '>' + m.label + '</option>'; }).join('') + '</select></label>' +
          '<label class="f"><span>각도</span><select class="inp" name="angle">' + ANGLES.map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select></label></div>' +
          '<label class="f"><span>촬영일</span><input class="inp" type="date" name="date" value="' + b.today + '"></label><label class="f"><span>사진 (여러 장 가능)</span><input class="inp" type="file" name="files" accept="image/*" multiple style="padding-top:11px"></label><button class="btn">등록</button></form>' +
          '<p class="xs muted" style="margin:8px 0 0">등록한 사진은 고객 앱 "내 사진"에 바로 보여요. 여러 장 올릴 때는 각도별로 나눠 올려 주세요.</p></div>' + photoGrid(b.photos, true);
      } else if (tab === 'reviews') {
        h += b.pledges.map(function (pg) { return pledgeCard(pg, true); }).join('');
        var sd = p.surgeryDate;
        var hasActive = b.pledges.some(function (x) { return x.status !== 'cancelled'; });
        h += (hasActive ? '<details class="card"><summary style="font-weight:700;cursor:pointer">추가 약정 등록</summary><div style="height:10px"></div>' : '<div class="card"><h3>' + ic('edit') + '선할인 약정 등록</h3>') + '<form data-form="setPledge"><label class="f"><span>선할인 금액 (원)</span><input class="inp" name="amount" type="number" inputmode="numeric" placeholder="300000" required></label>' +
          [['2주차 경과 후기', U.addDays(sd, 10), U.addDays(sd, 30)], ['6개월 경과 후기', U.addDays(U.addMonths(sd, 6), -14), U.addMonths(sd, 7)], ['12개월 경과 후기', U.addDays(U.addMonths(sd, 12), -14), U.addMonths(sd, 13)]].map(function (x, i) {
            return '<div class="card flat" style="padding:10px;margin-bottom:8px"><label class="row" style="gap:8px;margin-bottom:6px"><input type="checkbox" name="use' + i + '"' + (i < 2 ? ' checked' : '') + ' style="width:20px;height:20px"><input class="inp" name="label' + i + '" value="' + x[0] + '" style="height:40px"></label>' +
              '<div class="xs muted" style="margin:0 0 4px 2px">작성 가능일 ~ 기한</div><div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:center"><input class="inp" type="date" name="from' + i + '" value="' + x[1] + '" style="height:40px;min-width:0;font-size:14px;padding:0 8px"><span class="xs muted">~</span><input class="inp" type="date" name="due' + i + '" value="' + x[2] + '" style="height:40px;min-width:0;font-size:14px;padding:0 8px"></div></div>';
          }).join('') + '<p class="xs muted">고객 앱에 약정 내용이 뜨고, 고객이 이름을 입력해 서명해요. 작성 기간 안에 쓴 후기를 인증하면 해당 항목이 자동으로 완료돼요. (기한이 지나 늦게 쓴 글도 완료로 처리)</p><button class="btn">약정 등록</button></form>' + (hasActive ? '</details>' : '</div>');
        h += '<div class="sec-title">후기 인증 기록 <button class="link" style="margin-left:auto" data-act="recheckOne">' + ic('refresh') + ' 유지 확인</button></div><div class="card" style="padding:4px 16px">' + (b.reviews.length ? b.reviews.map(function (r) {
          return '<div class="li"><div class="tx"><div class="t1"><a href="' + esc(r.url) + '" target="_blank">' + esc(r.title || r.url) + '</a></div><div class="t2">' + ymdDot(r.at) + (r.author ? ' · 작성자 ' + esc(r.author) : '') + (r.chars ? ' · ' + r.chars + '자' : '') + (r.photos ? ' · 사진 ' + r.photos : '') + (r.reason ? ' · ' + esc(r.reason) : '') + (r.demo ? ' · 체험 모드 가상 확인' : '') + '</div></div>' +
            (r.status === 'pending' ? '<div class="btns"><button class="btn sm" data-act="reviewOk" data-id="' + r.id + '">승인</button><button class="btn sm ghost" data-act="reviewNo" data-id="' + r.id + '">반려</button></div>' : reviewStatus(r)) + '</div>';
        }).join('') : '<div class="empty">인증한 후기가 없어요.</div>') + '</div>';
      } else if (tab === 'points') {
        h += '<div class="pts"><div class="lbl">잔여 포인트</div><div class="num">' + won(b.points.balance) + '<small>P</small></div></div>' +
          '<div class="card"><h3>포인트 사용 · 지급</h3><form data-form="adjust"><div class="seg" style="margin-bottom:10px"><button type="button" class="on" data-act="ptMode" data-m="use">사용(차감)</button><button type="button" data-act="ptMode" data-m="give">지급</button></div><input type="hidden" name="mode" value="use">' +
          '<div class="grid2"><input class="inp" name="amount" type="number" inputmode="numeric" placeholder="포인트" required><input class="inp" name="reason" placeholder="사유 (예: 스케일링)"></div><button class="btn" style="margin-top:8px">적용</button></form></div>' +
          '<div class="card ledger" style="padding:4px 16px">' + (b.points.ledger.length ? b.points.ledger.map(function (x) {
            return '<div class="li"><div class="tx"><div class="t1" style="font-weight:600">' + esc(x.reason) + '</div><div class="t2">' + ymdDot(x.at) + '</div></div><span class="amt ' + (x.amount > 0 ? 'plus' : 'minus') + '">' + (x.amount > 0 ? '+' : '') + won(x.amount) + 'P</span></div>';
          }).join('') : '<div class="empty">내역이 없어요.</div>') + '</div>';
      } else if (tab === 'consults') {
        h += '<div class="card" style="padding:4px 16px">' + (b.consults.length ? b.consults.map(function (c) {
          return '<button class="li" data-act="nav" data-to="#/a/c/' + c.id + '"><div class="tx"><div class="t1">' + esc(c.text) + '</div><div class="t2">' + esc(c.category) + ' · ' + ago(c.at) + '</div></div>' + (c.status === 'waiting' ? '<span class="pill amber">대기</span>' : '<span class="pill">완료</span>') + '</button>';
        }).join('') : '<div class="empty">상담 내역이 없어요.</div>') + '</div>';
      } else {
        h += '<div class="card">' + patientForm(p) + '</div><button class="btn ghost" data-act="resetCode">접속 코드 재발급</button>';
      }
      return shellAdmin('a/patients', h, p.name, true);
    });
  }

  function viewAdminConsults() {
    return API.listConsults(state.cFilter === 'all' ? '' : state.cFilter).then(function (list) {
      var h = '<div class="seg" style="margin-bottom:12px">' + [['waiting', '답변 대기'], ['answered', '답변 완료'], ['all', '전체']].map(function (x) { return '<button class="' + (state.cFilter === x[0] ? 'on' : '') + '" data-act="cFilter" data-f="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<div class="card" style="padding:4px 16px">' + (list.length ? list.map(function (c) {
          return '<button class="li" data-act="nav" data-to="#/a/c/' + c.id + '"><div class="avatar">' + esc(c.name.slice(0, 1)) + '</div><div class="tx"><div class="t1">' + esc(c.name) + ' · ' + esc(c.category) + '</div><div class="t2">' + esc(c.text.slice(0, 40)) + '</div><div class="t2">수술 ' + (c.dplus != null ? c.dplus + '일째' : '') + ' · ' + ago(c.at) + (c.images.length ? ' · 사진 ' + c.images.length : '') + '</div></div>' + (c.status === 'waiting' ? '<span class="pill amber">대기</span>' : '<span class="pill">완료</span>') + '</button>';
        }).join('') : '<div class="empty">해당하는 상담이 없어요.</div>') + '</div>';
      return shellAdmin('a/consults', h);
    });
  }
  function viewAdminConsultDetail(cid) {
    return API.listConsults('').then(function (list) {
      var c = list.filter(function (x) { return x.id === cid; })[0];
      if (!c) return shellAdmin('a/consults', '<div class="empty">상담을 찾을 수 없어요.</div>', '상담', true);
      return API.getPatient(c.pid).then(function (b) {
        var p = b.patient, docs = state.settings ? state.settings.doctors : JaradaCore.DEFAULT_SETTINGS.doctors;
        var recent = b.photos.slice(-6);
        var h = '<button class="card row" style="width:100%;text-align:left" data-act="nav" data-to="#/a/p/' + p.id + '"><div class="avatar">' + esc(p.name.slice(0, 1)) + '</div><div style="flex:1"><b>' + esc(p.name) + '</b><div class="xs muted">' + ymdDot(p.surgeryDate) + ' 수술 · 상담 시점 ' + c.dplus + '일째 · ' + esc(p.method || '') + ' ' + won(p.grafts) + '모낭 · ' + esc(p.area || '') + ' · ' + esc(p.doctor || '') + '</div></div>' + ic('right', 'chev') + '</button>' +
          consultThread(c, p);
        if (recent.length) h += '<div class="sec-title">이 고객의 최근 경과 사진</div><div class="ph-grid">' + recent.map(function (x) { return '<div class="ph" data-act="viewPhoto" data-ref="' + x.ref + '" data-cap="' + esc(stageLabel(x.stage) + ' · ' + x.angle) + '">' + imgTag(x.ref) + '<div class="cap">' + stageLabel(x.stage) + ' · ' + esc(x.angle) + '</div></div>'; }).join('') + '</div>';
        h += '<div class="card" style="margin-top:14px"><h3>' + (c.answer ? '답변 수정' : '답변 작성') + '</h3><form data-form="answer"><input type="hidden" name="cid" value="' + c.id + '"><label class="f"><span>답변자</span><select class="inp" name="doctor">' + docs.map(function (d) { return '<option' + ((c.answer ? c.answer.doctor : p.doctor) === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select></label>' +
          '<textarea class="inp" name="text" placeholder="사진을 보고 안내할 내용을 적어 주세요. 진단·처방이 필요한 경우 내원을 안내해 주세요.">' + esc(c.answer ? c.answer.text : '') + '</textarea>' +
          '<div class="chips" style="margin:8px 0">' + ['경과 중에 흔히 보이는 모습이에요.', '사진만으로는 판단이 어려워 내원해서 확인하는 게 좋겠어요.', '증상이 심해지면 바로 연락 주세요.'].map(function (t) { return '<button type="button" class="chip" data-act="tpl" data-t="' + esc(t) + '">' + esc(t.slice(0, 14)) + '…</button>'; }).join('') + '</div>' +
          '<button class="btn">답변 보내기</button></form></div>';
        return shellAdmin('a/consults', h, '사진 상담', true);
      });
    });
  }

  function viewAdminSettings() {
    return API.getSettings().then(function (s) {
      state.settings = s;
      var h = '<form data-form="settings"><div class="card"><h3>팔로업 내원 포인트</h3><div class="grid2">' + M.map(function (m) { return '<label class="f"><span>' + m.label + '</span><input class="inp" type="number" name="vp_' + m.key + '" value="' + (s.visitPoints[m.key] || 0) + '"></label>'; }).join('') +
        '<label class="f"><span>5회 완주 보너스</span><input class="inp" type="number" name="allVisitBonus" value="' + s.allVisitBonus + '"></label></div></div>' +
        '<div class="card"><h3>대다모 후기 포인트</h3><div class="grid2"><label class="f"><span>일반 후기</span><input class="inp" type="number" name="rp_text" value="' + s.reviewPoints.text + '"></label><label class="f"><span>사진 포함 후기</span><input class="inp" type="number" name="rp_photo" value="' + s.reviewPoints.photo + '"></label>' +
        '<label class="f"><span>최소 글자 수</span><input class="inp" type="number" name="reviewMinChars" value="' + s.reviewMinChars + '"></label><label class="f"><span>적립 간격(일)</span><input class="inp" type="number" name="reviewMinGapDays" value="' + s.reviewMinGapDays + '"></label>' +
        '<label class="f"><span>최대 적립 횟수</span><input class="inp" type="number" name="reviewMaxRewarded" value="' + s.reviewMaxRewarded + '"></label><label class="f"><span>대다모 병원명</span><input class="inp" name="ddmClinicNames" value="' + esc(s.ddmClinicNames.join(', ')) + '"></label></div>' +
        '<label class="row small" style="gap:8px"><input type="checkbox" name="pledgeEarnsPoints"' + (s.pledgeEarnsPoints ? ' checked' : '') + ' style="width:20px;height:20px">선할인 약정 후기에도 포인트 지급</label></div>' +
        '<div class="card"><h3>선할인 약정 문구</h3><textarea class="inp" name="pledgeTerms">' + esc(s.pledgeTerms) + '</textarea></div>' +
        '<div class="card"><h3>원장님 목록</h3><input class="inp" name="doctors" value="' + esc(s.doctors.join(', ')) + '"></div>' +
        '<button class="btn">설정 저장</button></form><div class="hr"></div>' +
        '<button class="btn ghost" data-act="logout">' + ic('logout') + '로그아웃</button>' + (API.mode === 'demo' ? '<button class="btn ghost" style="margin-top:8px" data-act="resetDemo">체험 데이터 처음으로</button>' : '');
      return shellAdmin('a/settings', h);
    });
  }

  /* ---------- 라우터 ---------- */
  function mount(html) {
    app.innerHTML = html; hydrate(app); bindCompare();
  }
  function render() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    var p0 = parts[0] || '';
    var ready = state.sess === undefined ? API.session().catch(function () { return null; }).then(function (s) { state.sess = s; }) : Promise.resolve();
    return run(ready.then(function () {
      if (!state.sess) return mount(viewLogin(p0 === 'staff'));
      if (state.sess.role === 'admin') {
        if (p0 !== 'a') { location.replace('#/a'); return; }
        var ensure = state.settings ? Promise.resolve() : API.getSettings().then(function (s) { state.settings = s; });
        var sub = parts[1] || '';
        return ensure.then(function () { return (!sub || !state.dash) ? API.adminDashboard().then(function (d) { state.dash = d; }) : null; }).then(function () {
          if (!sub) return mount(viewAdminDash());
          if (sub === 'patients') return viewAdminPatients(state.q).then(mount);
          if (sub === 'new') return mount(shellAdmin('a/patients', '<div class="card">' + patientForm() + '</div>', '수술 고객 등록', true));
          if (sub === 'p') return viewAdminPatient(parts[2], parts[3]).then(mount);
          if (sub === 'consults') return viewAdminConsults().then(mount);
          if (sub === 'c') return viewAdminConsultDetail(parts[2]).then(mount);
          if (sub === 'settings') return viewAdminSettings().then(mount);
          return mount(viewAdminDash());
        });
      }
      var load = state.me ? Promise.resolve() : API.getMe().then(function (b) { state.me = b; });
      return load.then(function () {
        if (API.mode !== 'demo' && !state.me.patient.consent) return mount(viewConsent());
        if (p0 === 'followup') return mount(viewFollowup());
        if (p0 === 'photos') return mount(viewPhotos());
        if (p0 === 'compare') return mount(shellPatient('photos', viewCompare(state.me.photos), '전후 비교', true));
        if (p0 === 'consult') { if (parts[1] === 'new') return mount(viewConsultNew()); if (parts[1]) return mount(viewConsultDetail(parts[1])); return mount(viewConsult()); }
        if (p0 === 'benefits') return mount(viewBenefits());
        if (p0 === 'meds') return mount(viewMeds());
        if (p0 === 'profile') return mount(viewProfile());
        return mount(viewHome());
      });
    })).catch(function (e) {
      if (e && (e.code === 'AUTH' || /로그인이 필요/.test(e.message))) { state.sess = null; state.me = null; mount(viewLogin(false)); }
    });
  }
  function refreshMe() { return API.getMe().then(function (b) { state.me = b; }); }

  /* ---------- 이벤트 ---------- */
  var acts = {
    nav: function (el) { go(el.getAttribute('data-to')); },
    back: function () { if (history.length > 1) history.back(); else go('#/'); },
    closeSheet: closeSheet,
    demoLogin: function (el) { doLogin(el.getAttribute('data-p'), el.getAttribute('data-c')); },
    logout: function () { run(API.logout()).then(function () { state.sess = null; state.me = null; state.dash = null; state.settings = null; location.hash = '#/'; render(); }); },
    resetDemo: function () { if (confirm('체험 데이터를 처음 상태로 되돌릴까요?')) API.resetDemo(); },
    install: function () {
      if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; }); }
      else if (isIOS()) openSheet('<h2>홈 화면에 추가</h2><ol class="steps"><li>Safari 아래쪽 <b>공유 버튼</b>을 눌러요.</li><li><b>홈 화면에 추가</b>를 선택해요.</li><li>오른쪽 위 <b>추가</b>를 누르면 끝!</li></ol><button class="btn" data-act="closeSheet">확인</button>');
      else openSheet('<h2>홈 화면에 추가</h2><p class="small">브라우저 메뉴(⋮)에서 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러 주세요.</p><button class="btn" data-act="closeSheet">확인</button>');
    },
    toggleMed: function (el) {
      var date = el.getAttribute('data-date'), id = el.getAttribute('data-id'), v = el.getAttribute('data-v') === '1';
      el.classList.toggle('on', v); el.setAttribute('data-v', v ? '0' : '1');
      run(API.toggleMed(date, id, v)).then(function (r) {
        var l = state.me.medlogs.filter(function (x) { return x.date === date; })[0];
        if (l) l.taken = r.medlog.taken; else state.me.medlogs.push(r.medlog);
        var before = state.me.medStats.streak; state.me.medStats = r.medStats;
        if (r.medStats.streak > before && [7, 30, 100].indexOf(r.medStats.streak) >= 0) toast(r.medStats.streak + '일 연속 관리 달성! 배지를 받았어요');
        else if (v && r.medlog && (state.me.patient.meds || []).every(function (m) { return r.medlog.taken[m.id]; })) toast('오늘 관리 완료! ' + r.medStats.streak + '일 연속이에요');
        return refreshMe().then(render);
      }).catch(function () { render(); });
    },
    editDay: function (el) {
      var date = el.getAttribute('data-date'), me = state.me, log = me.medlogs.filter(function (l) { return l.date === date; })[0], t = log ? log.taken : {};
      openSheet('<h2>' + ymdDot(date) + ' 기록</h2>' + (me.patient.meds || []).map(function (m) {
        var on = !!t[m.id];
        return '<button class="med ' + (on ? 'on' : '') + '" data-act="toggleMed" data-date="' + date + '" data-id="' + esc(m.id) + '" data-v="' + (on ? 0 : 1) + '"><span class="ck">' + ic('check') + '</span><span><div class="nm">' + esc(m.name) + '</div></span></button>';
      }).join('') + '<button class="btn" data-act="closeSheet">완료</button>');
    },
    medMonth: function (el) { state.medMonth = Math.min(0, state.medMonth + +el.getAttribute('data-d')); render(); },
    rmMed: function (el) {
      var meds = (state.me.patient.meds || []).slice(); meds.splice(+el.getAttribute('data-i'), 1);
      run(API.updateProfile({ meds: meds })).then(function (b) { state.me = b; render(); });
    },
    icsVisits: function () {
      var me = state.me;
      icsDownload('자라다_팔로업일정.ics', me.plan.filter(function (m) { return m.status !== 'done'; }).map(function (m) {
        return { date: m.due, title: (CFG.CLINIC_NAME || '자라다의원') + ' ' + m.label + ' 팔로업', desc: '권장 내원 기간 ' + m.start + ' ~ ' + m.end + '\n' + m.todo, alarm: '-P3D' };
      }));
      toast('캘린더 파일을 받았어요. 열어서 일정을 추가해 주세요');
    },
    icsMeds: function () {
      var meds = state.me.patient.meds || [], times = { '아침': '08:30', '점심': '12:30', '저녁': '19:30', '자기 전': '22:30' }, by = {};
      meds.forEach(function (m) { var t = times[m.time] || '09:00'; (by[t] = by[t] || []).push(m.name); });
      icsDownload('자라다_관리알림.ics', Object.keys(by).map(function (t) { return { date: U.addDays(state.me.today, 1), time: t, rrule: 'FREQ=DAILY;COUNT=365', title: '오늘의 관리: ' + by[t].join(', '), desc: '자라다 모발일기에서 체크해 주세요', alarm: 'PT0M' }; }));
      toast('캘린더 파일을 받았어요. 열어서 알림을 추가해 주세요');
    },
    angle: function (el) { state.photoAngle = el.getAttribute('data-a'); render(); },
    viewPhoto: function (el, e) {
      if (e.target.closest('.del')) return;
      var ref = el.getAttribute('data-ref'), v = document.createElement('div'); v.className = 'viewer';
      v.innerHTML = '<div class="vbar"><b style="flex:1">' + esc(el.getAttribute('data-cap') || '') + '</b><button class="icon-btn" style="color:#fff">' + ic('x') + '</button></div>' + imgTag(ref);
      v.addEventListener('click', function () { v.remove(); }); document.body.appendChild(v); hydrate(v);
    },
    cmpAngle: function (el) { state.cmp = { angle: el.getAttribute('data-a') }; render(); },
    cmpPick: function (el) { state.cmp[el.getAttribute('data-side')] = el.getAttribute('data-id'); render(); },
    cat: function (el) { saveDraftText(); state.consultDraft.cat = el.getAttribute('data-c'); render(); },
    rmImg: function (el) { saveDraftText(); state.consultDraft.imgs.splice(+el.getAttribute('data-i'), 1); render(); },
    signPledge: function (el) {
      var pg = state.me.pledges.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      openSheet('<h2>선할인 약정 확인</h2><div class="card flat"><b>수술비 ' + won(pg.amount) + '원 선할인</b><p class="small" style="white-space:pre-wrap">' + esc(pg.terms) + '</p>' +
        pg.items.map(function (it) { return '<div class="mi"><span class="bx"></span><div style="flex:1"><b class="small">' + esc(it.label) + '</b><div class="xs muted">기한 ' + ymdDot(it.due) + '</div></div></div>'; }).join('') + '</div>' +
        '<form data-form="sign"><input type="hidden" name="id" value="' + pg.id + '"><label class="f"><span>위 내용을 확인했어요. 본인 이름을 입력해 서명해 주세요.</span><input class="inp" name="name" placeholder="' + esc(state.me.patient.name) + '" required></label><button class="btn">서명하기</button></form>');
    },
    cancelPledge: function (el) { if (confirm('이 약정을 취소할까요?')) run(API.cancelPledge(el.getAttribute('data-id'))).then(render); },
    copyInvite: function () { var t = document.getElementById('invite'); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(function () { toast('복사했어요'); }, function () { document.execCommand('copy'); toast('복사했어요'); }); },
    unmarkVisit: function (el) { if (confirm('내원 체크를 취소할까요? 지급된 포인트도 회수돼요.')) run(API.unmarkVisit(state.ap.patient.id, el.getAttribute('data-key'))).then(function () { toast('취소했어요'); render(); }); },
    delPhoto: function (el, e) { e.stopPropagation(); if (confirm('이 사진을 삭제할까요?')) run(API.deletePhoto(el.getAttribute('data-id'))).then(render); },
    reviewOk: function (el) { run(API.reviewDecision(el.getAttribute('data-id'), true)).then(function (r) { toast('승인했어요. ' + (r.message || '')); render(); }); },
    reviewNo: function (el) { var why = prompt('반려 사유 (고객에게 보여요)', '자라다의원 후기 조건에 맞지 않아요'); if (why !== null) run(API.reviewDecision(el.getAttribute('data-id'), false, why)).then(function () { toast('반려했어요'); render(); }); },
    recheckAll: function () { run(API.recheckReviews()).then(function (r) { toast(r.checked + '건 확인 · 삭제 ' + r.removed.length + '건'); render(); }); },
    recheckOne: function () { run(API.recheckReviews(state.ap.patient.id)).then(function (r) { toast(r.checked + '건 확인 · 삭제 ' + r.removed.length + '건'); render(); }); },
    resetCode: function () {
      if (state.ap.patient.invited !== false && !confirm('접속 코드를 새로 발급할까요? 기존 코드와 로그인은 모두 끊겨요.')) return;
      var p = state.ap.patient; run(API.resetCode(p.id)).then(function (r) { codeSheet(p.name, p.phone, r.code); });
    },
    ptMode: function (el) { var f = el.closest('form'); f.querySelectorAll('[data-act=ptMode]').forEach(function (b) { b.classList.toggle('on', b === el); }); f.mode.value = el.getAttribute('data-m'); },
    pushOn: function () { run(enablePush()).then(function () { toast('알림을 켰어요'); return refreshMe().then(render); }); },
    pushOff: function () { run(disablePush()).then(function () { toast('이 기기의 알림을 껐어요'); return refreshMe().then(render); }); },
    pushTest: function () { run(API.testPush()).then(function () { toast('테스트 알림을 보냈어요. 잠시 후 도착해요'); }); },
    pFilter: function (el) { state.q = el.getAttribute('data-q'); render(); },
    uninvitedAll: function () { state.q = '초대전'; go('#/a/patients'); },
    cFilter: function (el) { state.cFilter = el.getAttribute('data-f'); render(); },
    tpl: function (el) { var ta = el.closest('form').text; ta.value = (ta.value ? ta.value.trim() + ' ' : '') + el.getAttribute('data-t'); ta.focus(); }
  };
  function saveDraftText() { var ta = document.querySelector('form[data-form=consult] textarea'); if (ta) state.consultDraft.text = ta.value; }
  function doLogin(phone, code) {
    return run(API.loginPatient(phone, code)).then(function (r) { state.sess = { role: 'patient', pid: r.pid }; state.me = null; location.hash = '#/home'; render(); });
  }
  var forms = {
    login: function (f) { doLogin(f.phone.value, f.code.value); },
    adminLogin: function (f) { run(API.loginAdmin(f.pin.value, f.staff.value.trim())).then(function (r) { state.sess = { role: 'admin', staff: r.staff }; location.hash = '#/a'; render(); }); },
    consult: function (f) {
      var d = state.consultDraft;
      run(API.createConsult({ category: d.cat || '기타', text: f.text.value, images: d.imgs })).then(function (c) {
        state.consultDraft = { cat: '', imgs: [] }; toast('상담을 보냈어요. 답변이 오면 알려드릴게요');
        return refreshMe().then(function () { location.hash = '#/consult/' + c.id; });
      });
    },
    consent: function (f) {
      if (!f.c1.checked || !f.c2.checked || !f.c3.checked) return toast('필수 항목에 모두 동의해 주세요', true);
      var wantPush = f.c4.checked;
      run(API.saveConsent({ version: CFG.PRIVACY_VERSION || '1', push: wantPush })).then(function () {
        return refreshMe().then(function () {
          render();
          if (wantPush) enablePush().then(function () { toast('알림을 켰어요'); return refreshMe().then(render); }).catch(function (e) { toast(e.message, true); });
        });
      });
    },
    ddmNick: function (f) { run(API.updateProfile({ ddmNick: f.nick.value })).then(function (b) { state.me = b; toast('닉네임을 등록했어요'); render(); }); },
    review: function (f) {
      run(API.submitReview(f.url.value)).then(function (r) {
        var cls = r.status === 'verified' ? '' : r.status === 'pending' ? 'amber' : 'red';
        openSheet('<h2>' + (r.status === 'verified' ? '인증 완료' : r.status === 'pending' ? '병원 확인 중' : '인증할 수 없어요') + '</h2>' +
          (r.review.title ? '<div class="card flat"><b class="small">' + esc(r.review.title) + '</b><div class="xs muted">' + esc([r.review.author, r.review.clinic, r.review.chars ? r.review.chars + '자' : '', r.review.photos ? '사진 ' + r.review.photos + '장' : ''].filter(Boolean).join(' · ')) + '</div></div>' : '') +
          '<p><span class="pill ' + cls + '">' + (r.status === 'verified' ? '확인됨' : r.status === 'pending' ? '검토 대기' : '반려') + '</span></p><p class="small">' + esc(r.message) + '</p>' +
          (r.review.demo ? '<p class="xs muted">체험 모드라 실제 글 대신 가상으로 확인했어요. 실서비스에서는 서버가 대다모 글의 작성자·병원명·작성일·글자 수를 직접 확인해요.</p>' : '') +
          '<button class="btn" data-act="closeSheet">확인</button>');
        f.url.value = '';
        return refreshMe().then(render);
      });
    },
    sign: function (f) { run(API.signPledge(f.id.value, f.name.value)).then(function () { closeSheet(); toast('서명했어요. 기한 안에 후기를 인증해 주세요'); return refreshMe().then(render); }); },
    addMed: function (f) {
      var meds = (state.me.patient.meds || []).concat([{ name: f.name.value.trim(), time: f.time.value, detail: f.detail.value.trim() }]);
      run(API.updateProfile({ meds: meds })).then(function (b) { state.me = b; toast('추가했어요'); render(); });
    },
    search: function (f) { state.q = f.q.value; render(); },
    savePatient: function (f) {
      var data = {}; ['id', 'name', 'phone', 'surgeryDate', 'grafts', 'method', 'doctor', 'area', 'chartNo', 'ddmNick', 'memo'].forEach(function (k) { data[k] = f[k].value.trim(); });
      if (!data.id) delete data.id; data.grafts = +data.grafts || 0;
      run(API.savePatient(data)).then(function (r) {
        if (r.code) { location.hash = '#/a/p/' + r.id + '/photos'; codeSheet(data.name, data.phone, r.code); }
        else { toast('저장했어요'); render(); }
      });
    },
    markVisit: function (f) { run(API.markVisit(state.ap.patient.id, f.key.value, f.date.value, f.note.value)).then(function () { toast('내원 체크 완료'); render(); }); },
    addPhoto: function (f) {
      var files = [].slice.call(f.files.files); if (!files.length) return toast('사진을 선택해 주세요', true);
      var pid = state.ap.patient.id, stage = f.stage.value, angle = f.angle.value, date = f.date.value;
      run(files.reduce(function (pr, file) { return pr.then(function () { return resizeFile(file).then(function (d) { return API.addPhoto(pid, { stage: stage, angle: angle, date: date, dataUrl: d }); }); }); }, Promise.resolve()))
        .then(function () { toast(files.length + '장 등록했어요'); render(); });
    },
    setPledge: function (f) {
      var items = [0, 1, 2].filter(function (i) { return f['use' + i].checked; }).map(function (i) { return { label: f['label' + i].value, from: f['from' + i].value, due: f['due' + i].value }; });
      run(API.setPledge(state.ap.patient.id, { amount: f.amount.value, items: items })).then(function () { toast('약정을 등록했어요. 고객 앱에서 서명을 받을 수 있어요'); render(); });
    },
    adjust: function (f) {
      var amt = Math.abs(+f.amount.value) * (f.mode.value === 'use' ? -1 : 1);
      run(API.adjustPoints(state.ap.patient.id, amt, f.reason.value.trim())).then(function () { toast('적용했어요'); render(); });
    },
    answer: function (f) { run(API.answerConsult(f.cid.value, { text: f.text.value, doctor: f.doctor.value })).then(function () { state.dash = null; toast('답변을 보냈어요'); go('#/a/consults'); }); },
    settings: function (f) {
      var s = { visitPoints: {}, reviewPoints: { text: +f.rp_text.value, photo: +f.rp_photo.value } };
      M.forEach(function (m) { s.visitPoints[m.key] = +f['vp_' + m.key].value || 0; });
      s.allVisitBonus = +f.allVisitBonus.value || 0; s.reviewMinChars = +f.reviewMinChars.value; s.reviewMinGapDays = +f.reviewMinGapDays.value; s.reviewMaxRewarded = +f.reviewMaxRewarded.value;
      s.pledgeEarnsPoints = f.pledgeEarnsPoints.checked; s.pledgeTerms = f.pledgeTerms.value;
      s.doctors = f.doctors.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      s.ddmClinicNames = f.ddmClinicNames.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      run(API.saveSettings(s)).then(function (r) { state.settings = r; toast('저장했어요'); });
    }
  };
  var changes = {
    consentAll: function (el) { ['c1', 'c2', 'c3', 'c4'].forEach(function (n) { el.form[n].checked = el.checked; }); },
    prefFollowup: function (el) { run(API.setNotifyPrefs({ followup: el.checked })).then(function () { toast('저장했어요'); return refreshMe(); }); },
    prefReview: function (el) { run(API.setNotifyPrefs({ review: el.checked })).then(function () { toast('저장했어요'); return refreshMe(); }); },
    prefMed: function (el) { run(API.setNotifyPrefs({ medTime: el.value })).then(function () { toast(el.value ? '매일 ' + el.value + '에 알려드릴게요' : '복약 알림을 껐어요'); return refreshMe(); }); },
    addImgs: function (el) {
      saveDraftText();
      var files = [].slice.call(el.files, 0, 4 - state.consultDraft.imgs.length);
      run(Promise.all(files.map(resizeFile))).then(function (arr) { state.consultDraft.imgs = state.consultDraft.imgs.concat(arr); render(); });
    }
  };
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var fn = acts[el.getAttribute('data-act')]; if (!fn) return;
    if (el.tagName === 'A') return;
    e.preventDefault(); fn(el, e);
  });
  document.addEventListener('submit', function (e) { var f = e.target, fn = forms[f.getAttribute('data-form')]; if (fn) { e.preventDefault(); fn(f); } });
  document.addEventListener('change', function (e) { var fn = changes[e.target.getAttribute('data-change')]; if (fn) fn(e.target); });
  window.addEventListener('hashchange', render);
  render();
})();
