// Landing page, sign in / sign up, onboarding.
import { api } from './api.js';
import { S, go, connectWS, bus, toggleTheme, setCounts } from './core.js';
import { esc, icon, sheet, $, img, pickFile, compress, toast } from './ui.js';
import { personCard } from './components.js';

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n);

export async function landing(el) {
  let prev = { people: [], members: 0 };
  try { prev = await api.get('/public/preview'); } catch { /* ignore */ }
  const m = prev.members;
  el.innerHTML = `<div class="land view">
    <nav class="land-nav"><a class="logo" href="/" data-link><span class="logo-mark"><svg viewBox="0 0 24 24"><path d="M12 2c.5 3.2-1 4.6-2.4 6.2C8 10 7 11.6 7 14a5 5 0 0 0 10 0c0-1.6-.6-2.8-1.4-3.8-.3 1.2-1 2-2 2.3.5-3.4-.2-7.6-1.6-10.5z"/></svg></span>Ember</a>
      <div class="row"><button class="icon-btn" data-theme aria-label="Toggle theme">${icon('moon')}</button><button class="btn btn-ghost" data-auth="login">Sign in</button><button class="btn btn-primary hide-xs" data-auth="register">Join free</button></div></nav>
    <section class="hero">
      <div>
        <span class="pill"><b>No swiping</b> Real profiles, real conversations</span>
        <h1 class="display">Meet people,<br>not <em>algorithms.</em></h1>
        <p class="lead">Ember is dating without the slot machine. Browse a beautiful grid of real people, filter by what truly matters — interests, lifestyle, location — and start a conversation with anyone, anytime.</p>
        <div class="row wrap"><button class="btn btn-primary btn-lg" data-auth="register">Create your profile</button><button class="btn btn-ghost btn-lg" data-auth="login">I have an account</button></div>
        <p class="small muted" style="margin-top:18px">${m ? `${fmt(m)} people already here · ` : ''}Free to join · 18+ only</p>
      </div>
      <div class="collage" aria-hidden="true">${prev.people.map((p, i) => personCard(p, i)).join('')}</div>
    </section>
    <section class="feat">
      ${[['grid', 'A grid, not a gamble', 'Every profile is visible. Take your time — no one disappears with a flick of the thumb.'],
        ['sliders', 'Search that gets you', 'Age, city, radius, goals and 50+ interests. Find your people on purpose.'],
        ['chat', 'Talk to anyone', 'Message any member with text and photos, with live online status and read receipts.'],
        ['shield', 'Safe by design', 'Verified badges, instant block & report, and a moderation team on call.']]
        .map(([i, t, d]) => `<div class="card"><div class="ficon">${icon(i)}</div><h3>${t}</h3><p class="muted small">${d}</p></div>`).join('')}
    </section>
    <footer class="foot">© ${new Date().getFullYear()} Ember · Made for people who are tired of swiping</footer></div>`;
  el.querySelector('[data-theme]').onclick = toggleTheme;
  el.addEventListener('click', (e) => { const a = e.target.closest('[data-auth]'); if (a) openAuth(a.dataset.auth); });
  if (new URLSearchParams(location.search).get('join')) openAuth('register');
}

function afterAuth(user, counts, isNew) {
  S.me = user; setCounts(counts); connectWS();
  bus.emit('authed');
  if (isNew) { go('/', { replace: true }); onboarding(); } else go(location.pathname === '/' || location.pathname.startsWith('/auth') ? '/' : location.pathname, { replace: true });
}

export function openAuth(mode = 'login') {
  const s = sheet('<div class="auth"></div>');
  const box = $('.auth', s.root);
  const showLogin = () => {
    box.innerHTML = `<div class="sheet-head"><h3 class="display">Welcome back</h3><button class="icon-btn plain" data-close aria-label="Close">${icon('x')}</button></div>
      <form class="col" novalidate style="gap:14px">
        <div class="field"><label for="le">Email</label><input id="le" class="input" type="email" autocomplete="email" required></div>
        <div class="field"><label for="lp">Password</label><input id="lp" class="input" type="password" autocomplete="current-password" required></div>
        <div class="err" role="alert"></div>
        <button class="btn btn-primary btn-lg btn-block">Sign in</button>
        <p class="center small muted">New to Ember? <a href="#" data-sw="register" style="color:var(--brand);font-weight:700">Create an account</a></p></form>`;
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('.btn'), err = $('.err', box);
      btn.disabled = true; err.textContent = '';
      try {
        const r = await api.post('/auth/login', { email: $('#le', box).value, password: $('#lp', box).value });
        s.close();
        const c = await api.get('/me');
        afterAuth(r.user, c.counts, false);
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    };
  };
  let step = 1; const d = { gender: 'woman' };
  const showRegister = () => {
    const steps = `<div class="steps"><i class="on"></i><i class="${step > 1 ? 'on' : ''}"></i></div>`;
    const head = `<div class="sheet-head"><h3 class="display">${step === 1 ? 'Create your account' : 'A little about you'}</h3><button class="icon-btn plain" data-close aria-label="Close">${icon('x')}</button></div>`;
    if (step === 1) {
      box.innerHTML = `${head}${steps}<form class="col" novalidate style="gap:14px">
        <div class="field"><label for="rn">First name</label><input id="rn" class="input" autocomplete="given-name" maxlength="40" value="${esc(d.name || '')}"></div>
        <div class="field"><label for="re">Email</label><input id="re" class="input" type="email" autocomplete="email" value="${esc(d.email || '')}"></div>
        <div class="field"><label for="rp">Password</label><input id="rp" class="input" type="password" autocomplete="new-password" placeholder="At least 8 characters"></div>
        <div class="err" role="alert"></div>
        <button class="btn btn-primary btn-lg btn-block">Continue</button>
        <p class="center small muted">Already a member? <a href="#" data-sw="login" style="color:var(--brand);font-weight:700">Sign in</a></p></form>`;
      box.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        d.name = $('#rn', box).value.trim(); d.email = $('#re', box).value.trim(); d.password = $('#rp', box).value;
        const err = $('.err', box);
        if (d.name.length < 2) return (err.textContent = 'Please enter your first name.');
        if (!/^\S+@\S+\.\S+$/.test(d.email)) return (err.textContent = 'Enter a valid email address.');
        if (d.password.length < 8) return (err.textContent = 'Password must be at least 8 characters.');
        step = 2; showRegister();
      };
    } else {
      const maxDob = new Date(Date.now() - 18 * 365.25 * 864e5).toISOString().slice(0, 10);
      box.innerHTML = `${head}${steps}<form class="col" novalidate style="gap:14px">
        <div class="field"><label for="rd">Date of birth</label><input id="rd" class="input" type="date" max="${maxDob}" min="1920-01-01" value="${esc(d.birthdate || '')}"><span class="tiny muted">You must be 18+. Your birthday is never shown — only your age.</span></div>
        <div class="field"><label>I am</label><div class="seg" id="rg">${[['woman', 'Woman'], ['man', 'Man'], ['nonbinary', 'Non-binary']].map(([v, l]) => `<button type="button" data-g="${v}" class="${d.gender === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="field"><label for="rc">City</label><input id="rc" class="input" list="cities" placeholder="Start typing your city…" value="${esc(d.city || '')}" autocomplete="off"><datalist id="cities">${S.meta.cities.map((c) => `<option value="${esc(c.label)}">`).join('')}</datalist></div>
        <label class="chk small muted"><input type="checkbox" id="rt" class="switch"> <span>I'm 18 or older and agree to the community guidelines.</span></label>
        <div class="err" role="alert"></div>
        <div class="row"><button type="button" class="btn btn-soft" data-back>Back</button><button class="btn btn-primary btn-lg grow">Join Ember</button></div></form>`;
      box.querySelector('#rg').onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b) return; d.gender = b.dataset.g; box.querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('on', x === b)); };
      box.querySelector('[data-back]').onclick = () => { d.birthdate = $('#rd', box).value; d.city = $('#rc', box).value; step = 1; showRegister(); };
      box.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        d.birthdate = $('#rd', box).value; d.city = $('#rc', box).value.trim();
        const err = $('.err', box), btn = e.target.querySelector('.btn-lg');
        if (!d.birthdate) return (err.textContent = 'Enter your date of birth.');
        if (!S.meta.cities.some((c) => c.label === d.city)) return (err.textContent = 'Pick your city from the suggestions.');
        if (!$('#rt', box).checked) return (err.textContent = 'Please confirm you are 18+ to continue.');
        btn.disabled = true; err.textContent = '';
        try {
          const r = await api.post('/auth/register', d);
          s.close(); afterAuth(r.user, { messages: 0, notifications: 0, requests: 0 }, true);
        } catch (x) { err.textContent = x.message; btn.disabled = false; }
      };
    }
  };
  box.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-sw]');
    if (sw) { e.preventDefault(); sw.dataset.sw === 'login' ? showLogin() : ((step = 1), showRegister()); }
  });
  mode === 'register' ? showRegister() : showLogin();
}

// First-run: add a photo and choose interests.
export function onboarding() {
  let photo = null; const picked = new Set();
  const cats = S.meta.categories.map((c) => ({ ...c, items: S.meta.interests.filter((i) => i.category_id === c.id) }));
  const s = sheet(`<div class="sheet-head"><h3 class="display">Make it yours ✨</h3></div>
    <p class="muted small" style="margin:-8px 0 14px">Profiles with a photo and interests get far more conversations.</p>
    <div class="row" style="gap:16px;margin-bottom:18px"><button class="av xl" id="ob-photo" aria-label="Add a photo" style="border:2px dashed var(--line)">${icon('camera')}</button>
      <div><b>Add your best photo</b><p class="small muted">A clear, smiling shot works best.</p></div></div>
    <div class="label" style="margin-bottom:8px">Pick at least 3 interests <span id="ob-n" class="muted">(0)</span></div>
    <div style="max-height:34vh;overflow:auto;margin:0 -4px;padding:0 4px">${cats.map((c) => `<div class="cat-group"><span class="label">${c.emoji} ${esc(c.name)}</span><div class="chips">${c.items.map((i) => `<button class="chip sm" data-i="${i.id}">${i.emoji} ${esc(i.name)}</button>`).join('')}</div></div>`).join('')}</div>
    <div class="row" style="margin-top:20px"><button class="btn btn-soft" data-close>Skip</button><button class="btn btn-primary grow" id="ob-done">Start exploring</button></div>`, { wide: true });
  s.root.querySelector('#ob-photo').onclick = async () => {
    const f = await pickFile(); if (!f) return;
    try {
      const { file } = await api.upload(await compress(f));
      photo = file;
      Object.assign(s.root.querySelector('#ob-photo'), { innerHTML: '' }).style.cssText = `background:url('${img(file)}') center/cover;border:0`;
    } catch (e) { toast(e.message, { error: true }); }
  };
  s.root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const id = Number(b.dataset.i); picked.has(id) ? picked.delete(id) : picked.size < 12 && picked.add(id);
    b.classList.toggle('on', picked.has(id)); s.root.querySelector('#ob-n').textContent = `(${picked.size})`;
  });
  s.root.querySelector('#ob-done').onclick = async () => {
    try {
      if (photo) await api.post('/me/photos', { file: photo });
      if (picked.size) await api.put('/me/interests', { ids: [...picked] });
      const r = await api.get('/me'); S.me = r.user;
    } catch (e) { toast(e.message, { error: true }); }
    s.close(); bus.emit('route');
  };
}
