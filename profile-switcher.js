// profile-switcher.js
// ─────────────────────────────────────────────────────────────
// Parent / Young person profile switcher for journal.html and peace.html.
//
// Both directions are PIN-gated (if a PIN is set for that profile):
//   • Parent PIN  — keeps the parent's entries private
//   • Young person PIN  — set by the young person, keeps their entries private
//                  (supports safeguarding: parent knows when AI is being used)
//
// A PIN stays unlocked for the rest of the browser session (until the
// tab is closed) so the user can navigate between journal & peace pages.
//
// The parent manages BOTH PINs from the "PIN settings" button in adult mode.
//
// Usage: <script src="/profile-switcher.js"></script>
//   — load BEFORE the page's own inline <script> that calls fetch().
// ─────────────────────────────────────────────────────────────
(function () {
  var STORAGE_KEY = 'rb_active_profile';
  var ADULT_UNLOCKED = 'rb_adult_unlocked_session';
  var CHILD_UNLOCKED = 'rb_child_unlocked_session';
  var PROFILE_ENDPOINTS = ['/journal', '/peace-list'];

  function getProfile() {
    try { return localStorage.getItem(STORAGE_KEY) === 'child' ? 'child' : 'adult'; }
    catch (e) { return 'adult'; }
  }
  function setProfile(p) {
    try { localStorage.setItem(STORAGE_KEY, p === 'child' ? 'child' : 'adult'); } catch (e) {}
  }

  window.JTMProfile = {
    get: getProfile,
    set: function (p) { setProfile(p); window.location.reload(); }
  };

  // ── Intercept fetch to stamp X-Profile on our endpoints ──────
  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var hit = PROFILE_ENDPOINTS.some(function (ep) { return url.indexOf(ep) !== -1; });
      if (hit) {
        init = init || {};
        init.headers = new Headers(init.headers || {});
        if (!init.headers.has('X-Profile')) {
          init.headers.set('X-Profile', getProfile());
        }
      }
    } catch (e) {}
    return origFetch.call(this, input, init);
  };

  // ── Styles ───────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById('jtm-ps-styles')) return;
    var css = [
      '.jtm-ps-wrap{max-width:960px;margin:0 auto;padding:16px 24px 0;display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-family:Nunito,sans-serif}',
      '.jtm-ps-label{font-size:16.5px;color:rgba(255,255,255,0.95);letter-spacing:.02em;font-weight:600}',
      '.jtm-ps-label b{color:rgba(255,255,255,0.95);font-weight:700}',
      '.jtm-ps{display:inline-flex;background:#192e4b;border:1.5px solid rgba(189,160,112,0.45);border-radius:100px;padding:4px;gap:2px;box-shadow:0 4px 14px rgba(0,0,0,.22);font-family:inherit}',
      '.jtm-ps button{border:none;background:transparent;color:rgba(255,255,255,0.95);font-size:16.5px;font-weight:700;letter-spacing:.03em;padding:7px 16px;border-radius:100px;cursor:pointer;font-family:inherit}',
      '.jtm-ps button.on{background:#bda070;color:#fff}',
      '.jtm-pin-manage{margin-left:auto;background:transparent;border:1.5px solid rgba(189,160,112,0.5);color:rgba(255,255,255,0.95);font-size:16px;font-weight:700;padding:7px 14px;border-radius:100px;cursor:pointer;font-family:inherit}',
      '.jtm-pin-manage:hover{background:rgba(189,160,112,0.15);color:#fff}',
      '@media(max-width:640px){.jtm-pin-manage{margin-left:0}}',
      '.jtm-pin-overlay{position:fixed;inset:0;background:rgba(10,20,40,.75);z-index:10000;display:flex;align-items:center;justify-content:center;font-family:Nunito,sans-serif;padding:16px}',
      '.jtm-pin-box{background:#fff;border-radius:16px;padding:28px 26px;width:320px;max-width:100%;box-shadow:0 18px 60px rgba(0,0,0,.35);text-align:center}',
      '.jtm-pin-box h3{font-family:"Playfair Display",serif;font-size:20.0px;color:#192e4b;margin:0 0 6px}',
      '.jtm-pin-box p{font-size:17px;color:#6b6257;margin:0 0 14px;line-height:1.6}',
      '.jtm-pin-input{width:100%;padding:12px;border:1.5px solid #e5ddd0;border-radius:10px;font-size:22.0px;text-align:center;letter-spacing:.3em;font-family:inherit;margin-bottom:10px;box-sizing:border-box}',
      '.jtm-pin-btns{display:flex;gap:8px;flex-wrap:wrap}',
      '.jtm-pin-btns button{flex:1;min-width:90px;padding:10px;border-radius:100px;border:none;font-weight:700;font-size:17px;cursor:pointer;font-family:inherit}',
      '.jtm-pin-btns .cancel{background:#f0ebe2;color:#6b6257}',
      '.jtm-pin-btns .ok{background:#bda070;color:#fff}',
      '.jtm-pin-btns .danger{background:#fdf3f3;color:#b84535}',
      '.jtm-pin-err{color:#b84535;font-size:16px;margin-bottom:10px;min-height:16px;font-weight:700}',
      '.jtm-pin-section{text-align:left;padding:14px 0;border-top:1px solid #f0ebe2}',
      '.jtm-pin-section:first-of-type{border-top:none;padding-top:4px}',
      '.jtm-pin-section-title{font-weight:700;color:#192e4b;font-size:17.5px;margin:0 0 4px;display:flex;align-items:center;justify-content:space-between}',
      '.jtm-pin-section-status{font-size:15.5px;font-weight:700;padding:3px 10px;border-radius:100px}',
      '.jtm-pin-section-status.set{background:#e9f3ec;color:#2d7a4f}',
      '.jtm-pin-section-status.off{background:#f4ede1;color:#8a6a30}',
      '.jtm-pin-section-note{font-size:15.5px;color:#9a8f82;margin:0 0 10px;line-height:1.5}',
      '.jtm-pin-section-actions{display:flex;gap:8px;flex-wrap:wrap}',
      '.jtm-pin-section-actions button{padding:8px 14px;border-radius:100px;border:none;font-weight:700;font-size:16px;cursor:pointer;font-family:inherit}',
      '.jtm-pin-section-actions .primary{background:#bda070;color:#fff}',
      '.jtm-pin-section-actions .secondary{background:#f0ebe2;color:#192e4b}',
      '.jtm-pin-section-actions .danger{background:#fdf3f3;color:#b84535}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'jtm-ps-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ── Inject the toggle UI ─────────────────────────────────────
  function injectUI() {
    if (document.getElementById('jtm-profile-switcher')) return;
    injectStyles();

    var active = getProfile();
    var host = document.createElement('div');
    host.className = 'jtm-ps-wrap';
    host.id = 'jtm-profile-switcher-wrap';
    host.innerHTML =
      '<span class="jtm-ps-label"><b>Whose entries are you viewing?</b> Switch between profiles:</span>' +
      '<div class="jtm-ps" id="jtm-profile-switcher">' +
        '<button data-p="adult" class="' + (active === 'adult' ? 'on' : '') + '">👤 Adult</button>' +
        '<button data-p="child" class="' + (active === 'child' ? 'on' : '') + '">🧒 Child</button>' +
      '</div>' +
      (active === 'adult' ? '<button class="jtm-pin-manage" id="jtm-pin-manage-btn">🔒 PIN settings</button>' : '');

    // Inject just below the page header (works on journal.html and peace.html)
    var header = document.querySelector('.page-header');
    if (header && header.parentNode) {
      header.parentNode.insertBefore(host, header.nextSibling);
    } else {
      document.body.insertBefore(host, document.body.firstChild);
    }

    var wrap = host.querySelector('.jtm-ps');
    var manageBtn = host.querySelector('#jtm-pin-manage-btn');
    if (manageBtn) manageBtn.addEventListener('click', openPinManager);

    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-p]');
      if (!btn) return;
      var target = btn.getAttribute('data-p');
      if (target === getProfile()) return;

      unlockProfile(target, function (ok) {
        if (ok) { setProfile(target); window.location.reload(); }
      });
    });
  }

  // ── Get user/token once ──────────────────────────────────────
  function getUserToken() {
    try {
      // Preferred: jtm_user JSON { token, email }
      var u = localStorage.getItem('rb_user');
      if (u) {
        var p = JSON.parse(u);
        if (p && p.token) return p.token;
      }
    } catch (e) {}
    try { return localStorage.getItem('rb_token') || null; } catch (e) { return null; }
  }

  // ── Unlock logic (both directions) ───────────────────────────
  function unlockProfile(target, cb) {
    var sessionKey = target === 'adult' ? ADULT_UNLOCKED : CHILD_UNLOCKED;
    try { if (sessionStorage.getItem(sessionKey) === '1') return cb(true); } catch (e) {}

    var token = getUserToken();
    if (!token) return cb(true); // demo / not logged in → no protection

    origFetch('/.netlify/functions/profile-pin', {
      headers: { 'Authorization': 'Bearer ' + token }
    })
    .then(function (r) { return r.json(); })
    .then(function (info) {
      var pinSet = target === 'adult' ? !!info.adultPinSet : !!info.childPinSet;
      // Fallback for old server response (only adult supported)
      if (target === 'adult' && typeof info.adultPinSet === 'undefined' && typeof info.pinSet !== 'undefined') {
        pinSet = !!info.pinSet;
      }
      if (!pinSet) { cb(true); return; }
      showPinPrompt(target, token, cb);
    })
    .catch(function () { cb(true); });
  }

  function showPinPrompt(target, token, cb) {
    var title   = target === 'adult' ? 'Parent PIN' : 'Young person PIN';
    var prompt  = target === 'adult'
      ? 'Enter the 4-digit PIN to switch to the parent profile.'
      : 'Enter the 4-digit Young person PIN to start your session.';
    var overlay = document.createElement('div');
    overlay.className = 'jtm-pin-overlay';
    overlay.innerHTML =
      '<div class="jtm-pin-box">' +
        '<h3>' + title + '</h3>' +
        '<p>' + prompt + '</p>' +
        '<input class="jtm-pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="off" />' +
        '<div class="jtm-pin-err"></div>' +
        '<div class="jtm-pin-btns"><button class="cancel">Cancel</button><button class="ok">Unlock</button></div>' +
      '</div>';
    document.body.appendChild(overlay);

    var input = overlay.querySelector('.jtm-pin-input');
    var err = overlay.querySelector('.jtm-pin-err');
    var sessionKey = target === 'adult' ? ADULT_UNLOCKED : CHILD_UNLOCKED;
    input.focus();

    function done(success) {
      if (success) { try { sessionStorage.setItem(sessionKey, '1'); } catch (e) {} }
      overlay.remove();
      cb(success);
    }

    overlay.querySelector('.cancel').onclick = function () { done(false); };
    overlay.querySelector('.ok').onclick = function () {
      var pin = (input.value || '').trim();
      if (pin.length !== 4) { err.textContent = 'Please enter 4 digits.'; return; }
      origFetch('/.netlify/functions/profile-pin', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: target, action: 'check', pin: pin })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok) done(true);
        else { err.textContent = 'Wrong PIN. Try again.'; input.value = ''; input.focus(); }
      })
      .catch(function () { err.textContent = 'Could not verify. Try again.'; });
    };
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') overlay.querySelector('.ok').click();
    });
  }

  // ── PIN Manager (adult-only): manage both adult + young person PINs ─
  function openPinManager() {
    var token = getUserToken();
    if (!token) { alert('Please log in to manage PINs.'); return; }
    origFetch('/.netlify/functions/profile-pin', {
      headers: { 'Authorization': 'Bearer ' + token }
    })
    .then(function (r) { return r.json(); })
    .then(function (info) { showPinManagerDialog(token, info || {}); })
    .catch(function () { showPinManagerDialog(token, {}); });
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      return d.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
    } catch (e) { return ''; }
  }

  function showPinManagerDialog(token, info) {
    // Back-compat: old server only returns pinSet/updatedAt for adult
    var adultSet = typeof info.adultPinSet !== 'undefined' ? !!info.adultPinSet : !!info.pinSet;
    var childSet = !!info.childPinSet;
    var adultWhen = info.adultUpdatedAt || info.updatedAt || null;
    var childWhen = info.childUpdatedAt || null;

    var overlay = document.createElement('div');
    overlay.className = 'jtm-pin-overlay';
    overlay.innerHTML =
      '<div class="jtm-pin-box" style="width:360px;">' +
        '<h3>PIN settings</h3>' +
        '<p>Protect each profile with a 4-digit PIN. Only the person who knows the PIN can open that profile.</p>' +

        // ── Adult section ───────────────────────────────
        '<div class="jtm-pin-section">' +
          '<div class="jtm-pin-section-title">👤 Parent profile PIN' +
            '<span class="jtm-pin-section-status ' + (adultSet ? 'set' : 'off') + '">' + (adultSet ? 'Active' : 'Not set') + '</span>' +
          '</div>' +
          '<p class="jtm-pin-section-note">Keeps your private journal and Personal Peace entries just for you.' +
            (adultSet && adultWhen ? ' Last changed ' + formatDate(adultWhen) + '.' : '') +
          '</p>' +
          '<div class="jtm-pin-section-actions">' +
            '<button class="primary" data-act="set" data-prof="adult">' + (adultSet ? 'Change PIN' : 'Set PIN') + '</button>' +
            (adultSet ? '<button class="danger" data-act="remove" data-prof="adult">Remove</button>' : '') +
          '</div>' +
        '</div>' +

        // ── Child section ───────────────────────────────
        '<div class="jtm-pin-section">' +
          '<div class="jtm-pin-section-title">🌱 Young person profile PIN' +
            '<span class="jtm-pin-section-status ' + (childSet ? 'set' : 'off') + '">' + (childSet ? 'Active' : 'Not set') + '</span>' +
          '</div>' +
          '<p class="jtm-pin-section-note">Set by the young person. Keeps their journal and sessions private to them, so they can write honestly.' +
            (childSet && childWhen ? ' Last changed ' + formatDate(childWhen) + '.' : '') +
          '</p>' +
          '<div class="jtm-pin-section-actions">' +
            '<button class="primary" data-act="set" data-prof="child">' + (childSet ? 'Change PIN' : 'Set PIN') + '</button>' +
            (childSet ? '<button class="danger" data-act="remove" data-prof="child">Remove</button>' : '') +
          '</div>' +
        '</div>' +

        '<div class="jtm-pin-btns" style="margin-top:14px;"><button class="cancel">Close</button></div>' +
      '</div>';
    document.body.appendChild(overlay);

    overlay.querySelector('.cancel').onclick = function () { overlay.remove(); };
    overlay.querySelectorAll('button[data-act]').forEach(function (b) {
      b.onclick = function () {
        var act = b.getAttribute('data-act');
        var prof = b.getAttribute('data-prof');
        if (act === 'set') showSetPinDialog(token, prof, function () { overlay.remove(); openPinManager(); });
        if (act === 'remove') {
          var label = prof === 'adult' ? 'adult' : 'child';
          var warn = prof === 'adult'
            ? 'Remove the parent PIN? The young person will be able to switch to the parent profile without a PIN.'
            : 'Remove the young person PIN? Anyone using this account will be able to open the young person sessions and journal.';
          if (!confirm(warn)) return;
          origFetch('/.netlify/functions/profile-pin', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ profile: prof, action: 'remove' })
          })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (res && res.ok) { overlay.remove(); openPinManager(); }
            else alert('Could not remove PIN. Try again.');
          })
          .catch(function () { alert('Could not remove PIN. Try again.'); });
        }
      };
    });
  }

  function showSetPinDialog(token, profile, onDone) {
    var label = profile === 'adult' ? 'Parent PIN' : 'Young person PIN';
    var overlay = document.createElement('div');
    overlay.className = 'jtm-pin-overlay';
    overlay.innerHTML =
      '<div class="jtm-pin-box">' +
        '<h3>Set ' + label + '</h3>' +
        '<p>Choose a 4-digit PIN. Write it down somewhere safe — there is no way to recover a forgotten PIN.</p>' +
        '<input class="jtm-pin-input" id="np1" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="New PIN" />' +
        '<input class="jtm-pin-input" id="np2" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="Confirm PIN" />' +
        '<div class="jtm-pin-err" id="np-err"></div>' +
        '<div class="jtm-pin-btns"><button class="cancel">Cancel</button><button class="ok">Save PIN</button></div>' +
      '</div>';
    document.body.appendChild(overlay);

    var p1 = overlay.querySelector('#np1');
    var p2 = overlay.querySelector('#np2');
    var err = overlay.querySelector('#np-err');
    p1.focus();

    overlay.querySelector('.cancel').onclick = function () { overlay.remove(); };
    overlay.querySelector('.ok').onclick = function () {
      var a = (p1.value || '').trim();
      var b = (p2.value || '').trim();
      if (!/^\d{4}$/.test(a)) { err.textContent = 'PIN must be 4 digits.'; return; }
      if (a !== b) { err.textContent = 'PINs do not match.'; return; }

      origFetch('/.netlify/functions/profile-pin', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: profile, action: 'set', pin: a })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok) { overlay.remove(); onDone && onDone(); }
        else err.textContent = (res && res.error) || 'Could not save PIN. Try again.';
      })
      .catch(function () { err.textContent = 'Could not save PIN. Try again.'; });
    };
    [p1, p2].forEach(function (el) {
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') overlay.querySelector('.ok').click();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectUI);
  } else {
    injectUI();
  }
})();
