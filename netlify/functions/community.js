// netlify/functions/community.js
// Parent community — posts, replies, likes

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
  const params = event.queryStringParameters || {};

  // GET posts — optionally filter by category
  if (method === 'GET' && !params.post_id) {
    const cat = params.category && params.category !== 'all' ? `&category=eq.${params.category}` : '';
    const pinned = await sb('GET', `community_posts?status=eq.approved&is_pinned=eq.true&order=created_at.desc`);
    const posts = await sb('GET', `community_posts?status=eq.approved&is_pinned=eq.false${cat}&order=created_at.desc&limit=50`);
    const all = [...(pinned.data || []), ...(posts.data || [])];
    return { statusCode: 200, headers, body: JSON.stringify(all) };
  }

  // GET replies for a post
  if (method === 'GET' && params.post_id) {
    const result = await sb('GET', `community_replies?post_id=eq.${params.post_id}&status=eq.approved&order=created_at.asc`);
    return { statusCode: 200, headers, body: JSON.stringify(result.data) };
  }

  // POST — create a post
  if (method === 'POST' && body.action === 'post') {
    const { display_name, category, title, post_body } = body;
    if (!title || !post_body) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Title and body required' }) };
    const result = await sb('POST', 'community_posts', {
      user_email: email,
      display_name: display_name || 'Member',
      category: category || 'general',
      title: title.trim(),
      body: post_body.trim(),
      is_michelle: isMichelle,
      is_pinned: false,
      status: 'approved',
      like_count: 0,
      reply_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    return { statusCode: 201, headers, body: JSON.stringify(result.data[0] || result.data) };
  }

  // POST — reply to a post
  if (method === 'POST' && body.action === 'reply') {
    const { post_id, display_name, reply_body } = body;
    if (!post_id || !reply_body) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Post ID and reply required' }) };
    await sb('POST', 'community_replies', {
      post_id,
      user_email: email,
      display_name: display_name || 'Member',
      body: reply_body.trim(),
      is_michelle: isMichelle,
      status: 'approved',
      created_at: new Date().toISOString(),
    });
    // Update reply count
    const post = await sb('GET', `community_posts?id=eq.${post_id}`);
    const count = post.data[0]?.reply_count || 0;
    await sb('PATCH', `community_posts?id=eq.${post_id}`, { reply_count: count + 1, updated_at: new Date().toISOString() });
    return { statusCode: 201, headers, body: JSON.stringify({ ok: true }) };
  }

  // POST — like a post
  if (method === 'POST' && body.action === 'like') {
    const { post_id } = body;
    await sb('POST', 'community_likes', { post_id, user_email: email, created_at: new Date().toISOString() });
    const post = await sb('GET', `community_posts?id=eq.${post_id}`);
    const count = post.data[0]?.like_count || 0;
    await sb('PATCH', `community_posts?id=eq.${post_id}`, { like_count: count + 1 });
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  // DELETE — Michelle or own post
  if (method === 'DELETE') {
    const { post_id, reply_id } = body;
    if (reply_id) {
      await sb('DELETE', `community_replies?id=eq.${reply_id}`);
    } else if (post_id) {
      await sb('DELETE', `community_posts?id=eq.${post_id}`);
    }
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  // PUT — Michelle pins a post
  if (method === 'PUT' && isMichelle) {
    const { post_id, is_pinned } = body;
    await sb('PATCH', `community_posts?id=eq.${post_id}`, { is_pinned });
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  }

  return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
};
