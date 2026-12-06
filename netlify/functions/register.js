const bcrypt = require('bcryptjs');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    const { email, password, name } = JSON.parse(event.body);
    if (!email || !password) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Email and password are required.' }) };
    }

    const emailLower = email.toLowerCase().trim();

    const checkRes = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/members?email=eq.${encodeURIComponent(emailLower)}&select=email`,
      {
        headers: {
          'apikey': process.env.SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${process.env.SUPABASE_ANON_KEY}`,
        },
      }
    );
    const existing = await checkRes.json();

    if (existing && existing.length > 0) {
      return { statusCode: 409, headers, body: JSON.stringify({ error: 'An account with this email already exists. Please log in instead.' }) };
    }

    const password_hash = await bcrypt.hash(password, 10);

    const createRes = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/members`,
      {
        method: 'POST',
        headers: {
          'apikey': process.env.SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${process.env.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation',
        },
        body: JSON.stringify({
          email: emailLower,
          password_hash,
          name: name || emailLower.split('@')[0],
          subscription_status: 'active',
        }),
      }
    );

    if (!createRes.ok) {
      const errBody = await createRes.text();
      console.error('Supabase error:', errBody);
      throw new Error('Failed to create account.');
    }

    const token = Buffer.from(JSON.stringify({
      email: emailLower,
      name: name || emailLower.split('@')[0],
      isAdmin: false,
      loginTime: Date.now(),
    })).toString('base64');

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, token, name: name || emailLower.split('@')[0], email: emailLower }),
    };

  } catch (err) {
    console.error('Register error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Registration failed. Please try again.' }) };
  }
};
