/*
 * 데이터 연결 계층
 * - config.js 의 API_URL 이 비어 있으면: 체험 모드 (이 기기 브라우저에만 저장, 샘플 데이터)
 * - API_URL 이 있으면: Google Apps Script 백엔드와 통신 (실서비스)
 */
(function () {
  var C = JaradaCore, U = C.util;
  var CFG = window.APP_CONFIG || {};
  var TOKEN_KEY = 'jhd_token', DB_KEY = 'jhd_demo_db_v1';
  // 서비스워커가 푸시를 받을 때 알림 내용을 가져올 수 있도록 로그인 토큰을 캐시에 복사
  function authCache(token) {
    if (!('caches' in window)) return;
    var key = new URL('auth-token', location.href.split('#')[0]).href;
    caches.open('jhd-auth').then(function (c) { return token ? c.put(key, new Response(token)) : c.delete(key); }).catch(function () {});
  }
  window.JHDAuthCache = authCache;
  try { authCache(localStorage.getItem(TOKEN_KEY) || ''); } catch (e) {}

  /* ---------- 체험용 샘플 사진 (실제 환자 사진 아님) ---------- */
  function demoPhoto(stage, angle) {
    var dens = { pre: 0.15, d14: 0.55, m3: 0.2, m6: 0.5, m9: 0.72, m12: 0.88 }[stage] || 0.4;
    var labels = { pre: '수술 전', d14: '14일차', m3: '3개월차', m6: '6개월차', m9: '9개월차', m12: '12개월차' };
    var seed = 7, rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    var top = angle === '정수리';
    var dots = '', n = Math.round(520 * dens);
    for (var i = 0; i < n; i++) {
      var a = rnd() * Math.PI * (top ? 2 : 1) + (top ? 0 : Math.PI), r = Math.sqrt(rnd());
      var cx = 200 + Math.cos(a) * 118 * r, cy = (top ? 200 : 168) + Math.sin(a) * (top ? 118 : 96) * r;
      if (!top && cy > 168) continue;
      dots += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (2.2 + rnd() * 1.6).toFixed(1) + '" fill="#3a2a20" opacity="' + (0.55 + rnd() * 0.45).toFixed(2) + '"/>';
    }
    var head = top
      ? '<ellipse cx="200" cy="200" rx="135" ry="140" fill="#e9c6a8"/>'
      : '<ellipse cx="200" cy="215" rx="125" ry="150" fill="#e9c6a8"/><rect x="150" y="330" width="100" height="70" fill="#e1b999"/>';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#d9d4ca"/>' + head + dots +
      '<rect x="0" y="352" width="400" height="48" fill="rgba(0,0,0,.45)"/><text x="16" y="383" font-family="sans-serif" font-size="20" fill="#fff">' +
      labels[stage] + ' · ' + angle + ' (샘플)</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function fnv(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16); }

  function seed() {
    var t = U.ymd(new Date()), db = { settings: JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS)) };
    ['patients', 'visits', 'photos', 'images', 'pledges', 'reviews', 'points', 'consults', 'medlogs', 'sessions', 'alerts'].forEach(function (k) { db[k] = []; });
    var meds = JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS.defaultMeds));
    function P(id, name, phone, code, ago, extra) {
      var p = Object.assign({ id: id, name: name, phone: phone, codeHash: fnv(code), surgeryDate: U.addDays(t, -ago), grafts: 3000, method: '비절개', area: '헤어라인·M자',
        doctor: '류정규 원장', meds: JSON.parse(JSON.stringify(meds)), ddmNick: '', ddmMbId: '', createdAt: new Date().toISOString(), chartNo: '' }, extra || {});
      db.patients.push(p); return p;
    }
    var a = P('p_demo1', '김민준', '010-1234-5678', '123456', 101, { grafts: 3200, ddmNick: '민준이머리', ddmMbId: 'demoMB1', bestStreak: 41 });
    var b = P('p_demo2', '박지훈', '010-2222-3333', '222333', 19, { grafts: 2500, area: '정수리', doctor: '최윤앙 원장' });
    var c = P('p_demo3', '한지성', '010-7777-8888', '777888', 70, { grafts: 4000, area: '헤어라인', ddmNick: '지성탈출' });
    var iso = function (d) { return new Date(U.addDays(t, -d) + 'T10:00:00').toISOString(); };
    function img(pid, store) { var id = 'im_' + Math.random().toString(36).slice(2, 9); db.images.push({ id: id, pid: pid, kind: 'photo', store: store }); return id; }
    function photo(p, stage, angle, date) { db.photos.push({ id: 'ph_' + Math.random().toString(36).slice(2, 9), pid: p.id, ref: img(p.id, 'demo:' + stage + ':' + angle), date: date, stage: stage, angle: angle, note: '', at: date }); }
    // 김민준: 수술 101일차, 14일·3개월 내원 완료
    ['정면', '정수리'].forEach(function (g) { photo(a, 'pre', g, a.surgeryDate); });
    db.visits.push({ id: 'v1', pid: a.id, key: 'd14', date: U.addDays(a.surgeryDate, 14), note: '생착 양호', by: '상담실', at: iso(87) });
    db.visits.push({ id: 'v2', pid: a.id, key: 'm3', date: U.addDays(a.surgeryDate, 92), note: '', by: '상담실', at: iso(9) });
    ['정면', '정수리'].forEach(function (g) { photo(a, 'd14', g, U.addDays(a.surgeryDate, 14)); photo(a, 'm3', g, U.addDays(a.surgeryDate, 92)); });
    db.points.push({ id: 'pt1', pid: a.id, amount: 3000, reason: '14일차 팔로업 내원', ref: 'd14', at: iso(87) });
    db.points.push({ id: 'pt2', pid: a.id, amount: 5000, reason: '3개월차 팔로업 내원', ref: 'm3', at: iso(9) });
    db.points.push({ id: 'pt3', pid: a.id, amount: 20000, reason: '대다모 포토후기 인증', ref: 'rv2', at: iso(8) });
    db.points.push({ id: 'pt4', pid: a.id, amount: -10000, reason: '포인트 사용 (두피 스케일링)', ref: 'manual', at: iso(5) });
    db.pledges.push({ id: 'pg1', pid: a.id, amount: 300000, terms: C.DEFAULT_SETTINGS.pledgeTerms, createdAt: iso(102), signedName: '김민준', signedAt: iso(102),
      items: [{ id: 'pi1', label: '2주차 경과 후기', from: U.addDays(a.surgeryDate, 10), due: U.addDays(a.surgeryDate, 30), status: 'done', reviewId: 'rv1' },
              { id: 'pi2', label: '6개월 경과 후기', from: U.addDays(U.addMonths(a.surgeryDate, 6), -14), due: U.addMonths(a.surgeryDate, 7), status: 'pending' }] });
    db.reviews.push({ id: 'rv1', pid: a.id, url: 'https://daedamo.com/graftafter/70001', at: iso(84), status: 'verified', title: '자라다의원 3200모 비절개 2주차 후기', author: '민준이머리', mbId: 'demoMB1', clinic: '자라다의원', postDate: iso(84), chars: 640, photos: 0, points: 0, pledgeItem: 'pi1', verifiedBy: 'auto' });
    db.reviews.push({ id: 'rv2', pid: a.id, url: 'https://daedamo.com/hospitalphoto/70002', at: iso(8), status: 'verified', title: '3개월차 암흑기 지나는 중 (사진)', author: '민준이머리', mbId: 'demoMB1', clinic: '자라다의원', postDate: iso(8), chars: 520, photos: 3, points: 20000, verifiedBy: 'auto' });
    db.consults.push({ id: 'c1', pid: a.id, category: '빠짐·탈락', text: '요즘 심은 부위 머리가 많이 빠지는 것 같은데 정상인가요?', images: [img(a.id, 'demo:m3:헤어라인')], at: iso(40), status: 'answered',
      answer: { text: '사진 확인했어요. 수술 후 1~3개월 사이에는 이식모가 일시적으로 빠지는 시기가 있어 지금 모습은 경과 중에 흔히 보이는 모습이에요. 두피에 붉은기나 통증이 심해지면 바로 연락 주세요. 3개월차 내원 때 같이 확인해 볼게요.', doctor: '류정규 원장', at: iso(39) }, readAt: iso(39) });
    for (var i = 1; i <= 100; i++) { if (i % 9 === 0) continue; var d = U.addDays(t, -i); db.medlogs.push({ id: a.id + '_' + d, pid: a.id, date: d, taken: { oral: true, topical: i % 4 !== 0 || i > 40 } }); }
    // 박지훈: 19일차, 14일 내원 아직, 약정 진행 중, 답변 대기 상담
    photo(b, 'pre', '정수리', b.surgeryDate);
    db.pledges.push({ id: 'pg2', pid: b.id, amount: 200000, terms: C.DEFAULT_SETTINGS.pledgeTerms, createdAt: iso(20), signedName: '', signedAt: '',
      items: [{ id: 'pi3', label: '2주차 경과 후기', from: U.addDays(b.surgeryDate, 10), due: U.addDays(b.surgeryDate, 30), status: 'pending' }, { id: 'pi4', label: '6개월 경과 후기', from: U.addDays(U.addMonths(b.surgeryDate, 6), -14), due: U.addMonths(b.surgeryDate, 7), status: 'pending' }] });
    db.consults.push({ id: 'c2', pid: b.id, category: '붉은기·가려움', text: '정수리 이식 부위가 가렵고 살짝 붉은데 괜찮을까요? 사진 첨부합니다.', images: [img(b.id, 'demo:d14:정수리')], at: iso(1), status: 'waiting', answer: null, readAt: '' });
    for (var j = 1; j <= 18; j++) { var d2 = U.addDays(t, -j); db.medlogs.push({ id: b.id + '_' + d2, pid: b.id, date: d2, taken: { oral: true, topical: j > 3 } }); }
    // 한지성: 70일차, 약정 기한 지남
    photo(c, 'pre', '정면', c.surgeryDate);
    db.visits.push({ id: 'v3', pid: c.id, key: 'd14', date: U.addDays(c.surgeryDate, 15), note: '', by: '상담실', at: iso(55) });
    db.points.push({ id: 'pt5', pid: c.id, amount: 3000, reason: '14일차 팔로업 내원', ref: 'd14', at: iso(55) });
    db.pledges.push({ id: 'pg3', pid: c.id, amount: 300000, terms: C.DEFAULT_SETTINGS.pledgeTerms, createdAt: iso(71), signedName: '한지성', signedAt: iso(71),
      items: [{ id: 'pi5', label: '2주차 경과 후기', from: U.addDays(c.surgeryDate, 10), due: U.addDays(c.surgeryDate, 30), status: 'pending' }] });
    return db;
  }

  /* ---------- 체험 모드 어댑터 ---------- */
  function LocalAdapter() {
    var db; try { db = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { db = null; }
    if (!db) { db = seed(); localStorage.setItem(DB_KEY, JSON.stringify(db)); }
    var core = C.createCore({
      db: db,
      now: function () { return Date.now(); },
      persist: function () {
        try { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
        catch (e) { alert('체험 모드 저장 공간이 가득 찼어요. 설정에서 체험 데이터를 초기화해 주세요.'); }
      },
      hash: fnv,
      checkAdmin: function (pin) { return pin === (CFG.DEMO_ADMIN_PIN || '0000'); },
      storeImage: function (dataUrl) { return dataUrl; },
      loadImage: function (store) { if (String(store).indexOf('demo:') === 0) { var s = store.split(':'); return demoPhoto(s[1], s[2]); } return store; },
      fetchReview: function (url, p, recheck) {
        // 체험 모드: 브라우저에서는 대다모 글을 직접 읽을 수 없어 형식만 확인하고 통과시킵니다. (실서비스는 서버가 실제 글을 확인)
        if (recheck) return { ok: true };
        var board = url.split('/')[3];
        return { ok: true, demo: true, review: { title: '[체험] 자라다의원 경과 후기', author: p.ddmNick || '대다모회원', mbId: p.ddmMbId || ('demo' + p.id),
          clinic: '자라다의원', date: new Date().toISOString(), chars: 480, photos: /photo/.test(board) ? 3 : 0 } };
      }
    });
    function ctx() { var t = localStorage.getItem(TOKEN_KEY); return t ? core.session(t) : null; }
    return new Proxy({ mode: 'demo' }, {
      get: function (o, name) {
        if (name in o) return o[name];
        if (name === 'resetDemo') return function () { localStorage.removeItem(DB_KEY); localStorage.removeItem(TOKEN_KEY); location.reload(); };
        return function () {
          var args = [].slice.call(arguments);
          return new Promise(function (res, rej) {
            setTimeout(function () {
              try {
                if (name === 'session') return res(ctx());
                var out = core[name].apply(null, [ctx()].concat(name === 'logout' ? [localStorage.getItem(TOKEN_KEY)] : args));
                if ((name === 'loginPatient' || name === 'loginAdmin') && out.token) localStorage.setItem(TOKEN_KEY, out.token);
                if (name === 'logout') localStorage.removeItem(TOKEN_KEY);
                res(JSON.parse(JSON.stringify(out === undefined ? null : out)));
              } catch (e) { rej(e); }
            }, 120);
          });
        };
      }
    });
  }

  /* ---------- 실서비스 어댑터 (Apps Script) ---------- */
  function RemoteAdapter(url) {
    function call(action, args) {
      var token = localStorage.getItem(TOKEN_KEY) || '';
      return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, args: args, token: token }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) { var e = new Error(j.error || '서버 오류'); e.code = j.code; if (j.code === 'AUTH') localStorage.removeItem(TOKEN_KEY); throw e; }
          if ((action === 'loginPatient' || action === 'loginAdmin') && j.data && j.data.token) { localStorage.setItem(TOKEN_KEY, j.data.token); authCache(j.data.role === 'patient' ? j.data.token : ''); }
          if (action === 'logout') { localStorage.removeItem(TOKEN_KEY); authCache(''); }
          return j.data;
        });
    }
    return new Proxy({ mode: 'live' }, {
      get: function (o, name) {
        if (name in o) return o[name];
        if (name === 'session') return function () { return localStorage.getItem(TOKEN_KEY) ? call('session', []) : Promise.resolve(null); };
        return function () { return call(name, [].slice.call(arguments)); };
      }
    });
  }

  window.API = CFG.API_URL ? RemoteAdapter(CFG.API_URL) : LocalAdapter();
})();
