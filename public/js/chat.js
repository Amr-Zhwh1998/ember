// Messaging: conversation list + thread (text, images, online status, typing, read receipts).
import { api } from './api.js';
import { S, go, bus, wsSend, errToast, setCounts } from './core.js';
import { esc, icon, img, avatar, timeAgo, clock, dayLabel, presence, pickFile, compress, lightbox, toast, $ } from './ui.js';
import { emptyState } from './components.js';

export async function messages(el, { id } = {}) {
  let convos = [], cur = null, msgs = [], more = false, typingTimer = null;
  const offs = [];
  el.innerHTML = `<div class="view"><div class="page-head" id="mh"><div><p class="muted small">Talk to anyone, anytime</p><h1 class="display"><em>Messages</em></h1></div></div>
    <div class="chat-shell ${id ? 'thread-open' : ''}" id="cs"><div class="chat-list" id="cl"><div class="spin"></div></div><div class="chat-pane" id="cp"></div></div></div>`;
  const cl = $('#cl', el), cp = $('#cp', el), cs = $('#cs', el);
  document.body.classList.toggle('thread-mode', !!id);

  async function loadList() {
    try { ({ conversations: convos } = await api.get('/conversations')); } catch (e) { return errToast(e); }
    paintList();
  }
  function paintList() {
    cl.innerHTML = convos.length ? convos.map((c, i) => `<div class="li click ${cur?.id === c.user.id ? 'sel' : ''}" data-c="${c.user.id}" style="--i:${Math.min(i, 8)}">${avatar(c.user, 'lg', true)}
      <div class="grow"><div class="row" style="justify-content:space-between"><span class="t ellipsis">${esc(c.user.name)}</span><span class="tiny muted">${timeAgo(c.last.at)}</span></div>
      <div class="row" style="justify-content:space-between"><span class="s ellipsis" style="${c.unread ? 'color:var(--ink);font-weight:650' : ''}">${c.last.mine ? 'You: ' : ''}${c.last.image ? '📷 Photo' : esc(c.last.body)}</span>${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</div></div></div>`).join('')
      : `<div style="padding:24px 10px">${emptyState('💬', 'No conversations yet', 'Say hi to someone from Discover — you can message anyone.', '<a class="btn btn-primary" href="/" data-link>Find people</a>')}</div>`;
  }
  cl.onclick = (e) => { const c = e.target.closest('[data-c]'); if (c) go(`/messages/${c.dataset.c}`); };

  const bubble = (m, prevM) => {
    const mine = m.from_id === S.me.id;
    const sep = !prevM || dayLabel(prevM.created_at) !== dayLabel(m.created_at) ? `<div class="day-sep">${dayLabel(m.created_at)}</div>` : '';
    return `${sep}<div class="msg ${mine ? 'me' : 'them'} ${m.image && !m.body ? 'img' : ''}" data-mid="${m.id}">${m.image ? `<img src="${img(m.image)}" alt="Photo" loading="lazy" data-zoom>` : ''}${m.body ? esc(m.body) : ''}<div class="meta">${clock(m.created_at)}${mine ? ` <span data-read="${m.id}">${m.read_at ? icon('checks').replace('class="i', 'style="width:14px;vertical-align:-3px" class="i') : icon('check').replace('class="i', 'style="width:14px;vertical-align:-3px;opacity:.7" class="i')}</span>` : ''}</div></div>`;
  };

  async function openThread(uid) {
    cp.innerHTML = '<div class="spin"></div>';
    try {
      const r = await api.get(`/messages/${uid}`);
      cur = { ...r.user, last_seen: r.last_seen, relation: r.relation }; msgs = r.messages; more = r.more;
    } catch (e) { cp.innerHTML = emptyState('🫥', 'Conversation unavailable', e.message); return; }
    cs.classList.add('thread-open'); paintList();
    cp.innerHTML = `<div class="chat-head"><button class="icon-btn plain back-btn" data-back aria-label="Back">${icon('chevL')}</button>
      <a class="row grow" href="/u/${cur.id}" data-link style="min-width:0">${avatar(cur, '', true)}<div class="grow" style="min-width:0"><div class="t ellipsis" style="font-weight:700">${esc(cur.name)}</div><div class="tiny muted" id="status">${presence(cur)}</div></div></a>
      <a class="icon-btn plain" href="/u/${cur.id}" data-link aria-label="View profile">${icon('user')}</a></div>
      <div class="msgs" id="ms" aria-live="polite">${more ? '<button class="chip sm soft" data-older style="align-self:center">Load earlier messages</button>' : ''}${msgs.map((m, i) => bubble(m, msgs[i - 1])).join('') || emptyThread()}</div>
      <form class="composer" id="cf"><button type="button" class="icon-btn plain" data-img aria-label="Send photo">${icon('image')}</button><textarea id="ct" rows="1" maxlength="2000" placeholder="Message ${esc(cur.name)}…" aria-label="Message"></textarea><button class="send" aria-label="Send" disabled>${icon('send')}</button></form>`;
    const ms = $('#ms', cp); ms.scrollTop = ms.scrollHeight;
    markRead();
    bindComposer();
  }
  function emptyThread() {
    const shared = S.meta.interests.filter((i) => S.me.interests.includes(i.id)).slice(0, 2);
    const starters = [`Hey ${cur.name}! Your profile caught my eye 👋`, shared[0] ? `What got you into ${shared[0].name.toLowerCase()}?` : 'What does a perfect weekend look like for you?', 'Coffee person or tea person?'];
    return `<div class="chat-empty" id="empty"><div style="font-size:44px">👋</div><h3 style="color:var(--ink);margin:8px 0 4px">Start the conversation</h3><p class="small">Say something real — people reply to messages that mention something specific.</p>
      <div class="icebreakers">${starters.map((s) => `<button class="chip sm" data-ice="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
  }
  function bindComposer() {
    const ta = $('#ct', cp), btn = $('.send', cp), ms = $('#ms', cp);
    const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(120, ta.scrollHeight)}px`; btn.disabled = !ta.value.trim(); };
    let lastTyping = 0;
    ta.oninput = () => { fit(); if (Date.now() - lastTyping > 2500) { lastTyping = Date.now(); wsSend({ type: 'typing', to: cur.id }); } };
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); $('#cf', cp).requestSubmit(); } };
    $('#cf', cp).onsubmit = async (e) => { e.preventDefault(); const body = ta.value.trim(); if (!body) return; ta.value = ''; fit(); await send({ body }); };
    cp.onclick = async (e) => {
      if (e.target.closest('[data-back]')) return go('/messages');
      const ice = e.target.closest('[data-ice]'); if (ice) { ta.value = ice.dataset.ice; fit(); ta.focus(); return; }
      const z = e.target.closest('[data-zoom]'); if (z) return lightbox(z.src);
      if (e.target.closest('[data-img]')) {
        const f = await pickFile(); if (!f) return;
        try { const { file } = await api.upload(await compress(f, 1400)); await send({ image: file }); } catch (x) { errToast(x); }
      }
      if (e.target.closest('[data-older]')) {
        const r = await api.get(`/messages/${cur.id}?before=${msgs[0].id}`).catch(errToast); if (!r) return;
        const h = ms.scrollHeight; msgs = [...r.messages, ...msgs]; more = r.more;
        ms.innerHTML = `${more ? '<button class="chip sm soft" data-older style="align-self:center">Load earlier messages</button>' : ''}${msgs.map((m, i) => bubble(m, msgs[i - 1])).join('')}`;
        ms.scrollTop = ms.scrollHeight - h;
      }
    };
  }
  async function send(payload) {
    try {
      const { message } = await api.post(`/messages/${cur.id}`, payload);
      appendMsg(message);
    } catch (x) { errToast(x); }
  }
  function appendMsg(m) {
    if (msgs.some((x) => x.id === m.id)) return;
    const ms = $('#ms', cp); if (!ms) return;
    $('#empty', ms)?.remove();
    ms.querySelector('.typing')?.remove();
    ms.insertAdjacentHTML('beforeend', bubble(m, msgs.at(-1)));
    msgs.push(m);
    ms.scrollTop = ms.scrollHeight;
    loadList();
  }
  async function markRead() {
    try { const r = await api.post(`/messages/${cur.id}/read`); setCounts(r.counts); const c = convos.find((x) => x.user.id === cur.id); if (c) { c.unread = 0; paintList(); } } catch { /* ignore */ }
  }

  offs.push(bus.on('ws:message', (m) => {
    if (cur && m.message.from_id === cur.id) { appendMsg(m.message); markRead(); }
    else loadList();
  }));
  offs.push(bus.on('ws:message_sent', (m) => { if (cur && m.message.to_id === cur.id) appendMsg(m.message); else loadList(); }));
  offs.push(bus.on('ws:read', (m) => {
    if (!cur || m.by !== cur.id) return;
    cp.querySelectorAll('[data-read]').forEach((s) => (s.innerHTML = icon('checks').replace('class="i', 'style="width:14px;vertical-align:-3px" class="i')));
  }));
  offs.push(bus.on('ws:typing', (m) => {
    if (!cur || m.from !== cur.id) return;
    const ms = $('#ms', cp); if (!ms) return;
    if (!ms.querySelector('.typing')) { ms.insertAdjacentHTML('beforeend', '<div class="typing" aria-label="Typing"><i></i><i></i><i></i></div>'); ms.scrollTop = ms.scrollHeight; }
    clearTimeout(typingTimer); typingTimer = setTimeout(() => ms.querySelector('.typing')?.remove(), 3000);
  }));
  offs.push(bus.on('ws:presence', (m) => { if (cur?.id === m.id) { cur.online = m.online; cur.last_seen = Date.now(); const st = $('#status', cp); if (st) st.textContent = presence(cur); } }));

  await loadList();
  if (id) await openThread(Number(id));
  else cp.innerHTML = `<div class="chat-empty">${icon('chat').replace('class="i', 'style="width:46px;height:46px" class="i')}<h3 style="color:var(--ink);margin:10px 0 4px">Pick a conversation</h3><p class="small">Or start a new one from anyone's profile.</p></div>`;
  return () => { document.body.classList.remove('thread-mode'); offs.forEach((o) => o()); clearTimeout(typingTimer); };
}
