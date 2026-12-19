// Reusable components + global delegated actions (like, open profile, message).
import { api } from './api.js';
import { esc, icon, img, verifiedBadge, toast } from './ui.js';
import { go, S, errToast } from './core.js';

export function personCard(p, i = 0) {
  const shared = (p.shared || []).slice(0, 2), others = (p.interests || []).filter((x) => !shared.includes(x.name)).slice(0, 3 - shared.length);
  return `<article class="pcard" data-open="${p.id}" style="--i:${Math.min(i, 14)}" tabindex="0" role="link" aria-label="${esc(p.name)}, ${p.age}">
    ${p.cover ? `<img class="cover" loading="lazy" src="${img(p.cover)}" alt="">` : `<div class="cover" style="position:absolute;inset:0;background:var(--grad);z-index:-2"></div>`}
    ${p.story ? '<span class="ringed"></span>' : ''}
    <div class="top"><span class="match">${icon('flame')}${p.match}% match</span>
      <button class="heart ${p.liked ? 'on' : ''}" data-like="${p.id}" aria-label="Like ${esc(p.name)}" aria-pressed="${!!p.liked}">${icon('heart')}</button></div>
    <div class="info">
      <div class="nm"><span class="ellipsis">${esc(p.name)}, ${p.age}</span>${p.verified ? verifiedBadge() : ''}<i class="dot ${p.online ? 'on' : ''}" data-online-id="${p.id}"></i></div>
      <div class="sub">${icon('pin').replace('class="i ', 'style="width:13px;height:13px" class="i ')}<span class="ellipsis">${esc((p.city || '').split(',')[0])}${p.distance != null ? ` · ${p.distance} km` : ''}</span></div>
      <div class="tags">${shared.map((s) => `<span class="s">${esc(s)}</span>`).join('')}${others.map((o) => `<span>${esc(o.name)}</span>`).join('')}</div>
    </div></article>`;
}

export const goalLabel = (g) => S.meta?.goals?.[g] || '';

export function skeletons(n = 8) { return Array.from({ length: n }, () => '<div class="skeleton"></div>').join(''); }
export const emptyState = (emoji, title, text, cta = '') => `<div class="empty"><div class="big">${emoji}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${cta}</div>`;

export function relationButtons(p) {
  const id = p.id;
  if (p.relation === 'friends') return `<button class="btn btn-soft" data-unfriend="${id}">${icon('userCheck')} Friends</button>`;
  if (p.relation === 'sent') return `<button class="btn btn-soft" data-unfriend="${id}">${icon('check')} Requested</button>`;
  if (p.relation === 'received') return `<button class="btn btn-primary" data-accept="${id}">${icon('userCheck')} Accept request</button>`;
  return `<button class="btn btn-ghost" data-addfriend="${id}">${icon('userPlus')} Add friend</button>`;
}

// ---------- global delegated actions ----------
export function initActions() {
  document.addEventListener('click', async (e) => {
    const like = e.target.closest('[data-like]');
    if (like) {
      e.preventDefault(); e.stopPropagation();
      const id = like.dataset.like;
      like.classList.add('pop'); setTimeout(() => like.classList.remove('pop'), 500);
      try {
        const r = await api.post(`/people/${id}/like`);
        document.querySelectorAll(`[data-like="${id}"]`).forEach((b) => { b.classList.toggle('on', r.liked); b.setAttribute('aria-pressed', r.liked); });
        if (r.mutual) toast("It's a match! You both liked each other 🔥");
        else if (r.liked) toast('Liked — they will be notified');
      } catch (err) { errToast(err); }
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open && !e.target.closest('button,a')) { go(`/u/${open.dataset.open}`); return; }
    const msg = e.target.closest('[data-msg]');
    if (msg) { go(`/messages/${msg.dataset.msg}`); return; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('[data-open]')) go(`/u/${e.target.dataset.open}`);
  });
}
