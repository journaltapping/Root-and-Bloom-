const { signToken } = require('./lib/auth');
const bcrypt = require('bcryptjs');

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'michelle@journaltapping.co.uk';
const ADMIN_PASS  = process.env.ADMIN_PASSWORD;

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    const { email, password } = JSON.parse(event.body);
    if (!email || !password) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Email and password are required.' }) };
    }

    const emailLower = email.toLowerCase().trim();

    // Admin login
    if (emailLower === ADMIN_EMAIL.toLowerCase() && ADMIN_PASS && password === ADMIN_PASS) {
      const token = signToken({
        email: emailLower, name: 'Michelle Walsh', isAdmin: true, loginTime: Date.now(),
      });
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, token, name: 'Michelle Walsh', email: emailLower, isAdmin: true }) };
    }

    // Look up member in Supabase
    const res = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/rb_members?email=eq.${encodeURIComponent(emailLower)}&select=*`,
      {
        headers: {
          'apikey': (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY),
          'Authorization': `Bearer ${(process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY)}`,
        },
      }
    );

    const members = await res.json();
    const userData = members[0];

    if (!userData) {
      return { statusCode: 401, headers, body: JSON.stringify({ error: 'No account found with that email address.' }) };
    }

    const match = await bcrypt.compare(password, userData.password_hash);
    if (!match) {
      return { statusCode: 401, headers, body: JSON.stringify({ error: 'Incorrect password. Please try again.' }) };
    }

    const hasOverride = userData.access_override === true;
    if (userData.subscription_status !== 'active' && !hasOverride) {
      return { statusCode: 403, headers, body: JSON.stringify({ error: 'Your subscription is not active.' }) };
    }

    const token = signToken({
      email: userData.email, name: userData.name, isAdmin: false, loginTime: Date.now(),
    });

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, token, name: userData.name, email: userData.email, isAdmin: false, accessOverride: hasOverride }) };

  } catch (err) {
    console.error('Login error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Login failed. Please try again.' }) };
  }
};
