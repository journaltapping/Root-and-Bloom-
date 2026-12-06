// netlify/functions/wins.js
// Kids wins wall — submit, list, star, admin approve

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;
const MICHELLE_EMAIL = process.env.MICHELLE_EMAIL || 'michelle@thejournaltappingmethod.com';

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

async function sb(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) }; }
  catch { return { ok: res.ok, status: res.status, data: text }; }
}

// Basic content safety check
function isSafe(text) {
  const forbidden = ['address', 'phone', 'instagram', 'snapchat', 'tiktok', 'whatsapp',
    'meet me', 'my school', 'i live', 'my house', 'kill', 'hurt myself', 'hate myself'];
  const lower = text.toLowerCase();
  return !forbidden.some(w => lower.includes(w));
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const token = (event.headers.authorization || '').replace('Bearer ', '');
  const email = getEmailFromToken(token);
  if (!email) return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorised' }) };

  const method = event.httpMethod;
  const body = event.body ? JSON.parse(event.body) : {};
  const isMichelle = email === MICHELLE_EMAIL;

  // GET — list approved wins (or all for Michelle)
  if (method === 'GET') {
    const filter = isMichelle ? 'wins?order=created_at.desc' : 'wins?status=eq.approved&order=star_count.desc,created_at.desc';
    const result = await sb('GET', filter);
    return { statusCode: 200, headers, body: JSON.stringify(result.data) };
  }

  // POST — submit a win
  if (method === 'POST' && body.action === 'submit') {
    const { display_name, age_group, win_text, suds_before, suds_after } = body;
    if (!win_text || win_text.trim().length < 5) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Please write your win!' }) };
    }
    if (!isSafe(win_text)) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Please keep your win safe — no personal details.' }) };
    }
    const result = await sb('POST', 'wins', {
      user_email: email,
      display_name: display_name || 'Member',
      age_group: age_group || 'child',
      win_text: win_text.trim(),
      suds_before: suds_before || null,
      suds_after: suds_after || null,
      status: 'pending', // always needs approval
      star_count: 0,
      created_at: new Date().toISOString(),
    });
    return { statusCode: 201, headers, body: JSON.stringify({ ok: true, message: 'Win submitted! Michelle will approve it shortly.' }) };
  }

  // POST — star a win
  if (method === 'POST' && body.action === 'star') {
    const { win_id } = body;
    // Add star record
    await sb('POST', 'win_stars', { win_id, user_email: email, created_at: new Date().toISOString() });
    // Increment count
    const current = await sb('GET', `wins?id=eq.${win_id}`);
    const count = current.data[0]?.star_count || 0;
    await sb('PATCH', `wins?id=eq.${win_id}`, { star_count: count + 1 });
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  // PUT — Michelle approves/rejects a win
  if (method === 'PUT' && isMichelle) {
    const { win_id, status } = body;
    await sb('PATCH', `wins?id=eq.${win_id}`, { status });
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
};
