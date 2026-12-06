// netlify/functions/journal.js
// Journal entries — save, list, delete
// Supabase table: journal_entries
// Columns: id, user_email, profile, title, entry_text, mood, suds_before, status, created_at, updated_at
//
// PROFILE FILTERING:
// Reads the X-Profile request header to filter/tag entries by 'adult' or 'child'.
// If the header is missing or invalid, defaults to 'adult' — so old front-end
// code that doesn't send the header continues to work unchanged.

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;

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

async function supabase(method, path, body) {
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

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Profile',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const token = (event.headers.authorization || '').replace('Bearer ', '');
  const email = getEmailFromToken(token);
  if (!email) return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorised' }) };

  // ─── Read profile from request header ────────────────────────────
  // Defaults to 'adult'. Anything other than 'child' becomes 'adult' (safe coerce).
  const rawProfile = (event.headers['x-profile'] || event.headers['X-Profile'] || 'adult').toLowerCase();
  const safeProfile = rawProfile === 'child' ? 'child' : 'adult';
  // ─────────────────────────────────────────────────────────────────

  const method = event.httpMethod;

  // GET — list entries for this user AND this profile
  if (method === 'GET') {
    const result = await supabase(
      'GET',
      `journal_entries?user_email=eq.${encodeURIComponent(email)}&profile=eq.${safeProfile}&order=created_at.desc`
    );
    if (!result.ok) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to load entries' }) };
    return { statusCode: 200, headers, body: JSON.stringify(result.data) };
  }

  const body = JSON.parse(event.body || '{}');

  // POST — create new entry tagged with the active profile
  if (method === 'POST') {
    const { title, entry_text, mood, suds_before } = body;
    if (!entry_text || entry_text.trim().length < 3) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Entry text is required' }) };
    }
    const result = await supabase('POST', 'journal_entries', {
      user_email: email,
      profile: safeProfile,
      title: title || 'Journal entry',
      entry_text: entry_text.trim(),
      mood: mood || null,
      suds_before: suds_before || null,
      status: 'saved',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (!result.ok) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to save entry' }) };
    return { statusCode: 201, headers, body: JSON.stringify(result.data[0] || result.data) };
  }

  // PUT — update status (e.g. mark as tapped) — restricted to active profile
  if (method === 'PUT') {
    const { id, status } = body;
    if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'ID required' }) };
    const result = await supabase(
      'PATCH',
      `journal_entries?id=eq.${id}&user_email=eq.${encodeURIComponent(email)}&profile=eq.${safeProfile}`,
      {
        status,
        updated_at: new Date().toISOString(),
      }
    );
    if (!result.ok) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to update' }) };
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  // DELETE — remove an entry — restricted to active profile
  if (method === 'DELETE') {
    const { id } = body;
    if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'ID required' }) };
    const result = await supabase(
      'DELETE',
      `journal_entries?id=eq.${id}&user_email=eq.${encodeURIComponent(email)}&profile=eq.${safeProfile}`
    );
    if (!result.ok) return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to delete' }) };
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
};
