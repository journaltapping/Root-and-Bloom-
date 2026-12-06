// netlify/functions/lib/auth.js
// Signed login tokens for Root & Bloom.
// A token is base64url(JSON payload) + "." + HMAC-SHA256 signature made with TOKEN_SECRET.
// Nobody can create or edit a token without TOKEN_SECRET, which lives only in Netlify's
// environment variables. Set TOKEN_SECRET to a long random string (40+ characters).
const crypto = require('crypto');

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, then log in again

function secret() {
  const s = process.env.TOKEN_SECRET;
  if (!s || s.length < 32) throw new Error('TOKEN_SECRET is missing or too short');
  return s;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signToken(payload) {
  const body = b64url(JSON.stringify({ ...payload, iat: Date.now() }));
  const sig = b64url(crypto.createHmac('sha256', secret()).update(body).digest());
  return body + '.' + sig;
}

// Returns the payload ({ email, name, isAdmin, iat }) or null if the token is fake, edited or expired.
function verifyToken(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    token = token.replace(/^Bearer\s+/i, '').trim();
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = b64url(crypto.createHmac('sha256', secret()).update(body).digest());
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
    if (!payload.email || !payload.iat || Date.now() - payload.iat > MAX_AGE_MS) return null;
    payload.email = String(payload.email).toLowerCase();
    return payload;
  } catch {
    return null;
  }
}

function getEmailFromToken(token) {
  const p = verifyToken(token);
  return p ? p.email : null;
}

function isAdminToken(token) {
  const p = verifyToken(token);
  return !!(p && p.isAdmin === true);
}

module.exports = { signToken, verifyToken, getEmailFromToken, isAdminToken };
