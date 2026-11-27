/*
 * 자라다 모발일기 - 공통 로직 (core)
 * 브라우저(체험 모드)와 Google Apps Script(실서비스 백엔드)에서 똑같이 쓰는 파일입니다.
 * Apps Script 호환을 위해 ?. / ?? 문법은 쓰지 않습니다.
 */
var JaradaCore = (function () {
  'use strict';

  var MILESTONES = [
    { key: 'd14', label: '14일차', short: '14일', days: 14, before: 4, after: 7,
      stage: '딱지가 정리되고 이식 부위가 안정되는 시기예요.',
      todo: '두피 상태와 생착 관리를 확인하고, 초기 경과 사진을 촬영해요.' },
    { key: 'm3', label: '3개월차', short: '3개월', months: 3, before: 14, after: 21,
      stage: '이식모가 잠시 빠지는 암흑기를 지나 새 모발이 준비되는 시기예요.',
      todo: '빠짐 정도와 두피 상태를 보고, 이 시기에 필요한 관리를 안내받아요.' },
    { key: 'm6', label: '6개월차', short: '6개월', months: 6, before: 14, after: 21,
      stage: '모발이 자라며 변화가 조금씩 보이기 시작하는 시기예요.',
      todo: '중간 경과 사진을 촬영하고, 수술 전 사진과 비교해 봐요.' },
    { key: 'm9', label: '9개월차', short: '9개월', months: 9, before: 14, after: 21,
      stage: '모발이 굵어지고 자리를 잡아가는 시기예요.',
      todo: '이식모와 기존 모발 상태를 함께 점검해요.' },
    { key: 'm12', label: '12개월차', short: '12개월', months: 12, before: 14, after: 30,
      stage: '1년 경과를 확인하는 시기예요.',
      todo: '수술 전과 같은 각도로 최종 경과 사진을 촬영해요.' }
  ];

  var ANGLES = ['정면', '헤어라인', '정수리', '좌측', '우측', '후두부'];

  var DEFAULT_SETTINGS = {
    clinicName: '자라다의원',
    ddmClinicNames: ['자라다의원'],
    visitPoints: { d14: 3000, m3: 5000, m6: 5000, m9: 5000, m12: 10000 },
    allVisitBonus: 20000,
    reviewPoints: { text: 10000, photo: 20000 },
    reviewMinChars: 200,
    reviewMinGapDays: 14,
    reviewMaxRewarded: 6,
    pledgeEarnsPoints: false,
    pledgeTerms: '수술비 선할인은 대다모에 아래 후기를 기한 안에 작성하는 조건으로 적용됩니다. 기한 안에 작성하지 않거나 작성한 후기를 삭제하면, 적용된 할인 금액은 다음 내원 때 정산될 수 있습니다.',
    doctors: ['류정규 원장', '최윤앙 원장'],
    consultCategories: ['이식 부위', '공여부(뒷머리)', '붉은기·가려움', '빠짐·탈락', '약 복용', '기타'],
    defaultMeds: [
      { id: 'oral', name: '먹는 약', detail: '탈모 치료제', time: '아침' },
      { id: 'topical', name: '바르는 약', detail: '두피 도포제', time: '저녁' }
    ]
  };

  /* ---------- 날짜 유틸 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function addMonths(s, n) {
    var d = parseYmd(s), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return ymd(d);
  }
  function diffDays(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
  function milestoneDate(surgery, m) { return m.days ? addDays(surgery, m.days) : addMonths(surgery, m.months); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function find(arr, fn) { for (var i = 0; i < arr.length; i++) if (fn(arr[i])) return arr[i]; return null; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function normalizeDdmUrl(url) {
    var m = String(url || '').trim().match(/^https?:\/\/(?:www\.|m\.)?daedamo\.com\/([a-z_]+)\/(\d+)/i);
    if (!m) return null;
    return 'https://daedamo.com/' + m[1].toLowerCase() + '/' + m[2];
  }

  /* 대다모 글 HTML에서 JSON-LD Review 정보를 꺼냄 (서버에서 사용) */
  function parseDdmHtml(html) {
    if (/비밀글 기능으로 보호된 글|작성자와 관리자만 열람/.test(html)) return { ok: false, error: '비밀글이라 자동 확인이 안 돼요' };
    var re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, m;
    while ((m = re.exec(html))) {
      var j; try { j = JSON.parse(m[1]); } catch (e) { continue; }
      var list = j['@graph'] || [j];
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (o['@type'] !== 'Review') continue;
        var imgs = (o.image || []).filter(function (x) { return x && x.url && x.url.indexOf('/data/seo/') < 0; });
        var aurl = (o.author && o.author.url) || '';
        return { ok: true, review: {
          title: o.name || '', author: (o.author && o.author.name) || '',
          mbId: (aurl.split('mb_id=')[1] || '').split('&')[0],
          clinic: (o.itemReviewed && o.itemReviewed.name) || '',
          date: o.datePublished || '', chars: String(o.reviewBody || '').replace(/\s/g, '').length,
          photos: imgs.length
        } };
      }
    }
    return { ok: false, error: '후기 정보를 찾지 못했어요 (삭제됐거나 후기 게시판 글이 아닐 수 있어요)' };
  }

  /* ---------- 코어 ---------- */
  function createCore(env) {
    var db = env.db;
    ['patients', 'visits', 'photos', 'images', 'pledges', 'reviews', 'points', 'consults', 'medlogs', 'sessions', 'alerts', 'notices', 'pushsubs']
      .forEach(function (t) { if (!(t in db)) db[t] = []; });
    if (!('settings' in db)) db.settings = clone(DEFAULT_SETTINGS);
    var dirty = {};
    function touch() { for (var i = 0; i < arguments.length; i++) dirty[arguments[i]] = 1; }
    function commit() { var d = Object.keys(dirty); dirty = {}; if (d.length) env.persist(d); }
    function today() { return ymd(env.now()); }
    function nowIso() { return new Date(env.now()).toISOString(); }
    function S() { if (!db.settings) db.settings = clone(DEFAULT_SETTINGS); var s = db.settings; for (var k in DEFAULT_SETTINGS) if (s[k] === undefined) s[k] = clone(DEFAULT_SETTINGS[k]); return s; }

    function err(msg) { var e = new Error(msg); e.userFacing = true; throw e; }
    function needAdmin(ctx) { if (!ctx || ctx.role !== 'admin') err('병원 직원만 할 수 있어요'); }
    function needPatient(ctx) { if (!ctx || ctx.role !== 'patient') err('로그인이 필요해요'); return getP(ctx.pid); }
    function getP(pid) { var p = find(db.patients, function (x) { return x.id === pid; }); if (!p) err('고객 정보를 찾을 수 없어요'); return p; }

    function plan(p) {
      var t = today();
      return MILESTONES.map(function (m) {
        var due = milestoneDate(p.surgeryDate, m), start = addDays(due, -m.before), end = addDays(due, m.after);
        var v = find(db.visits, function (x) { return x.pid === p.id && x.key === m.key; });
        var status = v ? 'done' : (t < start ? 'upcoming' : (t <= end ? 'open' : 'missed'));
        return { key: m.key, label: m.label, short: m.short, stage: m.stage, todo: m.todo, due: due, start: start, end: end,
          status: status, visit: v, dday: diffDays(t, due), points: S().visitPoints[m.key] || 0 };
      });
    }

    function balance(pid) { return db.points.filter(function (x) { return x.pid === pid; }).reduce(function (a, x) { return a + x.amount; }, 0); }
    function addPoints(pid, amount, reason, ref) {
      if (!amount) return;
      db.points.push({ id: uid('pt'), pid: pid, amount: amount, reason: reason, ref: ref || '', at: nowIso() });
      touch('points');
    }

    function medStats(p) {
      var meds = p.meds || [];
      var logs = {}; db.medlogs.forEach(function (l) { if (l.pid === p.id) logs[l.date] = l.taken || {}; });
      function full(d) { var t = logs[d]; if (!t || !meds.length) return false; for (var i = 0; i < meds.length; i++) if (!t[meds[i].id]) return false; return true; }
      var t = today(), streak = 0, d = full(t) ? t : addDays(t, -1);
      while (full(d) && streak < 2000) { streak++; d = addDays(d, -1); }
      var ok30 = 0, from = p.surgeryDate > addDays(t, -29) ? p.surgeryDate : addDays(t, -29), n = diffDays(from, t) + 1;
      for (var i = 0; i < n; i++) if (full(addDays(from, i))) ok30++;
      return { streak: streak, rate30: n > 0 ? Math.round(ok30 / n * 100) : 0, days30: n, ok30: ok30 };
    }

    function badges(p, pl, ms, revs) {
      var done = pl.filter(function (x) { return x.status === 'done'; }).length;
      var verified = revs.filter(function (r) { return r.status === 'verified'; }).length;
      var best = p.bestStreak || 0;
      return [
        { id: 'v1', icon: '🌱', name: '첫 경과 체크', on: done >= 1 },
        { id: 'v3', icon: '🌿', name: '팔로업 3회', on: done >= 3 },
        { id: 'v5', icon: '🌳', name: '1년 완주', on: done >= 5 },
        { id: 's7', icon: '💊', name: '관리 7일 연속', on: Math.max(best, ms.streak) >= 7 },
        { id: 's30', icon: '🔥', name: '관리 30일 연속', on: Math.max(best, ms.streak) >= 30 },
        { id: 's100', icon: '🏅', name: '관리 100일 연속', on: Math.max(best, ms.streak) >= 100 },
        { id: 'r1', icon: '✍️', name: '첫 후기', on: verified >= 1 }
      ];
    }

    function pledgeView(pg) {
      var t = today();
      var items = pg.items.map(function (it) {
        var st = it.status === 'done' ? 'done' : (t > it.due ? 'overdue' : (it.from && t < it.from ? 'notyet' : (diffDays(t, it.due) <= 7 ? 'soon' : 'pending')));
        return { id: it.id, label: it.label, from: it.from || '', due: it.due, status: st, reviewId: it.reviewId || '', dday: diffDays(t, it.due) };
      });
      var all = items.every(function (x) { return x.status === 'done'; });
      var over = items.some(function (x) { return x.status === 'overdue'; });
      return { id: pg.id, pid: pg.pid, amount: pg.amount, terms: pg.terms, createdAt: pg.createdAt, signedName: pg.signedName || '',
        signedAt: pg.signedAt || '', cancelled: !!pg.cancelled, items: items,
        status: pg.cancelled ? 'cancelled' : (all ? 'fulfilled' : (over ? 'overdue' : 'active')) };
    }

    function publicPatient(p) { var o = clone(p); delete o.codeHash; return o; }

    function bundle(pid) {
      var p = getP(pid), pl = plan(p), ms = medStats(p);
      if (ms.streak > (p.bestStreak || 0)) { p.bestStreak = ms.streak; touch('patients'); }
      var revs = db.reviews.filter(function (r) { return r.pid === pid; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
      var since = addDays(today(), -120);
      var s = S();
      return {
        today: today(),
        patient: publicPatient(p),
        dplus: diffDays(p.surgeryDate, today()),
        plan: pl,
        photos: db.photos.filter(function (x) { return x.pid === pid; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }),
        pledges: db.pledges.filter(function (x) { return x.pid === pid; }).map(pledgeView),
        reviews: revs,
        points: { balance: balance(pid), ledger: db.points.filter(function (x) { return x.pid === pid; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; }) },
        consults: db.consults.filter(function (x) { return x.pid === pid; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; }),
        medlogs: db.medlogs.filter(function (x) { return x.pid === pid && x.date >= since; }),
        medStats: ms,
        notifyPrefs: prefs(p), pushCount: db.pushsubs.filter(function (x) { return x.pid === pid; }).length,
        badges: badges(p, pl, ms, revs),
        rules: { visitPoints: s.visitPoints, allVisitBonus: s.allVisitBonus, reviewPoints: s.reviewPoints, reviewMinChars: s.reviewMinChars,
          reviewMinGapDays: s.reviewMinGapDays, reviewMaxRewarded: s.reviewMaxRewarded, pledgeEarnsPoints: s.pledgeEarnsPoints,
          consultCategories: s.consultCategories, clinicName: s.clinicName }
      };
    }

    /* 후기 인증 후 약정/포인트 처리 */
    function settleReview(p, r) {
      var s = S(), msg = [];
      if (!p.ddmMbId && r.mbId) { p.ddmMbId = r.mbId; if (!p.ddmNick) p.ddmNick = r.author; touch('patients'); }
      // 1) 선할인 약정 우선 이행
      var open = [];
      db.pledges.forEach(function (pg) {
        if (pg.pid !== p.id || pg.cancelled) return;
        pg.items.forEach(function (it) {
          // 작성 가능일(from) 이후에 쓴 글만 인정 (기한이 지났어도 늦게 쓴 글은 인정)
          var pd = String(r.postDate || r.at).slice(0, 10);
          if (it.status !== 'done' && pd >= (it.from || '')) open.push({ pg: pg, it: it });
        });
      });
      open.sort(function (a, b) { return a.it.due < b.it.due ? -1 : 1; });
      if (open.length) {
        open[0].it.status = 'done'; open[0].it.reviewId = r.id; open[0].it.doneAt = nowIso();
        r.pledgeItem = open[0].it.id; touch('pledges');
        msg.push('선할인 후기 미션 "' + open[0].it.label + '"이(가) 완료됐어요.');
        if (!s.pledgeEarnsPoints) { r.points = 0; return msg.join(' '); }
      }
      // 2) 포인트 적립
      var rewarded = db.reviews.filter(function (x) { return x.pid === p.id && x.points > 0 && x.status === 'verified' && x.id !== r.id; });
      if (rewarded.length >= s.reviewMaxRewarded) { r.points = 0; msg.push('후기 포인트 적립 한도(' + s.reviewMaxRewarded + '회)를 채워 이번 글은 적립되지 않아요.'); return msg.join(' '); }
      var last = rewarded.map(function (x) { return x.postDate || x.at; }).sort().pop();
      var pd = (r.postDate || r.at).slice(0, 10);
      if (last && diffDays(last.slice(0, 10), pd) < s.reviewMinGapDays) {
        r.points = 0; msg.push('이전 적립 후기와 ' + s.reviewMinGapDays + '일 이상 간격이 있어야 적립돼요.'); return msg.join(' ');
      }
      var amt = r.photos > 0 ? s.reviewPoints.photo : s.reviewPoints.text;
      r.points = amt; addPoints(p.id, amt, (r.photos > 0 ? '대다모 포토후기' : '대다모 후기') + ' 인증', r.id);
      msg.push(amt.toLocaleString() + 'P가 적립됐어요.');
      return msg.join(' ');
    }

    function notify(pid, title, body, url, key) {
      if (key && find(db.notices, function (x) { return x.pid === pid && x.key === key; })) return false;
      db.notices.push({ id: uid('n'), pid: pid, title: title, body: body, url: url || '#/home', key: key || '', at: nowIso(), delivered: false }); touch('notices');
      if (db.notices.length > 5000) db.notices = db.notices.slice(-4000);
      var subs = db.pushsubs.filter(function (s) { return s.pid === pid; });
      if (subs.length && env.sendPush) {
        var dead = env.sendPush(subs) || [];
        if (dead.length) { db.pushsubs = db.pushsubs.filter(function (s) { return dead.indexOf(s.endpoint) < 0; }); touch('pushsubs'); }
      }
      return true;
    }
    function hasPush(pid) { return db.pushsubs.some(function (s) { return s.pid === pid; }); }
    function prefs(p) { var n = p.notify || {}; return { followup: n.followup !== false, review: n.review !== false, medTime: n.medTime || '' }; }

    function doMarkVisit(pid, key, date, note, by, givePoints) {
      var s = S(), m = find(MILESTONES, function (x) { return x.key === key; });
      db.visits.push({ id: uid('v'), pid: pid, key: key, date: date, note: note, by: by, at: nowIso() }); touch('visits');
      if (!givePoints) return;
      addPoints(pid, s.visitPoints[key] || 0, m.label + ' 팔로업 내원', key);
      var all = db.visits.filter(function (x) { return x.pid === pid; }).length === MILESTONES.length;
      if (all) addPoints(pid, s.allVisitBonus, '1년 팔로업 완주 보너스', 'bonus');
      if (s.visitPoints[key]) notify(pid, m.label + ' 내원 스탬프를 받았어요', (all ? '1년 팔로업 완주! ' : '') + '포인트가 적립됐어요. 앱에서 확인해 보세요.', '#/followup', 'visit:' + key);
    }

    var api = {
      /* ===== 인증 ===== */
      loginPatient: function (ctx, phone, code) {
        var ph = digits(phone), h = env.hash(String(code || '').trim());
        var p = find(db.patients, function (x) { return digits(x.phone) === ph && x.codeHash === h && !x.archived; });
        if (!p) err('휴대폰 번호나 접속 코드가 맞지 않아요');
        var tok = uid('s') + uid('');
        db.sessions.push({ token: tok, role: 'patient', pid: p.id, exp: addDays(today(), 180) }); touch('sessions');
        commit();
        return { token: tok, role: 'patient', pid: p.id, name: p.name };
      },
      loginAdmin: function (ctx, pin, staff) {
        if (!env.checkAdmin(String(pin || ''))) err('직원 비밀번호가 맞지 않아요');
        var tok = uid('a') + uid('');
        db.sessions.push({ token: tok, role: 'admin', staff: staff || '직원', exp: addDays(today(), 7) }); touch('sessions');
        commit();
        return { token: tok, role: 'admin', staff: staff || '직원' };
      },
      session: function (token) {
        var t = today();
        var s = find(db.sessions, function (x) { return x.token === token && x.exp >= t; });
        return s ? { role: s.role, pid: s.pid, staff: s.staff } : null;
      },
      logout: function (ctx, token) {
        db.sessions = db.sessions.filter(function (x) { return x.token !== token && x.exp >= today(); }); touch('sessions'); commit(); return true;
      },

      /* ===== 고객 ===== */
      getMe: function (ctx) { var p = needPatient(ctx); var b = bundle(p.id); commit(); return b; },

      updateProfile: function (ctx, data) {
        var p = needPatient(ctx);
        if (data.ddmNick !== undefined && !p.ddmMbId) p.ddmNick = String(data.ddmNick).trim().slice(0, 30);
        if (data.meds) p.meds = data.meds.slice(0, 6).map(function (m) { return { id: m.id || uid('m'), name: String(m.name).slice(0, 20), detail: String(m.detail || '').slice(0, 30), time: String(m.time || '').slice(0, 10) }; });
        touch('patients'); commit(); return bundle(p.id);
      },

      toggleMed: function (ctx, date, medId, value) {
        var p = needPatient(ctx), t = today();
        if (date > t || diffDays(date, t) > 7) err('최근 7일까지만 기록할 수 있어요');
        var l = find(db.medlogs, function (x) { return x.pid === p.id && x.date === date; });
        if (!l) { l = { id: p.id + '_' + date, pid: p.id, date: date, taken: {} }; db.medlogs.push(l); }
        if (value) l.taken[medId] = true; else delete l.taken[medId];
        touch('medlogs');
        var ms = medStats(p);
        if (ms.streak > (p.bestStreak || 0)) { p.bestStreak = ms.streak; touch('patients'); }
        commit();
        return { medlog: l, medStats: ms };
      },

      signPledge: function (ctx, pledgeId, name) {
        var p = needPatient(ctx);
        var pg = find(db.pledges, function (x) { return x.id === pledgeId && x.pid === p.id; });
        if (!pg) err('약정 정보를 찾을 수 없어요');
        if (String(name || '').trim() !== p.name) err('본인 이름을 정확히 입력해 주세요');
        pg.signedName = p.name; pg.signedAt = nowIso(); touch('pledges'); commit();
        return pledgeView(pg);
      },

      submitReview: function (ctx, url) {
        var p = needPatient(ctx), s = S();
        var canon = normalizeDdmUrl(url);
        if (!canon) err('대다모 글 주소를 붙여넣어 주세요 (예: https://daedamo.com/graftafter/12345)');
        var dup = find(db.reviews, function (r) { return r.url === canon && r.status !== 'rejected'; });
        if (dup) err(dup.pid === p.id ? '이미 등록한 글이에요' : '다른 고객이 이미 등록한 글이에요');
        var r = { id: uid('rv'), pid: p.id, url: canon, at: nowIso(), status: 'pending', reason: '', points: 0 };
        var f = env.fetchReview(canon, p);
        if (!f || !f.ok) {
          r.reason = '자동 확인 실패: ' + ((f && f.error) || '글을 불러오지 못했어요');
          db.reviews.push(r); touch('reviews'); commit();
          return { status: 'pending', message: '글을 자동으로 확인하지 못해 병원에서 직접 확인한 뒤 처리해 드릴게요.', review: r };
        }
        var rv = f.review;
        r.title = rv.title; r.author = rv.author; r.mbId = rv.mbId; r.clinic = rv.clinic; r.postDate = rv.date; r.chars = rv.chars; r.photos = rv.photos; r.demo = !!f.demo;
        var clinicOk = s.ddmClinicNames.some(function (n) { return (rv.clinic || '').indexOf(n) >= 0; });
        if (!clinicOk) {
          r.status = 'rejected'; r.reason = '병원명이 ' + s.clinicName + '이(가) 아님 (' + (rv.clinic || '없음') + ')';
          db.reviews.push(r); touch('reviews'); commit();
          return { status: 'rejected', message: s.clinicName + ' 후기로 등록된 글이 아니에요. 글쓰기에서 병원을 ' + s.clinicName + '(으)로 선택했는지 확인해 주세요.', review: r };
        }
        var problems = [];
        var authorOk = p.ddmMbId ? rv.mbId === p.ddmMbId : (p.ddmNick ? rv.author === p.ddmNick : false);
        if (!authorOk) problems.push(p.ddmNick ? '작성자 닉네임(' + rv.author + ')이 등록된 닉네임(' + p.ddmNick + ')과 달라요' : '등록된 대다모 닉네임이 없어요');
        if (rv.date && rv.date.slice(0, 10) < p.surgeryDate) problems.push('수술일보다 먼저 쓴 글이에요');
        if (rv.chars < s.reviewMinChars) problems.push('본문이 ' + s.reviewMinChars + '자보다 짧아요 (' + rv.chars + '자)');
        if (problems.length) {
          r.reason = problems.join(' / ');
          db.reviews.push(r); touch('reviews'); commit();
          return { status: 'pending', message: '확인이 필요한 부분이 있어 병원에서 검토 후 처리해 드릴게요: ' + r.reason, review: r };
        }
        r.status = 'verified'; r.verifiedAt = nowIso(); r.verifiedBy = 'auto';
        db.reviews.push(r); touch('reviews');
        var m = settleReview(p, r);
        commit();
        return { status: 'verified', message: '후기 인증이 완료됐어요. ' + m, review: r };
      },

      createConsult: function (ctx, data) {
        var p = needPatient(ctx);
        var text = String(data.text || '').trim();
        if (text.length < 5) err('궁금한 점을 조금 더 자세히 적어 주세요');
        var imgs = (data.images || []).slice(0, 4).map(function (d) { return storeImg(p.id, 'consult', d); });
        var c = { id: uid('c'), pid: p.id, category: data.category || '기타', text: text.slice(0, 2000), images: imgs, at: nowIso(), status: 'waiting', answer: null, readAt: '' };
        db.consults.push(c); touch('consults'); commit();
        return c;
      },
      markConsultRead: function (ctx, cid) {
        var p = needPatient(ctx);
        var c = find(db.consults, function (x) { return x.id === cid && x.pid === p.id; });
        if (c && c.answer && !c.readAt) { c.readAt = nowIso(); touch('consults'); commit(); }
        return true;
      },

      getImage: function (ctx, ref) {
        var im = find(db.images, function (x) { return x.id === ref; });
        if (!im) err('사진을 찾을 수 없어요');
        if (!ctx || (ctx.role !== 'admin' && !(ctx.role === 'patient' && ctx.pid === im.pid))) err('볼 수 없는 사진이에요');
        return env.loadImage(im.store);
      },

      /* ===== 병원(관리자) ===== */
      adminDashboard: function (ctx) {
        needAdmin(ctx);
        var t = today(), visitsDue = [], visitsMissed = [], pledgeAlerts = [], pendingReviews = [], removed = [];
        var uninvited = [];
        db.patients.forEach(function (p) {
          if (p.archived) return;
          if (p.invited === false) { if (diffDays(p.surgeryDate, t) <= 30) uninvited.push({ pid: p.id, name: p.name, surgeryDate: p.surgeryDate }); }
          plan(p).forEach(function (m) {
            if (m.status === 'open' || (m.status === 'upcoming' && m.dday <= 7)) visitsDue.push({ pid: p.id, name: p.name, label: m.label, due: m.due, dday: m.dday, status: m.status });
            if (m.status === 'missed' && diffDays(m.end, t) <= 60) visitsMissed.push({ pid: p.id, name: p.name, label: m.label, due: m.due, end: m.end });
          });
          db.pledges.forEach(function (pg) {
            if (pg.pid !== p.id || pg.cancelled) return;
            pledgeView(pg).items.forEach(function (it) {
              if (it.status === 'overdue' || it.status === 'soon') pledgeAlerts.push({ pid: p.id, name: p.name, label: it.label, due: it.due, dday: it.dday, status: it.status, amount: pg.amount });
            });
          });
        });
        db.reviews.forEach(function (r) {
          var p = find(db.patients, function (x) { return x.id === r.pid; }); if (!p) return;
          if (r.status === 'pending') pendingReviews.push({ id: r.id, pid: p.id, name: p.name, url: r.url, reason: r.reason, at: r.at, title: r.title || '' });
          if (r.status === 'removed') removed.push({ id: r.id, pid: p.id, name: p.name, url: r.url, at: r.removedAt || r.at, title: r.title || '' });
        });
        var waiting = db.consults.filter(function (c) { return c.status === 'waiting'; }).map(function (c) {
          var p = find(db.patients, function (x) { return x.id === c.pid; });
          return { id: c.id, pid: c.pid, name: p ? p.name : '?', category: c.category, text: c.text, at: c.at, images: c.images.length };
        }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
        visitsDue.sort(function (a, b) { return a.due < b.due ? -1 : 1; });
        pledgeAlerts.sort(function (a, b) { return a.due < b.due ? -1 : 1; });
        return { today: t, visitsDue: visitsDue, visitsMissed: visitsMissed, pledgeAlerts: pledgeAlerts, pendingReviews: pendingReviews,
          removedReviews: removed, waitingConsults: waiting, uninvited: uninvited.sort(function (a, b) { return a.surgeryDate < b.surgeryDate ? 1 : -1; }), uninvitedTotal: db.patients.filter(function (p) { return p.invited === false && !p.archived; }).length, patientCount: db.patients.filter(function (p) { return !p.archived; }).length };
      },

      listPatients: function (ctx, q) {
        needAdmin(ctx);
        q = String(q || '').trim(); var qd = digits(q);
        return db.patients.filter(function (p) {
          if (p.archived) return false;
          if (!q) return true;
          if (q === '초대전') return p.invited === false;
          return p.name.indexOf(q) >= 0 || (qd.length >= 3 && digits(p.phone).indexOf(qd) >= 0) || (p.ddmNick || '').indexOf(q) >= 0;
        }).map(function (p) {
          var pl = plan(p), next = find(pl, function (m) { return m.status !== 'done'; });
          var pv = db.pledges.filter(function (x) { return x.pid === p.id && !x.cancelled; }).map(pledgeView);
          return { id: p.id, name: p.name, phoneTail: digits(p.phone).slice(-4), surgeryDate: p.surgeryDate, grafts: p.grafts, doctor: p.doctor,
            dplus: diffDays(p.surgeryDate, today()), done: pl.filter(function (m) { return m.status === 'done'; }).length,
            next: next ? { label: next.label, due: next.due, status: next.status } : null,
            pledge: pv.length ? (pv.some(function (x) { return x.status === 'overdue'; }) ? 'overdue' : (pv.every(function (x) { return x.status === 'fulfilled'; }) ? 'fulfilled' : 'active')) : '',
            points: balance(p.id), waiting: db.consults.filter(function (c) { return c.pid === p.id && c.status === 'waiting'; }).length,
            invited: p.invited !== false, source: p.source || '', paletteId: p.paletteId || '' };
        }).sort(function (a, b) { return a.surgeryDate < b.surgeryDate ? 1 : -1; });
      },

      getPatient: function (ctx, pid) { needAdmin(ctx); var b = bundle(pid); commit(); return b; },

      savePatient: function (ctx, data) {
        needAdmin(ctx);
        if (!data.name || !digits(data.phone) || !/^\d{4}-\d{2}-\d{2}$/.test(data.surgeryDate || '')) err('이름, 휴대폰 번호, 수술일은 꼭 입력해 주세요');
        var ph = digits(data.phone);
        var same = find(db.patients, function (x) { return digits(x.phone) === ph && x.id !== data.id && !x.archived; });
        if (same) err('같은 번호로 등록된 고객이 있어요 (' + same.name + ')');
        var p, code = null;
        if (data.id) p = getP(data.id);
        else {
          code = String(Math.floor(100000 + Math.random() * 900000));
          p = { id: uid('p'), codeHash: env.hash(code), createdAt: nowIso(), meds: clone(S().defaultMeds), ddmNick: '', ddmMbId: '', invited: true };
          db.patients.push(p);
        }
        ['name', 'phone', 'birth', 'surgeryDate', 'grafts', 'method', 'area', 'doctor', 'memo', 'chartNo'].forEach(function (k) { if (data[k] !== undefined) p[k] = data[k]; });
        if (data.ddmNick !== undefined && data.ddmNick !== p.ddmNick) { p.ddmNick = data.ddmNick; p.ddmMbId = ''; }
        touch('patients'); commit();
        return { id: p.id, code: code };
      },
      resetCode: function (ctx, pid) {
        needAdmin(ctx); var p = getP(pid);
        var code = String(Math.floor(100000 + Math.random() * 900000));
        p.codeHash = env.hash(code); p.invited = true; touch('patients');
        db.sessions = db.sessions.filter(function (s) { return s.pid !== pid; }); touch('sessions');
        commit(); return { code: code };
      },

      markVisit: function (ctx, pid, key, date, note) {
        needAdmin(ctx); getP(pid);
        if (find(db.visits, function (x) { return x.pid === pid && x.key === key; })) err('이미 내원 체크된 회차예요');
        if (!find(MILESTONES, function (x) { return x.key === key; })) err('회차 정보가 없어요');
        doMarkVisit(pid, key, date || today(), note || '', ctx.staff || '', true);
        commit(); return bundle(pid);
      },
      unmarkVisit: function (ctx, pid, key) {
        needAdmin(ctx);
        var v = find(db.visits, function (x) { return x.pid === pid && x.key === key; }); if (!v) err('체크된 기록이 없어요');
        var wasAll = db.visits.filter(function (x) { return x.pid === pid; }).length === MILESTONES.length;
        db.visits = db.visits.filter(function (x) { return x !== v; }); touch('visits');
        var given = db.points.filter(function (x) { return x.pid === pid && x.ref === key; }).reduce(function (a, x) { return a + x.amount; }, 0);
        if (given) addPoints(pid, -given, '내원 체크 취소', key);
        if (wasAll) { var b = db.points.filter(function (x) { return x.pid === pid && x.ref === 'bonus'; }).reduce(function (a, x) { return a + x.amount; }, 0); if (b) addPoints(pid, -b, '완주 보너스 취소', 'bonus'); }
        commit(); return bundle(pid);
      },

      addPhoto: function (ctx, pid, data) {
        needAdmin(ctx); getP(pid);
        if (!data.dataUrl) err('사진을 선택해 주세요');
        var ref = storeImg(pid, 'photo', data.dataUrl);
        var ph = { id: uid('ph'), pid: pid, ref: ref, date: data.date || today(), stage: data.stage || 'pre', angle: data.angle || '정면', note: data.note || '', at: nowIso() };
        db.photos.push(ph); touch('photos'); commit(); return ph;
      },
      deletePhoto: function (ctx, photoId) {
        needAdmin(ctx);
        db.photos = db.photos.filter(function (x) { return x.id !== photoId; }); touch('photos'); commit(); return true;
      },

      setPledge: function (ctx, pid, data) {
        needAdmin(ctx); getP(pid);
        var items = (data.items || []).filter(function (x) { return x.label && x.due; });
        if (!items.length) err('후기 항목을 하나 이상 넣어 주세요');
        var pg = { id: uid('pg'), pid: pid, amount: +data.amount || 0, terms: data.terms || S().pledgeTerms, createdAt: nowIso(), by: ctx.staff || '',
          items: items.map(function (x) { return { id: uid('pi'), label: x.label, from: x.from || '', due: x.due, status: 'pending' }; }) };
        db.pledges.push(pg); touch('pledges');
        // 이미 인증된(약정 미연결, 포인트 미적립) 후기가 있으면 연결하지 않음: 약정 이후 작성분만 인정
        commit(); return pledgeView(pg);
      },
      cancelPledge: function (ctx, pledgeId) {
        needAdmin(ctx);
        var pg = find(db.pledges, function (x) { return x.id === pledgeId; }); if (!pg) err('약정을 찾을 수 없어요');
        pg.cancelled = true; touch('pledges'); commit(); return true;
      },

      adjustPoints: function (ctx, pid, amount, reason) {
        needAdmin(ctx); getP(pid); amount = Math.round(+amount);
        if (!amount) err('포인트를 입력해 주세요');
        if (amount < 0 && balance(pid) + amount < 0) err('잔여 포인트보다 많이 차감할 수 없어요');
        addPoints(pid, amount, reason || (amount < 0 ? '포인트 사용' : '포인트 지급'), 'manual:' + (ctx.staff || ''));
        commit(); return { balance: balance(pid) };
      },

      reviewDecision: function (ctx, rid, approve, note) {
        needAdmin(ctx);
        var r = find(db.reviews, function (x) { return x.id === rid; }); if (!r) err('후기를 찾을 수 없어요');
        var p = getP(r.pid), msg = '';
        if (approve) { r.status = 'verified'; r.verifiedAt = nowIso(); r.verifiedBy = ctx.staff || 'staff'; touch('reviews'); msg = settleReview(p, r); notify(p.id, '대다모 후기 인증이 완료됐어요', msg || '병원 확인이 끝났어요.', '#/benefits', 'rv:' + r.id); }
        else { r.status = 'rejected'; r.reason = note || r.reason; touch('reviews'); notify(p.id, '대다모 후기를 확인했어요', '인증되지 않았어요. 사유를 앱에서 확인해 주세요.', '#/benefits', 'rvx:' + r.id); }
        commit(); return { message: msg, review: r };
      },

      recheckReviews: function (ctx, pid) {
        needAdmin(ctx);
        var n = 0, gone = [];
        db.reviews.forEach(function (r) {
          if (r.status !== 'verified' || (pid && r.pid !== pid)) return;
          var f = env.fetchReview(r.url, getP(r.pid), true); n++;
          if (f && f.gone) {
            r.status = 'removed'; r.removedAt = nowIso(); touch('reviews');
            db.pledges.forEach(function (pg) { pg.items.forEach(function (it) { if (it.reviewId === r.id) { it.status = 'pending'; it.reviewId = ''; touch('pledges'); } }); });
            gone.push(r.url);
          }
        });
        commit(); return { checked: n, removed: gone };
      },

      answerConsult: function (ctx, cid, data) {
        needAdmin(ctx);
        var c = find(db.consults, function (x) { return x.id === cid; }); if (!c) err('상담 글을 찾을 수 없어요');
        if (!String(data.text || '').trim()) err('답변을 입력해 주세요');
        c.answer = { text: String(data.text).trim(), doctor: data.doctor || '', at: nowIso(), by: ctx.staff || '' };
        c.status = 'answered'; c.readAt = ''; touch('consults');
        notify(c.pid, (c.answer.doctor || '원장님') + ' 답변이 도착했어요', String(c.answer.text).slice(0, 60), '#/consult/' + c.id, 'ans:' + c.id + ':' + c.answer.at);
        commit(); return c;
      },
      listConsults: function (ctx, status) {
        needAdmin(ctx);
        return db.consults.filter(function (c) { return !status || c.status === status; }).map(function (c) {
          var p = find(db.patients, function (x) { return x.id === c.pid; });
          var o = clone(c); o.name = p ? p.name : '?'; o.dplus = p ? diffDays(p.surgeryDate, c.at.slice(0, 10)) : null; return o;
        }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
      },

      /* ===== 동의 / 알림 ===== */
      saveConsent: function (ctx, data) {
        var p = needPatient(ctx);
        p.consent = { version: String((data && data.version) || '1'), at: nowIso(), push: !!(data && data.push) }; touch('patients'); commit();
        return p.consent;
      },
      savePushSub: function (ctx, sub, pr) {
        var p = needPatient(ctx);
        if (!sub || !sub.endpoint || !/^https:\/\//.test(sub.endpoint)) err('알림 구독 정보가 올바르지 않아요');
        db.pushsubs = db.pushsubs.filter(function (s) { return s.endpoint !== sub.endpoint; });
        db.pushsubs.push({ id: uid('ps'), pid: p.id, endpoint: sub.endpoint, at: nowIso(), ua: String((pr && pr.ua) || '').slice(0, 80) }); touch('pushsubs');
        commit(); return { ok: true, count: db.pushsubs.filter(function (x) { return x.pid === p.id; }).length };
      },
      removePushSub: function (ctx, endpoint) {
        var p = needPatient(ctx);
        db.pushsubs = db.pushsubs.filter(function (s) { return !(s.pid === p.id && (!endpoint || s.endpoint === endpoint)); }); touch('pushsubs'); commit(); return true;
      },
      setNotifyPrefs: function (ctx, pr) {
        var p = needPatient(ctx), cur = prefs(p);
        p.notify = { followup: pr.followup !== undefined ? !!pr.followup : cur.followup, review: pr.review !== undefined ? !!pr.review : cur.review,
          medTime: pr.medTime !== undefined ? (/^\d{2}:00$/.test(pr.medTime) ? pr.medTime : '') : cur.medTime };
        touch('patients'); commit(); return p.notify;
      },
      getNotices: function (ctx) {
        var p = needPatient(ctx);
        var list = db.notices.filter(function (n) { return n.pid === p.id && !n.delivered; }).slice(-3);
        if (list.length) { list.forEach(function (n) { n.delivered = true; n.deliveredAt = nowIso(); }); touch('notices'); commit(); }
        return list.map(function (n) { return { id: n.id, title: n.title, body: n.body, url: n.url }; });
      },
      testPush: function (ctx) {
        var p = needPatient(ctx);
        if (!hasPush(p.id)) err('이 기기에서 알림을 먼저 켜 주세요');
        notify(p.id, '자라다 모발일기 알림 테스트', '알림이 잘 도착했어요. 팔로업 일정과 원장님 답변을 이렇게 알려드릴게요.', '#/home', 'test:' + Date.now());
        commit(); return true;
      },
      /* 매시간 실행: 10시에는 팔로업·후기 기한 알림, 매시간 복약 알림 */
      runScheduledNotices: function (ctx, hour) {
        needAdmin(ctx);
        var t = today(), sent = { followup: 0, review: 0, med: 0 }, hh = (hour < 10 ? '0' : '') + hour + ':00';
        db.patients.forEach(function (p) {
          if (p.archived || p.invited === false || !hasPush(p.id)) return;
          var pr = prefs(p);
          if (hour === 10 && pr.followup) {
            plan(p).forEach(function (m) {
              if (m.status === 'done') return;
              var ap = (p.appts || []).filter(function (a) { return a.key === m.key; })[0];
              if (ap && ap.date === addDays(t, 1)) { if (notify(p.id, '내일 ' + m.label + ' 팔로업 예약이 있어요', ap.date.slice(5).replace('-', '/') + ' ' + (ap.time || '') + ' 자라다의원에서 만나요.', '#/followup', 'appt1:' + m.key + ':' + ap.date)) sent.followup++; return; }
              if (!ap && m.dday === 7) { if (notify(p.id, '일주일 뒤 ' + m.label + ' 팔로업이에요', '경과 확인과 사진 촬영을 위해 예약해 주세요.', '#/followup', 'fu7:' + m.key)) sent.followup++; }
              else if (!ap && m.start === t) { if (notify(p.id, '지금 ' + m.label + ' 내원 시기예요', '권장 기간 안에 방문해 주세요. 내원하면 스탬프와 포인트를 드려요.', '#/followup', 'fuopen:' + m.key)) sent.followup++; }
            });
          }
          if (hour === 10 && pr.review) {
            db.pledges.forEach(function (pg) {
              if (pg.pid !== p.id || pg.cancelled) return;
              pg.items.forEach(function (it) {
                if (it.status === 'done') return;
                var dd = diffDays(t, it.due);
                if (dd === 7 || dd === 1) { if (notify(p.id, '후기 미션 기한이 ' + dd + '일 남았어요', it.label + ' · 대다모에 작성 후 앱에서 링크로 인증해 주세요.', '#/benefits', 'pl' + dd + ':' + it.id)) sent.review++; }
                else if (dd === -1) { if (notify(p.id, '후기 미션 기한이 지났어요', it.label + ' · 작성하셨다면 앱에서 링크로 인증해 주세요.', '#/benefits', 'plover:' + it.id)) sent.review++; }
              });
            });
          }
          if (pr.medTime === hh && (p.meds || []).length) {
            var l = find(db.medlogs, function (x) { return x.pid === p.id && x.date === t; }), tk = l ? l.taken : {};
            var left = p.meds.filter(function (m) { return !tk[m.id]; });
            if (left.length && notify(p.id, '오늘의 관리 시간이에요', left.map(function (m) { return m.name; }).join(', ') + ' 체크를 잊지 마세요.', '#/home', 'med:' + t)) sent.med++;
          }
        });
        commit(); return sent;
      },

      /* 닥터팔레트 읽기 전용 연동 결과 반영 (고객 upsert, 예약 표시, 내원 자동 체크) */
      syncPalette: function (ctx, records, opts) {
        needAdmin(ctx); opts = opts || {};
        var out = { created: 0, updated: 0, visitsMarked: 0, pointsVisits: 0, skipped: 0, createdNames: [] }, t = today();
        (records || []).forEach(function (r) {
          if (!r || !r.paletteId || !r.surgeryDate) { out.skipped++; return; }
          var ph = digits(r.phone);
          var p = find(db.patients, function (x) { return x.paletteId === r.paletteId; }) || (ph ? find(db.patients, function (x) { return !x.paletteId && digits(x.phone) === ph && !x.archived; }) : null);
          if (!p) {
            if (!opts.create || (opts.since && r.surgeryDate < opts.since)) { out.skipped++; return; }
            p = { id: uid('p'), codeHash: env.hash(uid('nocode')), createdAt: nowIso(), meds: clone(S().defaultMeds), ddmNick: '', ddmMbId: '', invited: false, source: 'palette',
              name: r.name, phone: r.phone, surgeryDate: r.surgeryDate, grafts: r.grafts || 0, method: r.method || '비절개', area: r.area || '', doctor: r.doctor || '', memo: '' };
            db.patients.push(p); out.created++; out.createdNames.push(r.name);
          } else out.updated++;
          p.paletteId = r.paletteId;
          if (r.surgeryDate !== p.surgeryDate && r.surgeryDate > (p.surgeryDate || '')) p.surgeryDate = r.surgeryDate;
          ['grafts', 'area', 'doctor'].forEach(function (k) { if (!p[k] && r[k]) p[k] = r[k]; });
          if (!p.phone && r.phone) p.phone = r.phone;
          p.appts = (r.appts || []).filter(function (a) { return a.date >= t; }).slice(0, 10);
          p.syncedAt = nowIso();
          var since = (p.createdAt || nowIso()).slice(0, 10);
          (r.visits || []).forEach(function (v) {
            if (!find(MILESTONES, function (x) { return x.key === v.key; })) return;
            if (v.date < p.surgeryDate) return;
            if (find(db.visits, function (x) { return x.pid === p.id && x.key === v.key; })) return;
            var give = v.date >= since;
            doMarkVisit(p.id, v.key, v.date, v.note || '', '닥터팔레트 자동', give);
            out.visitsMarked++; if (give) out.pointsVisits++;
          });
        });
        touch('patients'); commit();
        return out;
      },

      getSettings: function (ctx) { needAdmin(ctx); return S(); },
      saveSettings: function (ctx, data) {
        needAdmin(ctx); var s = S();
        ['visitPoints', 'allVisitBonus', 'reviewPoints', 'reviewMinChars', 'reviewMinGapDays', 'reviewMaxRewarded', 'pledgeEarnsPoints', 'pledgeTerms', 'doctors', 'ddmClinicNames', 'consultCategories']
          .forEach(function (k) { if (data[k] !== undefined) s[k] = data[k]; });
        touch('settings'); commit(); return s;
      }
    };

    function storeImg(pid, kind, dataUrl) {
      var im = { id: uid('im'), pid: pid, kind: kind, store: env.storeImage(dataUrl, pid, kind), at: nowIso() };
      db.images.push(im); touch('images'); return im.id;
    }

    return api;
  }

  return { createCore: createCore, MILESTONES: MILESTONES, ANGLES: ANGLES, DEFAULT_SETTINGS: DEFAULT_SETTINGS, parseDdmHtml: parseDdmHtml,
    normalizeDdmUrl: normalizeDdmUrl, util: { ymd: ymd, addDays: addDays, addMonths: addMonths, diffDays: diffDays, milestoneDate: milestoneDate, uid: uid, digits: digits } };
})();
if (typeof module !== 'undefined') module.exports = JaradaCore;
