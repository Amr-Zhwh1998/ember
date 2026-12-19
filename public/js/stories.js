// Stories: rail, full-screen viewer (24h expiry handled server-side), composer.
import { api } from './api.js';
import { S, go, errToast } from './core.js';
import { esc, icon, img, avatar, timeAgo, sheet, pickFile, compress, toast, confirmSheet } from './ui.js';

let groups = [];

export async function storiesRail(host) {
  host.innerHTML = `<div class="stories" aria-label="Stories">${ringBtn('mine')}</div>`;
  try {
    ({ stories: groups } = await api.get('/stories'));
  } catch { groups = []; }
  paintRail(host);
}
const ringBtn = () => `<button class="story" data-compose><span class="ring add" style="position:relative"><span class="av" style="background-image:url('${img(S.me.photos[0]?.file)}')">${S.me.photos[0] ? '' : esc(S.me.name[0])}</span><span class="add-plus">${icon('plus')}</span></span><span class="ellipsis">Your story</span></button>`;
function paintRail(host) {
  const others = groups.map((g, i) => ({ g, i }));
  const mine = others.find((x) => x.g.mine);
  host.innerHTML = `<div class="stories">${mine
    ? `<button class="story" data-story="${mine.i}"><span class="ring ${mine.g.allSeen ? 'seen' : ''}" style="position:relative"><span class="av" style="background-image:url('${img(mine.g.user.avatar)}')"></span><span class="add-plus" data-compose>${icon('plus')}</span></span><span class="ellipsis">Your story</span></button>`
    : ringBtn()}
    ${others.filter((x) => !x.g.mine).map(({ g, i }) => `<button class="story" data-story="${i}"><span class="ring ${g.allSeen ? 'seen' : ''}">${avatar(g.user)}</span><span class="ellipsis">${esc(g.user.name)}</span></button>`).join('')}</div>`;
  host.onclick = (e) => {
    if (e.target.closest('[data-compose]')) { e.stopPropagation(); return composeStory(() => storiesRail(host)); }
    const b = e.target.closest('[data-story]');
    if (b) openViewer(Number(b.dataset.story), () => paintRail(host));
  };
}

export async function composeStory(done) {
  const f = await pickFile(); if (!f) return;
  let blob;
  try { blob = await compress(f, 1400); } catch (e) { return errToast(e); }
  const url = URL.createObjectURL(blob);
  const s = sheet(`<div class="sheet-head"><h3>New story</h3><button class="icon-btn plain" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="compose-story" style="background-image:url('${url}');border-style:solid"></div>
    <div class="field"><input class="input" id="cap" maxlength="140" placeholder="Add a caption…"></div>
    <p class="tiny muted" style="margin:10px 0 16px">${icon('eye').replace('class="i', 'style="width:14px;vertical-align:-3px" class="i')} Disappears after 24 hours.</p>
    <button class="btn btn-primary btn-lg btn-block" id="share">Share story</button>`, { onClose: () => URL.revokeObjectURL(url) });
  s.root.querySelector('#share').onclick = async (e) => {
    e.target.disabled = true;
    try {
      const { file } = await api.upload(blob);
      await api.post('/stories', { file, caption: s.root.querySelector('#cap').value });
      s.close(); toast('Story shared ✨'); done?.();
    } catch (x) { errToast(x); e.target.disabled = false; }
  };
}

function openViewer(gi, onDone) {
  let ii = Math.max(0, groups[gi].items.findIndex((i) => !i.seen));
  const el = document.createElement('div');
  el.className = 'sv';
  document.body.append(el);
  document.body.style.overflow = 'hidden';
  const close = () => { el.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', key); onDone?.(); };
  const next = () => { if (ii < groups[gi].items.length - 1) { ii++; show(); } else if (gi < groups.length - 1) { gi++; ii = Math.max(0, groups[gi].items.findIndex((i) => !i.seen)); show(); } else close(); };
  const prev = () => { if (ii > 0) { ii--; show(); } else if (gi > 0) { gi--; ii = 0; show(); } else show(); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
  document.addEventListener('keydown', key);

  function show() {
    const g = groups[gi], it = g.items[ii];
    it.seen = true; g.allSeen = g.items.every((x) => x.seen);
    if (!g.mine) api.post(`/stories/${it.id}/view`).catch(() => {});
    el.innerHTML = `<button class="sv-x" aria-label="Close">${icon('x')}</button><div class="sv-box">
      <img class="pic" src="${img(it.file)}" alt="Story by ${esc(g.user.name)}">
      <div class="sv-bars">${g.items.map((_, k) => `<i class="${k < ii ? 'done' : k === ii ? 'cur' : ''}"><b></b></i>`).join('')}</div>
      <div class="sv-head">${avatar(g.user)}<div class="grow"><b>${esc(g.mine ? 'Your story' : g.user.name)}</b> <span style="opacity:.75;font-size:13px">${timeAgo(it.created_at)}</span></div>
        ${g.mine ? `<button data-del aria-label="Delete story">${icon('trash')}</button>` : ''}<button data-x aria-label="Close">${icon('x')}</button></div>
      <div class="sv-tap l"></div><div class="sv-tap r"></div>
      ${it.caption ? `<div class="sv-cap">${esc(it.caption)}</div>` : ''}
      <div class="sv-foot">${g.mine ? `<button class="btn btn-soft btn-sm" data-views style="background:rgba(255,255,255,.2);color:#fff">${icon('eye')} Seen by…</button>`
        : `<form class="row grow" style="gap:8px"><input placeholder="Reply to ${esc(g.user.name)}…" maxlength="500" aria-label="Reply"><button class="send" aria-label="Send reply">${icon('send')}</button></form>`}</div></div>`;
    const bar = el.querySelector('.sv-bars .cur b');
    bar?.addEventListener('animationend', next);
    el.querySelector('.sv-x').onclick = close; el.querySelector('[data-x]').onclick = close;
    el.querySelector('.sv-tap.l').onclick = prev; el.querySelector('.sv-tap.r').onclick = next;
    const hold = (on) => el.classList.toggle('paused', on);
    const box = el.querySelector('.sv-box');
    box.addEventListener('pointerdown', (e) => { if (!e.target.closest('input,button')) hold(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => box.addEventListener(ev, () => hold(false)));
    el.querySelector('.sv-foot input')?.addEventListener('focus', () => hold(true));
    el.querySelector('.sv-foot input')?.addEventListener('blur', () => hold(false));
    el.querySelector('form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input'), text = inp.value.trim();
      if (!text) return;
      try { await api.post(`/messages/${g.user.id}`, { body: `↩️ Replied to your story: ${text}` }); inp.value = ''; toast(`Reply sent to ${g.user.name}`); inp.blur(); } catch (x) { errToast(x); }
    });
    el.querySelector('[data-del]')?.addEventListener('click', async () => {
      hold(true);
      if (!(await confirmSheet({ title: 'Delete this story?', text: 'It will be removed right away.', ok: 'Delete', danger: true }))) return hold(false);
      await api.del(`/stories/${it.id}`).catch(errToast);
      g.items.splice(ii, 1);
      if (!g.items.length) { groups.splice(gi, 1); return close(); }
      ii = Math.min(ii, g.items.length - 1); show();
    });
    el.querySelector('[data-views]')?.addEventListener('click', async () => {
      hold(true);
      const { viewers } = await api.get(`/stories/${it.id}/viewers`).catch(() => ({ viewers: [] }));
      const s = sheet(`<div class="sheet-head"><h3>${viewers.length} view${viewers.length === 1 ? '' : 's'}</h3></div><div class="list">${viewers.map((v) => `<div class="li click" data-v="${v.id}">${avatar(v)}<div class="grow"><div class="t">${esc(v.name)}</div><div class="s">${timeAgo(v.at)}</div></div></div>`).join('') || '<p class="muted center" style="padding:20px">No views yet.</p>'}</div>`,
        { onClose: () => hold(false) });
      s.root.onclick = (e) => { const v = e.target.closest('[data-v]'); if (v) { s.close(); close(); go(`/u/${v.dataset.v}`); } };
    });
  }
  show();
}
