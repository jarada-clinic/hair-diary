/**
 * 자라다 모발일기 - Google Apps Script 백엔드
 *
 * 파일 구성 (Apps Script 편집기에 3개 파일)
 *   - Code.gs        : 이 파일 (API, 저장소, 대다모 확인)
 *   - Core.gs        : 프론트의 core.js 내용을 그대로 붙여넣기
 *   - appsscript.json: 함께 제공된 매니페스트
 *
 * 처음 한 번: 편집기에서 setup() 실행 → 권한 승인 → 스크립트 속성 ADMIN_PIN 변경 → 웹앱 배포
 * 데이터: 스프레드시트 'JARADA_모발일기_DB' (표마다 시트 1개, 한 행 = [id, JSON])
 * 사진  : 드라이브 폴더 'JARADA_모발일기_사진' (링크 공유 없음, 서버를 통해서만 열람)
 */

var PROPS = PropertiesService.getScriptProperties();
var TABLES = ['patients', 'visits', 'photos', 'images', 'pledges', 'reviews', 'points', 'consults', 'medlogs', 'sessions', 'alerts', 'notices', 'pushsubs'];
var READ_ONLY = { session: 1, getImage: 1, listPatients: 1, listConsults: 1, getSettings: 1 };

/* ---------- 최초 설정 ---------- */
function setup() {
  if (!PROPS.getProperty('DB_ID')) {
    var ss = SpreadsheetApp.create('JARADA_모발일기_DB');
    TABLES.concat(['settings']).forEach(function (t) { ss.insertSheet(t); });
    var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1'); if (def) ss.deleteSheet(def);
    PROPS.setProperty('DB_ID', ss.getId());
  }
  if (!PROPS.getProperty('PHOTO_FOLDER_ID')) {
    PROPS.setProperty('PHOTO_FOLDER_ID', DriveApp.createFolder('JARADA_모발일기_사진').getId());
  }
  if (!PROPS.getProperty('SALT')) PROPS.setProperty('SALT', Utilities.getUuid());
  if (!PROPS.getProperty('SYNC_KEY')) PROPS.setProperty('SYNC_KEY', Utilities.getUuid().replace(/-/g, ''));
  if (!PROPS.getProperty('ADMIN_PIN')) PROPS.setProperty('ADMIN_PIN', 'change-me-' + Math.floor(Math.random() * 1e6));
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyRecheck') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyRecheck').timeBased().everyDays(1).atHour(6).create();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'hourlyJobs') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('hourlyJobs').timeBased().everyHours(1).create();
  if (!PROPS.getProperty('VAPID_SUBJECT')) PROPS.setProperty('VAPID_SUBJECT', 'mailto:brand@jarada.kr');
  if (PROPS.getProperty('VAPID_PRIVATE')) Logger.log('푸시 키 확인: ' + (JaradaPush.publicFromPrivate(PROPS.getProperty('VAPID_PRIVATE')) === PROPS.getProperty('VAPID_PUBLIC') ? '정상' : '불일치'));
  Logger.log('DB: https://docs.google.com/spreadsheets/d/' + PROPS.getProperty('DB_ID'));
  Logger.log('사진 폴더: https://drive.google.com/drive/folders/' + PROPS.getProperty('PHOTO_FOLDER_ID'));
  Logger.log('직원 비밀번호(ADMIN_PIN)를 프로젝트 설정 > 스크립트 속성에서 꼭 바꾸세요. 현재: ' + PROPS.getProperty('ADMIN_PIN'));
}

/* ---------- 저장소: 표를 처음 쓸 때만 읽음 ---------- */
function openDb() {
  var ss = SpreadsheetApp.openById(PROPS.getProperty('DB_ID'));
  var cache = {}, db = {};
  function sheet(t) { return ss.getSheetByName(t) || ss.insertSheet(t); }
  TABLES.forEach(function (t) {
    Object.defineProperty(db, t, {
      enumerable: true,
      get: function () {
        if (!cache[t]) {
          var sh = sheet(t), n = sh.getLastRow();
          cache[t] = n ? sh.getRange(1, 1, n, 2).getValues().filter(function (r) { return r[1]; }).map(function (r) { return JSON.parse(r[1]); }) : [];
        }
        return cache[t];
      },
      set: function (v) { cache[t] = v; }
    });
  });
  Object.defineProperty(db, 'settings', {
    enumerable: true,
    get: function () {
      if (cache.settings === undefined) { var v = sheet('settings').getRange('A1').getValue(); cache.settings = v ? JSON.parse(v) : null; }
      return cache.settings;
    },
    set: function (v) { cache.settings = v; }
  });
  function persist(tables) {
    tables.forEach(function (t) {
      var sh = sheet(t);
      if (t === 'settings') { sh.getRange('A1').setValue(JSON.stringify(db.settings)); return; }
      if (t === 'sessions') { var today = JaradaCore.util.ymd(new Date()); db.sessions = db.sessions.filter(function (s) { return s.exp >= today; }); }
      var rows = db[t].map(function (o) { return [o.id || o.token || '', JSON.stringify(o)]; });
      sh.clearContents();
      if (rows.length) sh.getRange(1, 1, rows.length, 2).setValues(rows);
    });
  }
  return { db: db, persist: persist };
}

/* ---------- 환경 ---------- */
function makeCore() {
  var store = openDb();
  var folder = DriveApp.getFolderById(PROPS.getProperty('PHOTO_FOLDER_ID'));
  return JaradaCore.createCore({
    db: store.db,
    persist: store.persist,
    now: function () { return Date.now(); },
    hash: function (s) {
      var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, PROPS.getProperty('SALT') + ':' + s, Utilities.Charset.UTF_8);
      return Utilities.base64Encode(raw);
    },
    checkAdmin: function (pin) { return pin && pin === PROPS.getProperty('ADMIN_PIN'); },
    storeImage: function (dataUrl, pid, kind) {
      var m = String(dataUrl).match(/^data:(image\/[a-z+]+);base64,(.+)$/);
      if (!m) throw new Error('사진 형식이 올바르지 않아요');
      var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], kind + '_' + pid + '_' + Date.now() + '.jpg');
      return folder.createFile(blob).getId();
    },
    loadImage: function (id) {
      var b = DriveApp.getFileById(id).getBlob();
      return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
    },
    fetchReview: fetchDdmReview,
    sendPush: sendWebPush
  });
}

/* 대다모 글을 실제로 읽어 작성자·병원명·작성일·글자 수·사진 수 확인 */
function fetchDdmReview(url, patient, recheck) {
  var res;
  try {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'ko-KR' } });
  } catch (e) { return { ok: false, error: '대다모에 연결하지 못했어요' }; }
  var code = res.getResponseCode();
  if (code === 404 || code === 410) return { ok: false, gone: true, error: '삭제됐거나 없는 글이에요' };
  if (code !== 200) return { ok: false, error: '대다모 응답 오류 (' + code + ')' };
  var parsed = JaradaCore.parseDdmHtml(res.getContentText('UTF-8'));
  if (recheck) return parsed.ok ? { ok: true } : { ok: false, gone: false };
  return parsed;
}

/* 웹 푸시 발송 (내용 없는 푸시 + VAPID). 만료된 구독 endpoint 목록을 돌려준다 */
function sendWebPush(subs) {
  var priv = PROPS.getProperty('VAPID_PRIVATE'), pub = PROPS.getProperty('VAPID_PUBLIC');
  if (!priv || !pub || !subs.length) return [];
  var cache = CacheService.getScriptCache(), subj = PROPS.getProperty('VAPID_SUBJECT') || 'mailto:brand@jarada.kr';
  var reqs = subs.map(function (s) {
    var aud = s.endpoint.match(/^https:\/\/[^\/]+/)[0];
    var jwt = cache.get('vapid:' + aud);
    if (!jwt) { jwt = JaradaPush.vapidJwt(aud, subj, priv, Math.floor(Date.now() / 1000) + 12 * 3600); cache.put('vapid:' + aud, jwt, 11 * 3600); }
    return { url: s.endpoint, method: 'post', muteHttpExceptions: true, payload: '', headers: { TTL: '86400', Urgency: 'normal', Authorization: 'vapid t=' + jwt + ', k=' + pub } };
  });
  var dead = [];
  try {
    UrlFetchApp.fetchAll(reqs).forEach(function (r, i) {
      var code = r.getResponseCode();
      if (code === 404 || code === 410) dead.push(subs[i].endpoint);
      else if (code >= 300) console.warn('push ' + code + ' ' + r.getContentText().slice(0, 200));
    });
  } catch (e) { console.warn('push error ' + e); }
  return dead;
}

function hourlyJobs() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var hour = +Utilities.formatDate(new Date(), 'Asia/Seoul', 'H');
    makeCore().runScheduledNotices({ role: 'admin', staff: '자동 알림' }, hour);
  } finally { lock.releaseLock(); }
}

function dailyRecheck() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { makeCore().recheckReviews({ role: 'admin', staff: '자동 확인' }); } finally { lock.releaseLock(); }
}

/* ---------- 웹 API ---------- */
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, app: '자라다 모발일기 API' })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var out;
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var action = String(req.action || ''), args = req.args || [], token = req.token || '';
    if (!/^[a-zA-Z]+$/.test(action) || action === 'createCore') throw userErr('알 수 없는 요청이에요');
    if (!READ_ONLY[action]) lock.waitLock(20000);
    var core = makeCore();
    if (typeof core[action] !== 'function') throw userErr('알 수 없는 요청이에요');
    var ctx = token ? core.session(token) : null;
    // 닥터팔레트 자동 연동(루틴)은 직원 세션 대신 SYNC_KEY로 인증, syncPalette만 허용
    if (req.syncKey) {
      if (action !== 'syncPalette' || !PROPS.getProperty('SYNC_KEY') || req.syncKey !== PROPS.getProperty('SYNC_KEY')) throw userErr('연동 키가 맞지 않아요');
      ctx = { role: 'admin', staff: '닥터팔레트 연동' };
    }
    var data;
    if (action === 'session') data = ctx;
    else if (action === 'loginPatient' || action === 'loginAdmin') data = core[action].apply(null, [null].concat(args));
    else {
      if (!ctx) { out = { ok: false, code: 'AUTH', error: '다시 로그인해 주세요' }; return json(out); }
      data = action === 'logout' ? core.logout(ctx, token) : core[action].apply(null, [ctx].concat(args));
    }
    out = { ok: true, data: data === undefined ? null : data };
  } catch (err) {
    out = { ok: false, error: err && err.userFacing ? err.message : ('서버 오류: ' + (err && err.message ? err.message : err)) };
    if (!(err && err.userFacing)) console.error(err && err.stack ? err.stack : err);
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return json(out);
}

function userErr(m) { var e = new Error(m); e.userFacing = true; return e; }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
