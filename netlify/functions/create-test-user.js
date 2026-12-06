const bcrypt = require('bcryptjs');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const { secret } = JSON.parse(event.body || '{}');
  if (secret !== process.env.ADMIN_PASSWORD) {
    return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };
  }

  try {
    const email = 'test@journaltapping.co.uk';
    const password = 'TestMember123';
    const hash = await bcrypt.hash(password, 10);

    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rb_members`, {
      method: 'POST',
      headers: {
        'apikey': (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY),
        'Authorization': `Bearer ${(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        email,
        name: 'Test Member',
        password_hash: hash,
        subscription_status: 'active',
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(JSON.stringify(err));
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, email, password }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message }),
    };
  }
};
