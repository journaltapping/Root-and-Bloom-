// netlify/functions/delete-account.js
// Permanently deletes a member's account and all their data from Supabase.
// Called by the app's Settings → Delete my account flow.

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    // Get the token from the Authorization header
    const authHeader = event.headers.authorization || event.headers.Authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return { statusCode: 401, headers, body: JSON.stringify({ error: 'Not authorised.' }) };
    }

    // Decode the base64 token to get the email
    let email;
    try {
      const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
      email = (decoded.email || '').toLowerCase().trim();
    } catch (e) {
      return { statusCode: 401, headers, body: JSON.stringify({ error: 'Invalid token.' }) };
    }
    if (!email) {
      return { statusCode: 401, headers, body: JSON.stringify({ error: 'Invalid token.' }) };
    }

    const SUPABASE_URL = process.env.SUPABASE_URL;
    const KEY = process.env.SUPABASE_ANON_KEY;
    const auth = {
      'apikey': KEY,
      'Authorization': `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    };

    const enc = encodeURIComponent(email);

    // Delete the user's data from each table first.
    // (If a table name differs in your project, adjust it here.)
    await fetch(`${SUPABASE_URL}/rest/v1/journal_entries?user_email=eq.${enc}`, { method: 'DELETE', headers: auth });
    await fetch(`${SUPABASE_URL}/rest/v1/peace_list?user_email=eq.${enc}`, { method: 'DELETE', headers: auth });
    await fetch(`${SUPABASE_URL}/rest/v1/user_profile_settings?user_email=eq.${enc}`, { method: 'DELETE', headers: auth });

    // Finally delete the member record itself
    const memberRes = await fetch(`${SUPABASE_URL}/rest/v1/members?email=eq.${enc}`, {
      method: 'DELETE',
      headers: auth,
    });

    if (!memberRes.ok) {
      const errBody = await memberRes.text();
      console.error('Supabase delete error:', errBody);
      throw new Error('Failed to delete account.');
    }

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
  } catch (err) {
    console.error('Delete account error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Account deletion failed. Please try again.' }) };
  }
};
