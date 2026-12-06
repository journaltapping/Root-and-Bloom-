// netlify/functions/peace-list.js
// Personal Peace Procedure — CRUD for user's memory/event list
// PATCH now supports full editing: title, description, initial_suds, current_suds

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;

function getEmailFromToken(token) {
  try {
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString());
    return decoded.email || null;
  } catch {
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
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Profile',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const authHeader = event.headers['authorization'] || event.headers['Authorization'];
  const token = authHeader?.replace('Bearer ', '');
  const email = token ? getEmailFromToken(token) : null;

  if (!email) {
    return { statusCode: 401, headers, body: JSON.stringify({ error: 'Not authenticated.' }) };
  }

  const rawProfile = (event.headers['x-profile'] || event.headers['X-Profile'] || 'adult').toLowerCase();
  const safeProfile = rawProfile === 'child' ? 'child' : 'adult';

  try {
    // GET — fetch user's peace list
    if (event.httpMethod === 'GET') {
      const items = await supabase('GET', `peace_list?user_email=eq.${encodeURIComponent(email)}&profile=eq.${safeProfile}&order=created_at.desc`);
      return { statusCode: 200, headers, body: JSON.stringify(items) };
    }

    // POST — add new item
    if (event.httpMethod === 'POST') {
      const { title, description, age_at_event, initial_suds } = JSON.parse(event.body);
      if (!title) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Title is required.' }) };

      const item = await supabase('POST', 'peace_list', {
        user_email: email,
        profile: safeProfile,
        title,
        description: description || null,
        age_at_event: age_at_event || null,
        initial_suds,
        current_suds: initial_suds,
        status: 'untapped',
      });
      return { statusCode: 201, headers, body: JSON.stringify(item[0]) };
    }

    // PATCH — update item (full edit: title, description, initial_suds, current_suds, sessions_count)
    if (event.httpMethod === 'PATCH') {
      const { id, title, description, initial_suds, current_suds, sessions_count } = JSON.parse(event.body);
      if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'ID required.' }) };

      const updateFields = { updated_at: new Date().toISOString() };
      if (title        !== undefined) updateFields.title        = title;
      if (description  !== undefined) updateFields.description  = description;
      if (initial_suds !== undefined) updateFields.initial_suds = initial_suds;
      if (current_suds !== undefined) {
        updateFields.current_suds = current_suds;
        updateFields.status = current_suds <= 1 ? 'complete' : 'in_progress';
      }
      if (sessions_count !== undefined) updateFields.sessions_count = sessions_count;

      const item = await supabase('PATCH', `peace_list?id=eq.${id}&user_email=eq.${encodeURIComponent(email)}`, updateFields);
      return { statusCode: 200, headers, body: JSON.stringify(item[0] || { ok: true }) };
    }

    // DELETE — remove item
    if (event.httpMethod === 'DELETE') {
      const { id } = JSON.parse(event.body);
      await supabase('DELETE', `peace_list?id=eq.${id}&user_email=eq.${encodeURIComponent(email)}`);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('Peace list error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
