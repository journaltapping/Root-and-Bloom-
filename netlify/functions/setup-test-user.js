// netlify/functions/setup-test-user.js
// Creates a test member account - only works with admin password
const bcrypt = require('bcryptjs');
const { getStore } = require('@netlify/blobs');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json',
  };

  const { secret } = JSON.parse(event.body || '{}');
  
  if (!secret || secret !== process.env.ADMIN_PASSWORD) {
    return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };
  }

  try {
    const store = getStore('jtm-users');
    const email = 'test@thejournaltappingmethod.com';
    const password = 'TestMember123';
    const hash = await bcrypt.hash(password, 10);

    await store.set(email, JSON.stringify({
      email,
      name: 'Test Member',
      passwordHash: hash,
      subscriptionStatus: 'active',
      createdAt: new Date().toISOString(),
    }));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ 
        ok: true,
        email,
        password,
        message: 'Test user created successfully'
      }),
    };
  } catch (err) {
    console.error('Error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
