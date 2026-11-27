/**
 * 자라다 모발일기 - 웹 푸시(VAPID) 서명 모듈
 * 순수 JS(BigInt)로 SHA-256, HMAC-SHA256, ECDSA P-256(RFC6979)을 구현해 VAPID JWT를 만든다.
 * 푸시는 내용 없이(빈 본문) 보내고, 서비스워커가 서버에서 알림 내용을 받아 표시한다.
 * Apps Script와 일반 JS 환경 모두에서 동작.
 */
var JaradaPush = (function () {
  var B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B4 = BigInt(4), B8 = BigInt(8), B255 = BigInt(255);
  /* ---------- 바이트/인코딩 ---------- */
  function utf8(str) {
    var out = [], s = unescape(encodeURIComponent(str));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function b64url(bytes) {
    var out = '', i;
    for (i = 0; i + 2 < bytes.length; i += 3) { var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]; out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63]; }
    var rem = bytes.length - i;
    if (rem === 1) { var a = bytes[i] << 16; out += B64[(a >> 18) & 63] + B64[(a >> 12) & 63]; }
    else if (rem === 2) { var b = (bytes[i] << 16) | (bytes[i + 1] << 8); out += B64[(b >> 18) & 63] + B64[(b >> 12) & 63] + B64[(b >> 6) & 63]; }
    return out;
  }
  function unb64url(s) {
    s = String(s).replace(/=+$/, ''); var out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i] === '+' ? 62 : s[i] === '/' ? 63 : B64.indexOf(s[i]); if (c < 0) continue;
      buf = (buf << 6) | c; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return out;
  }
  function toBig(bytes) { var x = B0; for (var i = 0; i < bytes.length; i++) x = (x << B8) | BigInt(bytes[i]); return x; }
  function fromBig(x, len) { var out = new Array(len); for (var i = len - 1; i >= 0; i--) { out[i] = Number(x & B255); x >>= B8; } return out; }

  /* ---------- SHA-256 / HMAC ---------- */
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(msg) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var m = msg.slice(), bitLen = msg.length * 8;
    m.push(0x80); while (m.length % 64 !== 56) m.push(0);
    for (var s = 7; s >= 0; s--) m.push(s >= 4 ? 0 : (bitLen >>> (s * 8)) & 255);
    var w = new Array(64);
    for (var off = 0; off < m.length; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = (m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = []; h.forEach(function (v) { out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); }); return out;
  }
  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    var k = key.slice(); while (k.length < 64) k.push(0);
    var ipad = k.map(function (b) { return b ^ 0x36; }), opad = k.map(function (b) { return b ^ 0x5c; });
    return sha256(opad.concat(sha256(ipad.concat(msg))));
  }

  /* ---------- P-256 ---------- */
  var P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  var N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  var G = { x: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), y: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'), z: B1 };
  function md(a, m) { var r = a % m; return r < B0 ? r + m : r; }
  function inv(a, m) { var lm = B1, hm = B0, low = md(a, m), high = m; while (low > B1) { var r = high / low; var nm = hm - lm * r, nw = high - low * r; hm = lm; lm = nm; high = low; low = nw; } return md(lm, m); }
  function dbl(p) {
    if (!p || p.y === B0) return null;
    var delta = md(p.z * p.z, P), gamma = md(p.y * p.y, P), beta = md(p.x * gamma, P);
    var alpha = md(B3 * (p.x - delta) * (p.x + delta), P);
    var x3 = md(alpha * alpha - B8 * beta, P);
    var z3 = md((p.y + p.z) * (p.y + p.z) - gamma - delta, P);
    var y3 = md(alpha * (B4 * beta - x3) - B8 * gamma * gamma, P);
    return { x: x3, y: y3, z: z3 };
  }
  function add(p, q) {
    if (!p) return q; if (!q) return p;
    var z1z1 = md(p.z * p.z, P), z2z2 = md(q.z * q.z, P);
    var u1 = md(p.x * z2z2, P), u2 = md(q.x * z1z1, P);
    var s1 = md(p.y * q.z * z2z2, P), s2 = md(q.y * p.z * z1z1, P);
    if (u1 === u2) return s1 === s2 ? dbl(p) : null;
    var h = md(u2 - u1, P), r = md(s2 - s1, P), hh = md(h * h, P), hhh = md(h * hh, P);
    var x3 = md(r * r - hhh - B2 * u1 * hh, P);
    var y3 = md(r * (u1 * hh - x3) - s1 * hhh, P);
    var z3 = md(h * p.z * q.z, P);
    return { x: x3, y: y3, z: z3 };
  }
  function mul(k, pt) {
    var r = null, bits = k.toString(2);
    for (var i = 0; i < bits.length; i++) { r = dbl(r); if (bits[i] === '1') r = add(r, pt); }
    return r;
  }
  function affine(p) { var zi = inv(p.z, P), zi2 = md(zi * zi, P); return { x: md(p.x * zi2, P), y: md(p.y * zi2 * zi, P) }; }

  function rfc6979k(d, h1) {
    var x = fromBig(d, 32), h = fromBig(md(toBig(h1), N), 32);
    var V = [], Kk = [], i; for (i = 0; i < 32; i++) { V.push(1); Kk.push(0); }
    Kk = hmac(Kk, V.concat([0], x, h)); V = hmac(Kk, V);
    Kk = hmac(Kk, V.concat([1], x, h)); V = hmac(Kk, V);
    while (true) {
      V = hmac(Kk, V); var k = toBig(V);
      if (k >= B1 && k < N) return k;
      Kk = hmac(Kk, V.concat([0])); V = hmac(Kk, V);
    }
  }
  function signES256(msgBytes, dBytes) {
    var d = toBig(dBytes), h = sha256(msgBytes), e = md(toBig(h), N);
    var k = rfc6979k(d, h);
    var R = affine(mul(k, G)), r = md(R.x, N);
    var s = md(inv(k, N) * (e + r * d), N);
    return fromBig(r, 32).concat(fromBig(s, 32));
  }
  function publicFromPrivate(dB64) { var Q = affine(mul(toBig(unb64url(dB64)), G)); return b64url([4].concat(fromBig(Q.x, 32), fromBig(Q.y, 32))); }

  /* VAPID JWT */
  function vapidJwt(audience, subject, privB64, expSec) {
    var head = b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    var body = b64url(utf8(JSON.stringify({ aud: audience, exp: expSec, sub: subject })));
    var input = head + '.' + body;
    return input + '.' + b64url(signES256(utf8(input), unb64url(privB64)));
  }

  return { vapidJwt: vapidJwt, publicFromPrivate: publicFromPrivate, sha256: sha256, hmac: hmac, b64url: b64url, unb64url: unb64url, utf8: utf8, signES256: signES256 };
})();
if (typeof module !== 'undefined') module.exports = JaradaPush;
