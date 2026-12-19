// Profile view, edit profile, settings.
import { api } from './api.js';
import { S, go, errToast, bus, toggleTheme, disconnectWS } from './core.js';
import { esc, icon, img, avatar, verifiedBadge, sheet, confirmSheet, pickFile, compress, toast, presence, $ } from './ui.js';
import { relationButtons, emptyState } from './components.js';

const GENDER = { man: 'Man', woman: 'Woman', nonbinary: 'Non-binary', other: 'Other' };

export async function profileView(el, id) {
  el.innerHTML = '<div class="view"><div class="spin"></div></div>';
  let p;
  try { ({ person: p } = await api.get(`/people/${id}`)); } catch (e) { el.innerHTML = `<div class="view">${emptyState('🫥', 'Profile unavailable', e.message, '<a class="btn btn-primary" href="/" data-link>Back to discover</a>')}</div>`; return; }
  const mine = p.id === S.me.id;
  const photos = p.photos.length ? p.photos : [{ file: null }];
  const kv = [['Job', p.job], ['Education', p.education], ['Height', p.height && `${p.height} cm`], ['Gender', GENDER[p.gender]], ['Smoking', p.smoking], ['Drinking', p.drinking]].filter(([, v]) => v);
  const shared = new Set(p.shared);
  const draw = () => {
    el.innerHTML = `<div class="view"><button class="crumbs" data-back>${icon('chevL')} Back</button>
    <div class="profile">
      <div class="gallery"><div class="gal-main">
        <div class="gal-scroll" id="gs">${photos.map((ph) => (ph.file ? `<img src="${img(ph.file)}" alt="${esc(p.name)}'s photo" loading="lazy">` : '<div style="flex:0 0 100%;background:var(--grad)"></div>')).join('')}</div>
        ${photos.length > 1 ? `<div class="gal-dots">${photos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div><button class="gal-nav l" data-g="-1" aria-label="Previous photo">${icon('chevL')}</button><button class="gal-nav r" data-g="1" aria-label="Next photo">${icon('chevR')}</button>` : ''}
      </div>${photos.length > 1 ? `<div class="thumbs">${photos.map((ph, i) => `<button class="${i ? '' : 'on'}" data-t="${i}" aria-label="Photo ${i + 1}"><img src="${img(ph.file)}" alt=""></button>`).join('')}</div>` : ''}</div>
      <div class="col" style="gap:18px">
        <div class="row" style="align-items:flex-start;gap:14px"><div class="grow">
          <h1 class="pf-name display">${esc(p.name)}, ${p.age}${p.verified ? verifiedBadge() : ''}</h1>
          <div class="row wrap small muted" style="margin-top:8px;gap:6px 14px"><span class="row" style="gap:5px">${icon('pin').replace('class="i', 'style="width:15px" class="i')}${esc(p.city || '')}${p.distance != null ? ` · ${p.distance} km away` : ''}</span>
            <span class="row" style="gap:6px"><i class="dot ${p.online ? 'on' : ''}" data-online-id="${p.id}" style="border:0"></i>${presence(p)}</span></div></div>
          ${mine ? '' : `<div class="meter" style="--p:${p.match}" title="Compatibility"><b>${p.match}%</b><small>MATCH</small></div>`}</div>
        ${p.goal_label ? `<div class="chips"><span class="chip soft">${icon('heart').replace('class="i', 'style="width:15px" class="i')} ${esc(p.goal_label)}</span>${p.story ? '<span class="chip soft">✨ Has a story</span>' : ''}</div>` : ''}
        <div class="actionbar sticky">${mine ? `<a class="btn btn-primary" href="/me" data-link>${icon('edit')} Edit profile</a>` : `
          <button class="btn btn-primary" data-msg="${p.id}">${icon('chat')} Message</button><span id="rel" class="row" style="display:contents">${relationButtons(p)}</span>
          <button class="icon-btn heart-lg" data-like="${p.id}" aria-label="Like" style="flex:none"><span style="color:${p.liked ? 'var(--brand)' : 'inherit'}">${icon('heart', p.liked ? 'fill' : '')}</span></button>
          <div style="position:relative;flex:none"><button class="icon-btn" id="more" aria-label="More">${icon('more')}</button></div>`}</div>
        ${p.theyLikeMe && !mine ? `<div class="nudge" style="margin:0"><span style="font-size:22px">💘</span><b>${esc(p.name)} liked your profile</b></div>` : ''}
        ${p.bio ? `<div><div class="label" style="margin-bottom:6px">About</div><p style="font-size:16.5px;white-space:pre-wrap">${esc(p.bio)}</p></div>` : ''}
        ${p.prompt_q && p.prompt_a ? `<div class="prompt"><small>${esc(p.prompt_q)}</small><p>${esc(p.prompt_a)}</p></div>` : ''}
        ${kv.length ? `<div class="kv">${kv.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
        ${p.interests.length ? `<div><div class="label" style="margin-bottom:8px">Interests ${shared.size && !mine ? `<span style="color:var(--brand);text-transform:none;letter-spacing:0">· ${shared.size} in common</span>` : ''}</div><div class="chips">${p.interests.map((i) => `<span class="chip ${shared.has(i.name) ? 'shared' : 'soft'}">${i.emoji} ${esc(i.name)}</span>`).join('')}</div></div>` : ''}
        ${!mine ? `<div><div class="label" style="margin-bottom:8px">${p.mutual ? `${p.mutual} mutual friend${p.mutual > 1 ? 's' : ''}` : 'Friends'} <span class="muted" style="text-transform:none;letter-spacing:0">· ${p.friendCount} total</span></div>
          ${p.mutualFriends.length ? `<div class="row wrap">${p.mutualFriends.map((m) => `<a class="chip soft" href="/u/${m.id}" data-link style="padding-left:4px">${avatar(m, 'sm')} ${esc(m.name)}</a>`).join('')}</div>` : '<p class="small muted">No friends in common yet.</p>'}</div>` : ''}
      </div></div></div>`;
    bind();
  };
  function bind() {
    $('[data-back]', el).onclick = () => (history.length > 1 ? history.back() : go('/'));
    const gs = $('#gs', el);
    const dots = [...el.querySelectorAll('.gal-dots i')], thumbs = [...el.querySelectorAll('.thumbs button')];
    const idx = () => Math.round(gs.scrollLeft / gs.clientWidth);
    gs.onscroll = () => { const i = idx(); dots.forEach((d, k) => d.classList.toggle('on', k === i)); thumbs.forEach((t, k) => t.classList.toggle('on', k === i)); };
    const to = (i) => gs.scrollTo({ left: Math.max(0, Math.min(photos.length - 1, i)) * gs.clientWidth });
    el.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => to(idx() + Number(b.dataset.g))));
    thumbs.forEach((t) => (t.onclick = () => to(Number(t.dataset.t))));
    // heart state for lg button
    el.querySelector('.heart-lg')?.addEventListener('click', () => setTimeout(() => {
      const on = document.querySelector(`[data-like="${p.id}"]`)?.classList.contains('on');
      const b = el.querySelector('.heart-lg span'); if (b) { b.style.color = on ? 'var(--brand)' : 'inherit'; b.innerHTML = icon('heart', on ? 'fill' : ''); }
    }, 500));
    el.onclick = async (e) => {
      const rel = $('#rel', el);
      const act = async (fn) => { try { const r = await fn(); p.relation = r.relation; rel.innerHTML = relationButtons(p); } catch (x) { errToast(x); } };
      if (e.target.closest('[data-addfriend]')) { await act(() => api.post(`/friends/${p.id}`)); toast(`Friend request sent to ${p.name}`); }
      else if (e.target.closest('[data-accept]')) { await act(() => api.post(`/friends/${p.id}/accept`)); toast(`You and ${p.name} are now friends 🎉`); }
      else if (e.target.closest('[data-unfriend]')) {
        const ok = p.relation !== 'friends' || (await confirmSheet({ title: `Remove ${p.name}?`, text: 'You will no longer be friends.', ok: 'Remove', danger: true }));
        if (ok) await act(() => api.del(`/friends/${p.id}`));
      } else if (e.target.closest('#more')) moreMenu(e.target.closest('#more'));
    };
  }
  function moreMenu(btn) {
    el.querySelector('.menu')?.remove();
    const m = document.createElement('div'); m.className = 'menu';
    m.innerHTML = `<button data-rep>${icon('flag')} Report profile</button><button class="danger" data-blk>${icon('ban')} ${p.blocked ? 'Unblock' : 'Block'} ${esc(p.name)}</button>`;
    btn.parentElement.append(m);
    const away = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', away, true); } };
    setTimeout(() => document.addEventListener('click', away, true));
    m.onclick = async (e) => {
      m.remove();
      if (e.target.closest('[data-rep]')) reportSheet(p);
      if (e.target.closest('[data-blk]')) {
        if (!p.blocked && !(await confirmSheet({ title: `Block ${p.name}?`, text: "They won't be able to see your profile or message you, and you'll be removed from each other's friends.", ok: 'Block', danger: true }))) return;
        try { const r = await api.post(`/block/${p.id}`); toast(r.blocked ? `${p.name} blocked` : `${p.name} unblocked`); if (r.blocked) go('/'); else p.blocked = false; } catch (x) { errToast(x); }
      }
    };
  }
  draw();
}

export function reportSheet(p) {
  const s = sheet(`<div class="sheet-head"><h3>Report ${esc(p.name)}</h3><button class="icon-btn plain" data-close aria-label="Close">${icon('x')}</button></div>
    <p class="muted small" style="margin-bottom:14px">Reports are confidential and reviewed by our team.</p>
    <div class="col" style="gap:8px" id="rs">${S.meta.reportReasons.map((r, i) => `<label class="li click" style="padding:12px 14px"><input type="radio" name="r" value="${esc(r)}" ${i ? '' : 'checked'}> <span>${esc(r)}</span></label>`).join('')}</div>
    <div class="field" style="margin:14px 0"><textarea class="textarea" id="rd" maxlength="600" placeholder="Anything else we should know? (optional)"></textarea></div>
    <button class="btn btn-danger btn-lg btn-block" id="send">Submit report</button>`);
  s.root.querySelector('#send').onclick = async (e) => {
    e.target.disabled = true;
    try { await api.post('/report', { userId: p.id, reason: s.root.querySelector('input[name=r]:checked').value, details: s.root.querySelector('#rd').value }); s.close(); toast('Thanks — our team will review this.'); } catch (x) { errToast(x); e.target.disabled = false; }
  };
}

// ---------------- edit profile ----------------
function completeness(u) {
  const checks = [u.photos.length > 0, u.photos.length >= 3, u.bio.length >= 30, u.interests.length >= 3, !!u.job, !!(u.prompt_q && u.prompt_a), !!u.height, !!u.education];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}
export async function editProfile(el) {
  let u = S.me, picked = new Set(u.interests);
  const draw = () => {
    const pct = completeness(u);
    el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">Your profile is ${pct}% complete</p><h1 class="display">Edit <em>profile</em></h1></div>
      <div class="row"><a class="btn btn-ghost" href="/u/${u.id}" data-link>${icon('eye')} Preview</a><a class="btn btn-soft" href="/settings" data-link>${icon('settings')} Settings</a></div></div>
      <div class="progress" style="margin-bottom:22px"><i style="width:${pct}%"></i></div>
      <div class="col" style="gap:18px;max-width:860px">
      <section class="card"><div class="section-title" style="margin:0 0 14px">Photos <span class="small muted">${u.photos.length}/6 · first photo is your main</span></div>
        <div class="photo-grid">${Array.from({ length: 6 }, (_, i) => { const ph = u.photos[i]; return ph
          ? `<div class="ph filled"><img src="${img(ph.file)}" alt=""><button class="x" data-delph="${ph.id}" aria-label="Remove photo">${icon('x')}</button>${i === 0 ? '<span class="main-tag">MAIN</span>' : `<button class="mk" data-main="${ph.id}">Make main</button>`}</div>`
          : `<button class="ph" data-addph aria-label="Add photo">${icon('plus')}</button>`; }).join('')}</div></section>
      <form class="card form-grid" id="basics" novalidate>
        <div class="section-title" style="margin:0">The basics</div>
        <div class="form-grid two"><div class="field"><label for="n">First name</label><input id="n" class="input" maxlength="40" value="${esc(u.name)}"></div>
          <div class="field"><label for="b">Date of birth</label><input id="b" class="input" type="date" value="${esc(u.birthdate)}"></div>
          <div class="field"><label for="g">Gender</label><select id="g" class="select">${Object.entries(GENDER).map(([k, v]) => `<option value="${k}" ${u.gender === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label for="sm">Show me</label><select id="sm" class="select">${[['everyone', 'Everyone'], ['women', 'Women'], ['men', 'Men']].map(([k, v]) => `<option value="${k}" ${u.show_me === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label for="c">City</label><input id="c" class="input" list="cl" value="${esc(u.city)}" autocomplete="off"><datalist id="cl">${S.meta.cities.map((c) => `<option value="${esc(c.label)}">`).join('')}</datalist></div>
          <div class="field"><label for="go">Looking for</label><select id="go" class="select">${Object.entries(S.meta.goals).map(([k, v]) => `<option value="${k}" ${u.goal === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
        <div class="field"><label for="bio">About me <span class="muted" id="bc" style="text-transform:none">${u.bio.length}/500</span></label><textarea id="bio" class="textarea" maxlength="500" placeholder="What makes you, you?">${esc(u.bio)}</textarea></div>
        <div class="form-grid two"><div class="field"><label for="job">Job</label><input id="job" class="input" maxlength="60" value="${esc(u.job)}"></div>
          <div class="field"><label for="edu">Education</label><input id="edu" class="input" maxlength="60" value="${esc(u.education)}"></div>
          <div class="field"><label for="h">Height (cm)</label><input id="h" class="input" type="number" min="120" max="230" value="${u.height ?? ''}"></div>
          <div class="field"><label for="sk">Smoking</label><select id="sk" class="select">${['', 'never', 'sometimes', 'often'].map((v) => `<option value="${v}" ${u.smoking === v ? 'selected' : ''}>${v || '—'}</option>`).join('')}</select></div>
          <div class="field"><label for="dr">Drinking</label><select id="dr" class="select">${['', 'never', 'rarely', 'socially', 'often'].map((v) => `<option value="${v}" ${u.drinking === v ? 'selected' : ''}>${v || '—'}</option>`).join('')}</select></div></div>
        <div class="field"><label for="pq">Conversation starter</label><select id="pq" class="select"><option value="">—</option>${S.meta.prompts.map((p) => `<option ${u.prompt_q === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <textarea id="pa" class="textarea" style="min-height:70px;margin-top:8px" maxlength="200" placeholder="Your answer">${esc(u.prompt_a)}</textarea></div>
        <div class="err" role="alert"></div><button class="btn btn-primary btn-lg">Save changes</button></form>
      <section class="card"><div class="section-title" style="margin:0 0 4px">Interests <span class="small muted" id="ic">${picked.size}/12</span></div>
        ${S.meta.categories.map((c) => `<div class="cat-group"><span class="label" style="text-transform:none;letter-spacing:0;font-size:13px">${c.emoji} ${esc(c.name)}</span><div class="chips">${S.meta.interests.filter((i) => i.category_id === c.id).map((i) => `<button class="chip sm ${picked.has(i.id) ? 'on' : ''}" data-i="${i.id}">${i.emoji} ${esc(i.name)}</button>`).join('')}</div></div>`).join('')}
        <button class="btn btn-primary" style="margin-top:18px" id="saveint">Save interests</button></section></div></div>`;
    bind();
  };
  const reload = (user) => { u = S.me = user; draw(); };
  function bind() {
    $('#bio', el).oninput = (e) => ($('#bc', el).textContent = `${e.target.value.length}/500`);
    $('#basics', el).onsubmit = async (e) => {
      e.preventDefault();
      const v = (id) => $(`#${id}`, el).value, err = $('.err', el), btn = e.target.querySelector('.btn-lg');
      btn.disabled = true; err.textContent = '';
      try {
        const r = await api.patch('/me', { name: v('n'), birthdate: v('b'), gender: v('g'), show_me: v('sm'), city: v('c'), goal: v('go'), bio: v('bio'), job: v('job'), education: v('edu'), height: v('h'), smoking: v('sk'), drinking: v('dr'), prompt_q: v('pq'), prompt_a: v('pa') });
        toast('Profile saved ✨'); S.me = u = r.user; draw();
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    };
    $('#saveint', el).onclick = async () => { try { await api.put('/me/interests', { ids: [...picked] }); S.me.interests = [...picked]; toast('Interests saved'); } catch (x) { errToast(x); } };
    el.onclick = async (e) => {
      const ib = e.target.closest('[data-i]');
      if (ib) { const id = +ib.dataset.i; if (picked.has(id)) picked.delete(id); else if (picked.size < 12) picked.add(id); else return toast('Up to 12 interests'); ib.classList.toggle('on', picked.has(id)); $('#ic', el).textContent = `${picked.size}/12`; return; }
      try {
        if (e.target.closest('[data-addph]')) {
          const f = await pickFile(); if (!f) return;
          toast('Uploading…', { ms: 1500 });
          const { file } = await api.upload(await compress(f));
          reload((await api.post('/me/photos', { file })).user);
        }
        const d = e.target.closest('[data-delph]'); if (d) reload((await api.del(`/me/photos/${d.dataset.delph}`)).user);
        const m = e.target.closest('[data-main]'); if (m) { reload((await api.post(`/me/photos/${m.dataset.main}/primary`)).user); toast('Main photo updated'); }
      } catch (x) { errToast(x); }
    };
  }
  draw();
}

// ---------------- settings ----------------
export async function settings(el) {
  let blocked = [];
  try { blocked = (await api.get('/blocks')).blocked; } catch { /* ignore */ }
  el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">${esc(S.me.email)}</p><h1 class="display">Settings</h1></div></div>
    <div class="col" style="gap:16px;max-width:620px">
      <section class="card row"><div class="grow"><b>Appearance</b><p class="small muted">Switch between light and dark.</p></div><button class="btn btn-soft" id="th">${icon('moon')} Toggle theme</button></section>
      <form class="card form-grid" id="pw"><b>Change password</b><div class="field"><label for="p1">Current password</label><input id="p1" type="password" class="input" autocomplete="current-password"></div>
        <div class="field"><label for="p2">New password</label><input id="p2" type="password" class="input" autocomplete="new-password" placeholder="At least 8 characters"></div><div class="err" role="alert"></div><button class="btn btn-primary">Update password</button></form>
      <section class="card"><b>Blocked people</b><div class="list" style="margin-top:12px" id="bl">${blocked.map((b) => `<div class="li">${avatar(b)}<div class="grow t">${esc(b.name)}</div><button class="btn btn-sm btn-soft" data-unb="${b.id}">Unblock</button></div>`).join('') || '<p class="small muted">You haven\'t blocked anyone.</p>'}</div></section>
      <section class="card col"><button class="btn btn-soft" id="out">${icon('logout')} Sign out</button><button class="btn btn-danger" id="del">${icon('trash')} Delete my account</button></section></div></div>`;
  $('#th', el).onclick = toggleTheme;
  $('#pw', el).onsubmit = async (e) => {
    e.preventDefault(); const err = $('.err', el);
    try { await api.post('/me/password', { current: $('#p1', el).value, next: $('#p2', el).value }); toast('Password updated'); e.target.reset(); err.textContent = ''; } catch (x) { err.textContent = x.message; }
  };
  $('#bl', el).onclick = async (e) => { const b = e.target.closest('[data-unb]'); if (b) { await api.post(`/block/${b.dataset.unb}`).catch(errToast); b.closest('.li').remove(); } };
  $('#out', el).onclick = () => bus.emit('logout');
  $('#del', el).onclick = () => {
    const s = sheet(`<div class="sheet-head"><h3>Delete account</h3></div><p class="muted small">This permanently removes your profile, photos, messages and friends. Enter your password to confirm.</p>
      <div class="field" style="margin:16px 0"><input class="input" type="password" id="dp" placeholder="Password"></div><div class="err" role="alert"></div>
      <div class="row"><button class="btn btn-soft grow" data-close>Cancel</button><button class="btn btn-danger grow" id="dgo">Delete forever</button></div>`);
    s.root.querySelector('#dgo').onclick = async () => {
      try { await api.del('/me', { password: s.root.querySelector('#dp').value }); s.close(); bus.emit('signedout'); toast('Your account has been deleted.'); } catch (x) { s.root.querySelector('.err').textContent = x.message; }
    };
  };
}
