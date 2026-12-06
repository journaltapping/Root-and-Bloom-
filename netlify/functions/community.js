// netlify/functions/community.js
// Root & Bloom community feed: posts, comments, hearts, reports and moderation.
//
// Safety model
//  • Members must accept the community promise before posting.
//  • Every post and comment is checked on the way in. Anything with numbers about
//    weight/food/size, pro-eating-disorder words, unkind language or crisis words is
//    HELD for Michelle to review instead of going live.
//  • Members can report anything. Two reports hide it until Michelle reviews it.
//  • Members can block someone: neither sees the other's posts or comments, and the blocked
//    person can't comment on the blocker's posts. The blocked person is not told.
//  • Members can report a post, a comment, or a person. Reports go to Michelle.
//  • Michelle (admin login) can approve, remove, pin, and remove a member from the community.
//  • Email addresses are never sent to other members, only display names.

const { verifyToken } = require('./lib/auth');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY);

const CATEGORIES = ['general', 'wins', 'hard_days', 'questions', 'parents'];
const MAX_LEN = 2000;
const DAILY_LIMIT = 15; // posts + comments per member per day
const REPORTS_TO_HIDE = 2;

// ── Content checks ──────────────────────────────────────────
const NUMBER_PATTERNS = [
  /\b\d+(\.\d+)?\s*(kg|kgs|kilos?|lbs?|pounds?|st|stone|calories?|cals?|kcals?|bmi|inches|cm)\b/i,
  /\bbmi\b/i,
  /\b(uk|us)?\s*size\s*\d+\b/i,
  /\b(goal|current|starting|lowest|highest)\s*weight\b/i,
  /\b(gw|cw|sw|ugw|lw|hw)\s*[:=]?\s*\d/i,
];
const PRO_ED_WORDS = [
  'thinspo', 'thinspiration', 'meanspo', 'bonespo', 'fitspo', 'proana', 'pro-ana', 'pro ana',
  'promia', 'pro-mia', 'pro mia', 'ana buddy', 'ana coach', 'skinny tips', 'fasting tips',
  'how to purge', 'how to throw up', 'thigh gap', 'body check', 'what i eat in a day',
];
const UNKIND_WORDS = [
  'kys', 'kill yourself', 'go die', 'you should die', 'shut up', 'stfu', 'attention seeking',
  'attention seeker', 'drama queen', 'nobody cares', 'get over it', 'just eat', 'fat cow',
  'retard', 'bitch', 'slut', 'whore', 'fuck you', 'f u', 'hate you', 'loser',
];
// Insults aimed at someone else ("you're pathetic"), not feelings about yourself ("I feel ugly")
const UNKIND_AT_OTHERS = /\b(you('?re| are)|ur|u r|she('?s| is)|he('?s| is)|they('?re| are))\s+(such\s+|so\s+|a\s+|an\s+|just\s+)*(stupid|idiot|pathetic|ugly|fat|disgusting|gross|fake|liar|freak|pig|whale|loser|annoying|weak|selfish|attention seeking)\b/i;

const CRISIS_WORDS = [
  'self-harm', 'self harm', 'hurt myself', 'cutting', 'cut myself', 'suicide', 'suicidal',
  'want to die', "don't want to be here", 'wish i was dead', 'end it all', 'end my life',
  'kill myself', 'not worth living', 'better off without me', 'overdose', 'no reason to live',
];

function has(list, text) {
  return list.some(w => new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])', 'i').test(text));
}

// Returns null if fine, or a short reason it is being held.
function checkContent(text) {
  if (has(CRISIS_WORDS, text)) return 'crisis';
  if (NUMBER_PATTERNS.some(r => r.test(text))) return 'numbers';
  if (has(PRO_ED_WORDS, text)) return 'pro_ed';
  if (has(UNKIND_WORDS, text) || UNKIND_AT_OTHERS.test(text)) return 'unkind';
  if (/(https?:\/\/|www\.)/i.test(text)) return 'link';
  return null;
}

const HELD_MESSAGES = {
  crisis: "Thank you for sharing this. It sounds really heavy. Your post has gone to Michelle, not the feed, so you get the right support. Please reach out now: Samaritans 116 123, Shout (text SHOUT to 85258), Beat 0808 801 0677, or 999 in an emergency.",
  numbers: "Your post is waiting for Michelle to check it. To keep the community safe for everyone in recovery, we don't share numbers about weight, food, sizes or calories.",
  pro_ed: "Your post is waiting for Michelle to check it. Some words can be harmful to people in recovery, so posts with them are reviewed first.",
  unkind: "Your post is waiting for Michelle to check it. Root & Bloom is a kind and supportive space, and posts that may be hurtful are reviewed first.",
  link: "Your post is waiting for Michelle to check it. Posts with links are reviewed before they appear.",
};

// ── Supabase ───────────────────────────────────────────────
async function sb(method, path, body, extraHeaders) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(extraHeaders || {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

const enc = encodeURIComponent;
const isUuid = v => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
const clean = v => String(v || '').replace(/\u0000/g, '').trim();

// Public shape: never expose email addresses to members.
function publicPost(p, heartedIds) {
  return {
    id: p.id, display_name: p.display_name, category: p.category, body: p.body,
    is_michelle: p.is_michelle, is_pinned: p.is_pinned, heart_count: p.heart_count,
    comment_count: p.comment_count, created_at: p.created_at, mine: !!p._mine,
    hearted: heartedIds ? heartedIds.has(p.id) : false,
  };
}
function publicComment(c) {
  return { id: c.id, post_id: c.post_id, display_name: c.display_name, body: c.body,
    is_michelle: c.is_michelle, created_at: c.created_at, mine: !!c._mine };
}

async function getMember(email) {
  const r = await sb('GET', `rb_community_members?email=eq.${enc(email)}&select=*`);
  return (r.data && r.data[0]) || null;
}

// Everyone hidden from this member: people they blocked, and people who blocked them.
async function hiddenEmails(email) {
  const mine = await sb('GET', `rb_community_blocks?blocker_email=eq.${enc(email)}&select=blocked_email`);
  const them = await sb('GET', `rb_community_blocks?blocked_email=eq.${enc(email)}&select=blocker_email`);
  const set = new Set();
  (Array.isArray(mine.data) ? mine.data : []).forEach(r => set.add(r.blocked_email));
  (Array.isArray(them.data) ? them.data : []).forEach(r => set.add(r.blocker_email));
  return set;
}

// Find who wrote a post or comment (server side only; emails never go to members).
async function authorOf(body) {
  const table = body.comment_id ? 'rb_community_comments' : 'rb_community_posts';
  const id = body.comment_id || body.post_id;
  if (!isUuid(id)) return null;
  const r = await sb('GET', `${table}?id=eq.${id}&select=user_email,display_name,is_michelle`);
  return r.data && r.data[0] ? r.data[0] : null;
}

async function postedToday(email) {
  const since = new Date(Date.now() - 86400000).toISOString();
  const a = await sb('GET', `rb_community_posts?user_email=eq.${enc(email)}&created_at=gte.${enc(since)}&select=id`);
  const b = await sb('GET', `rb_community_comments?user_email=eq.${enc(email)}&created_at=gte.${enc(since)}&select=id`);
  return (Array.isArray(a.data) ? a.data.length : 0) + (Array.isArray(b.data) ? b.data.length : 0);
}

async function recount(postId) {
  const c = await sb('GET', `rb_community_comments?post_id=eq.${postId}&status=eq.live&select=id`);
  const h = await sb('GET', `rb_community_hearts?post_id=eq.${postId}&select=post_id`);
  await sb('PATCH', `rb_community_posts?id=eq.${postId}`, {
    comment_count: Array.isArray(c.data) ? c.data.length : 0,
    heart_count: Array.isArray(h.data) ? h.data.length : 0,
  });
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const reply = (code, obj) => ({ statusCode: code, headers, body: JSON.stringify(obj) });
  if (event.httpMethod === 'OPTIONS') return reply(200, {});

  const user = verifyToken(event.headers.authorization || event.headers.Authorization || '');
  if (!user) return reply(401, { error: 'Please log in to use the community.' });
  const email = user.email;
  const isAdmin = user.isAdmin === true;

  let body = {};
  try { body = event.body ? JSON.parse(event.body) : {}; } catch { return reply(400, { error: 'Bad request' }); }
  const q = event.queryStringParameters || {};

  try {
    const member = await getMember(email);
    const banned = member && member.status === 'removed';

    // ── Who am I ─────────────────────────────────────────
    if (event.httpMethod === 'GET' && q.me) {
      return reply(200, {
        joined: !!member, display_name: member ? member.display_name : '',
        removed: !!banned, isAdmin,
      });
    }

    // ── Feed ─────────────────────────────────────────────
    if (event.httpMethod === 'GET' && q.feed) {
      if (banned) return reply(403, { error: 'removed' });
      const cat = CATEGORIES.includes(q.category) ? `&category=eq.${q.category}` : '';
      const before = q.before && !isNaN(Date.parse(q.before)) ? `&created_at=lt.${enc(q.before)}` : '';
      const pinned = !before && !cat
        ? await sb('GET', `rb_community_posts?status=eq.live&is_pinned=eq.true&order=created_at.desc&limit=5`)
        : { data: [] };
      const posts = await sb('GET', `rb_community_posts?status=eq.live&is_pinned=eq.false${cat}${before}&order=created_at.desc&limit=20`);
      const hidden = isAdmin ? new Set() : await hiddenEmails(email);
      const all = [...(pinned.data || []), ...(posts.data || [])].filter(p => !hidden.has(p.user_email));
      const ids = all.map(p => p.id);
      let hearted = new Set();
      if (ids.length) {
        const h = await sb('GET', `rb_community_hearts?user_email=eq.${enc(email)}&post_id=in.(${ids.join(',')})&select=post_id`);
        hearted = new Set((h.data || []).map(x => x.post_id));
      }
      all.forEach(p => { p._mine = p.user_email === email; });
      return reply(200, { posts: all.map(p => publicPost(p, hearted)), more: (posts.data || []).length === 20 });
    }

    // ── Comments for one post ────────────────────────────
    if (event.httpMethod === 'GET' && q.post_id) {
      if (banned) return reply(403, { error: 'removed' });
      if (!isUuid(q.post_id)) return reply(400, { error: 'Bad post' });
      const r = await sb('GET', `rb_community_comments?post_id=eq.${q.post_id}&status=eq.live&order=created_at.asc&limit=200`);
      const hidden = isAdmin ? new Set() : await hiddenEmails(email);
      const list = (Array.isArray(r.data) ? r.data : []).filter(c => !hidden.has(c.user_email));
      list.forEach(c => { c._mine = c.user_email === email; });
      return reply(200, { comments: list.map(publicComment) });
    }

    // ── People I've blocked ──────────────────────────────
    if (event.httpMethod === 'GET' && q.blocks) {
      const r = await sb('GET', `rb_community_blocks?blocker_email=eq.${enc(email)}&select=id,blocked_name,created_at&order=created_at.desc`);
      return reply(200, { blocks: Array.isArray(r.data) ? r.data : [] });
    }

    // ── Moderation queue (Michelle only) ─────────────────
    if (event.httpMethod === 'GET' && q.mod) {
      if (!isAdmin) return reply(403, { error: 'Not allowed' });
      const posts = await sb('GET', `rb_community_posts?status=eq.held&order=created_at.desc&limit=100`);
      const comments = await sb('GET', `rb_community_comments?status=eq.held&order=created_at.desc&limit=100`);
      const reports = await sb('GET', `rb_community_reports?order=created_at.desc&limit=200`);
      const removed = await sb('GET', `rb_community_members?status=eq.removed&order=updated_at.desc&limit=100`);
      // Attach the words that were reported so Michelle can see them in one place
      const reps = Array.isArray(reports.data) ? reports.data : [];
      const pIds = [...new Set(reps.filter(r => r.post_id && !r.comment_id).map(r => r.post_id))];
      const cIds = [...new Set(reps.filter(r => r.comment_id).map(r => r.comment_id))];
      const bodies = {};
      if (pIds.length) { const r = await sb('GET', `rb_community_posts?id=in.(${pIds.join(',')})&select=id,body`); (r.data || []).forEach(x => { bodies[x.id] = x.body; }); }
      if (cIds.length) { const r = await sb('GET', `rb_community_comments?id=in.(${cIds.join(',')})&select=id,body`); (r.data || []).forEach(x => { bodies[x.id] = x.body; }); }
      reps.forEach(r => { r.content = bodies[r.comment_id || r.post_id] || ''; });
      return reply(200, { posts: posts.data || [], comments: comments.data || [], reports: reps, removed: removed.data || [] });
    }

    if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
    const action = body.action;

    // ── Join: accept the community promise ───────────────
    if (action === 'join') {
      if (banned) return reply(403, { error: 'removed' });
      const name = clean(body.display_name).slice(0, 30);
      if (name.length < 2) return reply(400, { error: 'Please choose a name of at least 2 letters.' });
      if (checkContent(name)) return reply(400, { error: 'Please choose a different name.' });
      if (body.agree !== true) return reply(400, { error: 'Please agree to the community promise.' });
      const now = new Date().toISOString();
      await sb('POST', 'rb_community_members', { email, display_name: name, status: 'active', agreed_at: now, updated_at: now },
        { Prefer: 'resolution=merge-duplicates,return=representation' });
      return reply(200, { ok: true, display_name: name });
    }

    // Everything below needs a joined, active member (Michelle can always act)
    if (!isAdmin) {
      if (banned) return reply(403, { error: 'removed' });
      if (!member) return reply(403, { error: 'join_first' });
    }
    const displayName = isAdmin ? 'Michelle' : member.display_name;

    // ── New post ─────────────────────────────────────────
    if (action === 'post') {
      const text = clean(body.body).slice(0, MAX_LEN);
      const category = CATEGORIES.includes(body.category) ? body.category : 'general';
      if (text.length < 2) return reply(400, { error: 'Please write something first.' });
      if (!isAdmin && await postedToday(email) >= DAILY_LIMIT) return reply(429, { error: "You've reached today's posting limit. Please come back tomorrow." });
      const reason = isAdmin ? null : checkContent(text);
      const now = new Date().toISOString();
      const r = await sb('POST', 'rb_community_posts', {
        user_email: email, display_name: displayName, category, body: text,
        is_michelle: isAdmin, is_pinned: false, status: reason ? 'held' : 'live', flag_reason: reason,
        heart_count: 0, comment_count: 0, report_count: 0, created_at: now, updated_at: now,
      });
      if (!r.ok) throw new Error('post insert failed: ' + JSON.stringify(r.data));
      const p = r.data[0]; p._mine = true;
      return reply(201, { status: reason ? 'held' : 'live', reason, message: reason ? HELD_MESSAGES[reason] : null, post: reason ? null : publicPost(p) });
    }

    // ── New comment ──────────────────────────────────────
    if (action === 'comment') {
      if (!isUuid(body.post_id)) return reply(400, { error: 'Bad post' });
      const text = clean(body.body).slice(0, MAX_LEN);
      if (text.length < 1) return reply(400, { error: 'Please write something first.' });
      const post = await sb('GET', `rb_community_posts?id=eq.${body.post_id}&status=eq.live&select=id,user_email`);
      if (!post.data || !post.data[0]) return reply(404, { error: 'That post is no longer available.' });
      if (!isAdmin && (await hiddenEmails(email)).has(post.data[0].user_email)) return reply(403, { error: "You can't comment on this post." });
      if (!isAdmin && await postedToday(email) >= DAILY_LIMIT) return reply(429, { error: "You've reached today's posting limit. Please come back tomorrow." });
      const reason = isAdmin ? null : checkContent(text);
      const r = await sb('POST', 'rb_community_comments', {
        post_id: body.post_id, user_email: email, display_name: displayName, body: text,
        is_michelle: isAdmin, status: reason ? 'held' : 'live', flag_reason: reason, report_count: 0,
        created_at: new Date().toISOString(),
      });
      if (!r.ok) throw new Error('comment insert failed: ' + JSON.stringify(r.data));
      if (!reason) await recount(body.post_id);
      const c = r.data[0]; c._mine = true;
      return reply(201, { status: reason ? 'held' : 'live', reason, message: reason ? HELD_MESSAGES[reason] : null, comment: reason ? null : publicComment(c) });
    }

    // ── Heart (toggle) ───────────────────────────────────
    if (action === 'heart') {
      if (!isUuid(body.post_id)) return reply(400, { error: 'Bad post' });
      const existing = await sb('GET', `rb_community_hearts?post_id=eq.${body.post_id}&user_email=eq.${enc(email)}&select=post_id`);
      if (existing.data && existing.data.length) {
        await sb('DELETE', `rb_community_hearts?post_id=eq.${body.post_id}&user_email=eq.${enc(email)}`);
      } else {
        await sb('POST', 'rb_community_hearts', { post_id: body.post_id, user_email: email, created_at: new Date().toISOString() },
          { Prefer: 'resolution=ignore-duplicates' });
      }
      await recount(body.post_id);
      const p = await sb('GET', `rb_community_posts?id=eq.${body.post_id}&select=heart_count`);
      return reply(200, { hearted: !(existing.data && existing.data.length), heart_count: p.data && p.data[0] ? p.data[0].heart_count : 0 });
    }

    // ── Block / unblock a person ─────────────────────────
    if (action === 'block') {
      const author = await authorOf(body);
      if (!author) return reply(404, { error: 'Not found' });
      if (author.user_email === email) return reply(400, { error: "You can't block yourself." });
      if (author.is_michelle) return reply(400, { error: "Michelle runs the community, so she can't be blocked. If something she said upset you, please contact her." });
      await sb('POST', 'rb_community_blocks', {
        blocker_email: email, blocked_email: author.user_email, blocked_name: author.display_name,
        created_at: new Date().toISOString(),
      }, { Prefer: 'resolution=ignore-duplicates,return=representation' });
      return reply(200, { ok: true, display_name: author.display_name });
    }

    if (action === 'unblock') {
      if (!isUuid(body.block_id)) return reply(400, { error: 'Bad request' });
      await sb('DELETE', `rb_community_blocks?id=eq.${body.block_id}&blocker_email=eq.${enc(email)}`);
      return reply(200, { ok: true });
    }

    // ── Report a person (goes to Michelle, nothing is hidden automatically) ──
    if (action === 'report_member') {
      const author = await authorOf(body);
      if (!author) return reply(404, { error: 'Not found' });
      if (author.user_email === email) return reply(400, { error: "You can't report yourself." });
      await sb('POST', 'rb_community_reports', {
        about: 'member', reported_email: author.user_email, reported_name: author.display_name,
        post_id: body.comment_id ? null : body.post_id, comment_id: body.comment_id || null,
        reporter_email: email, reason: clean(body.reason).slice(0, 500) || 'No reason given',
        created_at: new Date().toISOString(),
      }, { Prefer: 'resolution=ignore-duplicates' });
      return reply(200, { ok: true });
    }

    // ── Report a post or comment ─────────────────────────
    if (action === 'report') {
      const table = body.comment_id ? 'rb_community_comments' : 'rb_community_posts';
      const id = body.comment_id || body.post_id;
      if (!isUuid(id)) return reply(400, { error: 'Bad item' });
      const reason = clean(body.reason).slice(0, 300) || 'No reason given';
      const author = await authorOf(body);
      const ins = await sb('POST', 'rb_community_reports', {
        about: body.comment_id ? 'comment' : 'post',
        reported_email: author ? author.user_email : null, reported_name: author ? author.display_name : null,
        post_id: body.comment_id ? null : id, comment_id: body.comment_id ? id : null,
        reporter_email: email, reason, created_at: new Date().toISOString(),
      }, { Prefer: 'resolution=ignore-duplicates,return=representation' });
      const reports = await sb('GET', `rb_community_reports?about=neq.member&${body.comment_id ? 'comment_id' : 'post_id'}=eq.${id}&select=id`);
      const n = Array.isArray(reports.data) ? reports.data.length : 1;
      const patch = { report_count: n };
      if (n >= REPORTS_TO_HIDE) { patch.status = 'held'; patch.flag_reason = 'reported'; }
      await sb('PATCH', `${table}?id=eq.${id}&status=eq.live`, patch);
      if (n >= REPORTS_TO_HIDE && !body.comment_id) await recount(id);
      return reply(200, { ok: true, already: ins.ok && Array.isArray(ins.data) && ins.data.length === 0 });
    }

    // ── Delete my own post / comment (Michelle can delete any) ──
    if (action === 'delete') {
      const table = body.comment_id ? 'rb_community_comments' : 'rb_community_posts';
      const id = body.comment_id || body.post_id;
      if (!isUuid(id)) return reply(400, { error: 'Bad item' });
      const owner = isAdmin ? '' : `&user_email=eq.${enc(email)}`;
      const r = await sb('PATCH', `${table}?id=eq.${id}${owner}`, { status: 'removed' });
      if (!r.data || !r.data.length) return reply(403, { error: 'You can only delete your own posts.' });
      if (body.comment_id) await recount(r.data[0].post_id);
      return reply(200, { ok: true });
    }

    // ── Michelle only from here ──────────────────────────
    if (!isAdmin) return reply(403, { error: 'Not allowed' });

    if (action === 'moderate') {
      const table = body.comment_id ? 'rb_community_comments' : 'rb_community_posts';
      const id = body.comment_id || body.post_id;
      if (!isUuid(id) || !['approve', 'remove'].includes(body.decision)) return reply(400, { error: 'Bad request' });
      const r = await sb('PATCH', `${table}?id=eq.${id}`, { status: body.decision === 'approve' ? 'live' : 'removed', report_count: 0 });
      if (body.decision === 'approve') {
        await sb('DELETE', `rb_community_reports?about=neq.member&${body.comment_id ? 'comment_id' : 'post_id'}=eq.${id}`);
      }
      const postId = body.comment_id ? (r.data && r.data[0] && r.data[0].post_id) : id;
      if (postId) await recount(postId);
      return reply(200, { ok: true });
    }

    if (action === 'dismiss_report') {
      if (!isUuid(body.report_id)) return reply(400, { error: 'Bad request' });
      await sb('DELETE', `rb_community_reports?id=eq.${body.report_id}`);
      return reply(200, { ok: true });
    }

    // Everything one member has posted (to review a reported person)
    if (action === 'member_history') {
      const target = clean(body.email).toLowerCase();
      if (!target) return reply(400, { error: 'Member not found' });
      const p = await sb('GET', `rb_community_posts?user_email=eq.${enc(target)}&order=created_at.desc&limit=100`);
      const c = await sb('GET', `rb_community_comments?user_email=eq.${enc(target)}&order=created_at.desc&limit=200`);
      return reply(200, { posts: p.data || [], comments: c.data || [] });
    }

    if (action === 'pin') {
      if (!isUuid(body.post_id)) return reply(400, { error: 'Bad post' });
      await sb('PATCH', `rb_community_posts?id=eq.${body.post_id}`, { is_pinned: body.is_pinned === true });
      return reply(200, { ok: true });
    }

    // Remove a member from the community (and hide everything they posted), or let them back in.
    if (action === 'remove_member' || action === 'restore_member') {
      let target = clean(body.email).toLowerCase();
      if (!target && (body.post_id || body.comment_id)) {
        const table = body.comment_id ? 'rb_community_comments' : 'rb_community_posts';
        const r = await sb('GET', `${table}?id=eq.${body.comment_id || body.post_id}&select=user_email`);
        target = r.data && r.data[0] ? r.data[0].user_email : '';
      }
      if (!target) return reply(400, { error: 'Member not found' });
      const now = new Date().toISOString();
      if (action === 'remove_member') {
        await sb('PATCH', `rb_community_members?email=eq.${enc(target)}`, { status: 'removed', removed_reason: clean(body.reason).slice(0, 300), updated_at: now });
        await sb('PATCH', `rb_community_posts?user_email=eq.${enc(target)}&status=neq.removed`, { status: 'removed' });
        await sb('PATCH', `rb_community_comments?user_email=eq.${enc(target)}&status=neq.removed`, { status: 'removed' });
      } else {
        await sb('PATCH', `rb_community_members?email=eq.${enc(target)}`, { status: 'active', removed_reason: null, updated_at: now });
      }
      return reply(200, { ok: true, email: target });
    }

    return reply(400, { error: 'Unknown action' });
  } catch (err) {
    console.error('Community error:', err.message);
    return reply(500, { error: 'Something went wrong. Please try again.' });
  }
};

// Exported for tests
exports._checkContent = checkContent;
