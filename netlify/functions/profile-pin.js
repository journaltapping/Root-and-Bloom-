// netlify/functions/profile-pin.js
// Manage adult AND child PINs on the user_profile_settings table.
// GET  → { adultPinSet, childPinSet, adultUpdatedAt, childUpdatedAt }
// POST { profile:'adult'|'child', action:'set',    pin:'1234' }              → set/replace PIN
// POST { profile:'adult'|'child', action:'remove' }                          → remove PIN
// POST { profile:'adult'|'child', action:'check',  pin:'1234' }              → verify PIN
// POST { action:'verify_password', password:'...' }                          → verify account password (for Forgot-PIN flow)

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;
const PIN_SALT     = process.env.PIN_SALT || 'jtm-default-salt-change-me';
const ADMIN_EMAIL  = process.env.ADMIN_EMAIL || 'michelle@journaltapping.co.uk';
const ADMIN_PASS   = process.env.ADMIN_PASSWORD;

function getEmailFromToken(token) {
  try {
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString());
    return decoded.email || null;
  } catch {
    try {
      const parts = token.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
        return payload.email || payload.sub || null;
      }
    } catch {}
    return null;
  }
}

function hashPin(pin) {
  return crypto.createHash('sha256').update(PIN_SALT + ':' + pin).digest('hex');
}

async function sb(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation,resolution=merge-duplicates',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return { ok: res.ok, data: JSON.parse(text) }; }
  catch { return { ok: res.ok, data: text }; }
}

// Verify the user's account password against either:
//   • the admin env-var password (if email matches ADMIN_EMAIL), OR
//   • the bcrypt password_hash on the members table
async function verifyAccountPassword(email, password) {
  if (!password) return false;
  const emailLower = (email || '').toLowerCase().trim();

  // Admin path — same logic as login.js
  if (emailLower === ADMIN_EMAIL.toLowerCase() && ADMIN_PASS && password === ADMIN_PASS) {
    return true;
  }

  // Member path — look up bcrypt hash
  try {
    const r = await sb('GET', `members?email=eq.${encodeURIComponent(emailLower)}&select=password_hash`);
    const row = r.ok && Array.isArray(r.data) && r.data[0];
    if (!row || !row.password_hash) return false;
    return await bcrypt.compare(password, row.password_hash);
  } catch {
    return false;
  }
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const token = (event.headers.authorization || '').replace('Bearer ', '');
  const email = getEmailFromToken(token);
  if (!email) return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorised' }) };

  if (event.httpMethod === 'GET') {
    const r = await sb('GET', `user_profile_settings?user_email=eq.${encodeURIComponent(email)}&select=adult_pin,child_pin,adult_pin_updated_at,child_pin_updated_at,updated_at`);
    const row = r.ok && Array.isArray(r.data) && r.data[0];
    const out = {
      adultPinSet: !!(row && row.adult_pin),
      childPinSet: !!(row && row.child_pin),
      adultUpdatedAt: row ? (row.adult_pin_updated_at || row.updated_at || null) : null,
      childUpdatedAt: row ? (row.child_pin_updated_at || null) : null,
      // back-compat with old client
      pinSet: !!(row && row.adult_pin),
      updatedAt: row ? (row.adult_pin_updated_at || row.updated_at || null) : null,
    };
    return { statusCode: 200, headers, body: JSON.stringify(out) };
  }

  if (event.httpMethod === 'POST') {
    const body = JSON.parse(event.body || '{}');
    const { action, pin } = body;

    // ─── verify_password (for Forgot-PIN flow) ───
    // Doesn't touch the profile column — just checks the account password.
    if (action === 'verify_password') {
      const ok = await verifyAccountPassword(email, body.password || '');
      return { statusCode: ok ? 200 : 401, headers, body: JSON.stringify({ ok }) };
    }

    // All other actions need a profile
    const profile = body.profile === 'child' ? 'child' : 'adult';
    const col    = profile === 'child' ? 'child_pin'            : 'adult_pin';
    const tsCol  = profile === 'child' ? 'child_pin_updated_at' : 'adult_pin_updated_at';
    const nowIso = new Date().toISOString();

    if (action === 'set') {
      if (!/^\d{4}$/.test(pin || '')) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'PIN must be 4 digits.' }) };
      }
      const payload = { user_email: email, updated_at: nowIso };
      payload[col]   = hashPin(pin);
      payload[tsCol] = nowIso;
      const r = await sb('POST', 'user_profile_settings', payload);
      if (!r.ok) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Could not save PIN' }) };
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    if (action === 'clear' || action === 'remove') {
      const patch = { updated_at: nowIso };
      patch[col]   = null;
      patch[tsCol] = nowIso;
      await sb('PATCH', `user_profile_settings?user_email=eq.${encodeURIComponent(email)}`, patch);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    if (action === 'check') {
      const r = await sb('GET', `user_profile_settings?user_email=eq.${encodeURIComponent(email)}&select=${col}`);
      const stored = r.ok && Array.isArray(r.data) && r.data[0] && r.data[0][col];
      if (!stored) return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) }; // no PIN = open
      const match = hashPin(pin || '') === stored;
      return { statusCode: match ? 200 : 401, headers, body: JSON.stringify({ ok: match }) };
    }
  }

  return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
};
