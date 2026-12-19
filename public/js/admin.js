// Admin panel: overview, users, reports, categories.
import { api } from './api.js';
import { S, go, errToast } from './core.js';
import { esc, icon, avatar, timeAgo, toast, confirmSheet, sheet, debounce, $ } from './ui.js';
import { emptyState } from './components.js';

const TABS = [['', 'Overview', 'dash'], ['users', 'Users', 'users'], ['reports', 'Reports', 'flag'], ['categories', 'Categories', 'grid']];

export async function admin(el, { tab = '' } = {}) {
  el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">Platform control</p><h1 class="display">Admin <em>panel</em></h1></div></div>
    <div class="tabs">${TABS.map(([k, l, i]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${icon(i).replace('class="i', 'style="width:17px" class="i')} ${l}</button>`).join('')}</div>
    <div id="ab" style="margin-top:20px"><div class="spin"></div></div></div>`;
  el.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) go(`/admin${b.dataset.t ? `/${b.dataset.t}` : ''}`); };
  const body = $('#ab', el);
  try { await ({ '': overview, users, reports, categories }[tab] || overview)(body); } catch (e) { body.innerHTML = emptyState('⚠️', 'Could not load', e.message); }
}

const bars = (rows, label) => { const max = Math.max(1, ...rows.map((r) => r.n)); return `<div class="card"><b>${label}</b> <span class="small muted">· last 14 days</span><div class="bars">${rows.map((r) => `<div title="${r.day}: ${r.n}"><span>${r.n || ''}</span><i style="height:${(r.n / max) * 78 + 3}%"></i></div>`).join('')}</div></div>`; };

async function overview(b) {
  const s = await api.get('/admin/stats'), t = s.totals;
  const tiles = [['Members', t.users], ['Demo profiles', t.demo], ['Online now', t.online], ['Active (24h)', t.active24], ['Messages', t.messages], ['Friendships', t.friendships], ['Live stories', t.stories], ['Open reports', t.openReports]];
  b.innerHTML = `<div class="tiles">${tiles.map(([l, v], i) => `<div class="tile" style="${l === 'Open reports' && v ? 'border-color:var(--danger)' : ''}"><small>${l}</small><b>${v}</b></div>`).join('')}</div>
    <div class="charts">${bars(s.signups, 'New sign-ups')}${bars(s.messages, 'Messages sent')}</div>
    <div class="card" style="margin-top:14px"><b>Recent activity</b><ul class="feed">${s.activity.map((a) => `<li><span class="tag ${{ report: 'red', ban: 'red', delete: 'red', signup: 'green', story: 'blue' }[a.kind] || ''}">${a.kind}</span><span class="grow">${esc(a.text)}</span><span class="muted small">${timeAgo(a.created_at)}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>'}</ul></div>`;
}

async function users(b) {
  let q = '', filter = '', page = 1;
  b.innerHTML = `<div class="row wrap" style="margin-bottom:14px"><div class="search grow" style="min-width:220px">${icon('search')}<input id="uq" type="search" placeholder="Search name, email or city" style="height:46px"></div>
    <select class="select" id="uf" style="width:auto;border-radius:99px">${[['', 'All users'], ['real', 'Real members'], ['demo', 'Demo profiles'], ['verified', 'Verified'], ['banned', 'Suspended']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
    <div class="table-wrap"><table><thead><tr><th>User</th><th>City</th><th>Joined</th><th>Status</th><th></th></tr></thead><tbody id="ub"></tbody></table></div><div class="row" style="justify-content:center;margin-top:14px" id="pg"></div>`;
  const load = async () => {
    const r = await api.get(`/admin/users?q=${encodeURIComponent(q)}&filter=${filter}&page=${page}`);
    $('#ub', b).innerHTML = r.users.map((u) => `<tr><td><div class="row">${avatar({ ...u, avatar: u.cover })}<div><b>${esc(u.name)}, ${u.age}</b><div class="small muted">${esc(u.email)}</div></div></div></td>
      <td>${esc((u.city || '').split(',')[0])}</td><td class="small muted" style="white-space:nowrap">${timeAgo(u.created_at)}</td>
      <td>${u.role === 'admin' ? '<span class="tag amber">admin</span> ' : ''}${u.banned ? '<span class="tag red">suspended</span> ' : ''}${u.verified ? '<span class="tag blue">verified</span> ' : ''}${u.demo ? '<span class="tag">demo</span> ' : ''}${u.reports ? `<span class="tag red">${u.reports} report${u.reports > 1 ? 's' : ''}</span>` : ''}</td>
      <td style="white-space:nowrap;text-align:right"><a class="btn btn-sm btn-soft" href="/u/${u.id}" data-link>View</a>
        <button class="btn btn-sm btn-soft" data-v="${u.id}" data-val="${u.verified ? 0 : 1}">${u.verified ? 'Unverify' : 'Verify'}</button>
        ${u.role === 'admin' ? '' : `<button class="btn btn-sm ${u.banned ? 'btn-soft' : 'btn-danger'}" data-ban="${u.id}" data-val="${u.banned ? 0 : 1}">${u.banned ? 'Reinstate' : 'Suspend'}</button>
        <button class="btn btn-sm btn-soft" data-adm="${u.id}">Make admin</button><button class="icon-btn plain" style="display:inline-grid;width:34px;height:34px" data-del="${u.id}" data-name="${esc(u.name)}" aria-label="Delete">${icon('trash')}</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="center muted" style="padding:30px">No users found.</td></tr>';
    $('#pg', b).innerHTML = `<button class="btn btn-sm btn-soft" data-p="-1" ${page === 1 ? 'disabled' : ''}>Prev</button><span class="small muted">Page ${page} · ${r.total} users</span><button class="btn btn-sm btn-soft" data-p="1" ${page * 25 >= r.total ? 'disabled' : ''}>Next</button>`;
  };
  await load();
  $('#uq', b).oninput = debounce((e) => { q = e.target.value; page = 1; load(); }, 300);
  $('#uf', b).onchange = (e) => { filter = e.target.value; page = 1; load(); };
  b.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    try {
      if (t.dataset.p) { page += +t.dataset.p; load(); }
      else if (t.dataset.v) { await api.patch(`/admin/users/${t.dataset.v}`, { verified: !!+t.dataset.val }); load(); }
      else if (t.dataset.ban) { if (+t.dataset.val && !(await confirmSheet({ title: 'Suspend this user?', text: 'They will be signed out and unable to log in.', ok: 'Suspend', danger: true }))) return; await api.patch(`/admin/users/${t.dataset.ban}`, { banned: !!+t.dataset.val }); toast('Updated'); load(); }
      else if (t.dataset.adm) { if (await confirmSheet({ title: 'Grant admin access?', text: 'They will be able to manage users, reports and categories.', ok: 'Make admin' })) { await api.patch(`/admin/users/${t.dataset.adm}`, { role: 'admin' }); load(); } }
      else if (t.dataset.del) { if (await confirmSheet({ title: `Delete ${t.dataset.name}?`, text: 'This permanently erases the account and all of its data.', ok: 'Delete', danger: true })) { await api.del(`/admin/users/${t.dataset.del}`); toast('User deleted'); load(); } }
    } catch (x) { errToast(x); }
  };
}

async function reports(b) {
  let status = 'open';
  const draw = async () => {
    const { reports: rs } = await api.get(`/admin/reports?status=${status}`);
    b.innerHTML = `<div class="tabs" style="margin-bottom:16px"><button data-s="open" class="${status === 'open' ? 'on' : ''}">Open</button><button data-s="closed" class="${status === 'closed' ? 'on' : ''}">Resolved</button></div>
      ${rs.length ? `<div class="list">${rs.map((r) => `<div class="card"><div class="row wrap"><div class="row grow">${avatar(r.target)}<div><b>${esc(r.target.name)}</b> ${r.targetBanned ? '<span class="tag red">suspended</span>' : ''}<div class="small muted">reported by ${esc(r.reporter.name)} · ${timeAgo(r.created_at)}</div></div></div><span class="tag red">${esc(r.reason)}</span></div>
        ${r.details ? `<p style="margin:12px 0 0;padding:12px;border-radius:12px;background:var(--surface2)" class="small">${esc(r.details)}</p>` : ''}
        ${r.status === 'open' ? `<div class="row wrap" style="margin-top:14px"><a class="btn btn-sm btn-ghost" href="/u/${r.target.id}" data-link>View profile</a><button class="btn btn-sm btn-soft" data-a="dismiss" data-id="${r.id}">Dismiss</button><button class="btn btn-sm btn-soft" data-a="warn" data-id="${r.id}">Warn user</button><button class="btn btn-sm btn-danger" data-a="ban" data-id="${r.id}">Suspend user</button></div>` : `<p class="small muted" style="margin-top:10px">${esc(r.resolution)}</p>`}</div>`).join('')}</div>` : emptyState('🛡️', status === 'open' ? 'Inbox zero' : 'Nothing resolved yet', status === 'open' ? 'No open reports. Nice.' : '')}`;
  };
  await draw();
  b.onclick = async (e) => {
    const s = e.target.closest('[data-s]'); if (s) { status = s.dataset.s; return draw(); }
    const a = e.target.closest('[data-a]'); if (!a) return;
    try { await api.patch(`/admin/reports/${a.dataset.id}`, { action: a.dataset.a }); toast('Report updated'); draw(); } catch (x) { errToast(x); }
  };
}

async function categories(b) {
  const draw = async () => {
    const { categories: cs, interests } = await api.get('/admin/categories');
    b.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><p class="muted small">${cs.length} categories · ${interests.length} interests</p><button class="btn btn-primary btn-sm" id="newcat">${icon('plus')} New category</button></div>
      <div class="list">${cs.map((c) => `<div class="card" style="${c.active ? '' : 'opacity:.6'}"><div class="row wrap"><span style="font-size:30px">${esc(c.emoji)}</span><div class="grow"><b>${esc(c.name)}</b><div class="small muted">${esc(c.description)} · ${c.members} member${c.members === 1 ? '' : 's'}</div></div>
        <label class="chk small"><input type="checkbox" class="switch" data-act="${c.id}" ${c.active ? 'checked' : ''}> Visible</label><button class="btn btn-sm btn-soft" data-edit="${c.id}">Edit</button><button class="icon-btn plain" data-delc="${c.id}" aria-label="Delete category">${icon('trash')}</button></div>
        <div class="chips" style="margin-top:12px">${interests.filter((i) => i.category_id === c.id).map((i) => `<span class="chip sm soft">${esc(i.emoji)} ${esc(i.name)} <button data-deli="${i.id}" aria-label="Remove ${esc(i.name)}" style="opacity:.6">${icon('x').replace('class="i', 'style="width:12px" class="i')}</button></span>`).join('')}
        <form class="row" data-addi="${c.id}" style="gap:6px"><input class="input" style="height:28px;padding:0 10px;border-radius:99px;width:130px;font-size:12.5px" placeholder="+ interest" maxlength="30"></form></div></div>`).join('')}</div>`;
    b._cs = cs;
  };
  await draw();
  const form = (c = {}) => {
    const s = sheet(`<div class="sheet-head"><h3>${c.id ? 'Edit' : 'New'} category</h3></div><div class="col" style="gap:12px">
      <div class="row"><div class="field" style="width:90px"><label>Emoji</label><input class="input" id="ce" maxlength="4" value="${esc(c.emoji || '✨')}"></div><div class="field grow"><label>Name</label><input class="input" id="cn" maxlength="40" value="${esc(c.name || '')}"></div></div>
      <div class="field"><label>Description</label><input class="input" id="cd" maxlength="100" value="${esc(c.description || '')}"></div>
      <div class="field"><label>Colour hue (0–360)</label><input type="range" id="ch" min="0" max="360" value="${c.hue ?? 20}"></div><div class="err" role="alert"></div>
      <button class="btn btn-primary btn-lg" id="cs">Save</button></div>`);
    s.root.querySelector('#cs').onclick = async () => {
      const body = { emoji: $('#ce', s.root).value, name: $('#cn', s.root).value, description: $('#cd', s.root).value, hue: +$('#ch', s.root).value };
      try { c.id ? await api.patch(`/admin/categories/${c.id}`, body) : await api.post('/admin/categories', body); s.close(); toast('Saved — members see it after refresh'); draw(); } catch (x) { $('.err', s.root).textContent = x.message; }
    };
  };
  b.onclick = async (e) => {
    if (e.target.closest('#newcat')) return form();
    const ed = e.target.closest('[data-edit]'); if (ed) return form(b._cs.find((c) => c.id == ed.dataset.edit));
    const di = e.target.closest('[data-deli]'); if (di) { await api.del(`/admin/interests/${di.dataset.deli}`).catch(errToast); return draw(); }
    const dc = e.target.closest('[data-delc]'); if (dc && (await confirmSheet({ title: 'Delete category?', text: 'Its interests are removed from every profile too.', ok: 'Delete', danger: true }))) { await api.del(`/admin/categories/${dc.dataset.delc}`).catch(errToast); draw(); }
  };
  b.onchange = async (e) => { if (e.target.dataset.act) { await api.patch(`/admin/categories/${e.target.dataset.act}`, { active: e.target.checked }).catch(errToast); draw(); } };
  b.onsubmit = async (e) => {
    e.preventDefault(); const f = e.target.closest('[data-addi]'); if (!f) return;
    const name = f.querySelector('input').value.trim(); if (!name) return;
    try { await api.post('/admin/interests', { name, category_id: +f.dataset.addi, emoji: '🔹' }); draw(); } catch (x) { errToast(x); }
  };
}
