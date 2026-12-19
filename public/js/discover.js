// Discover (grid + search + advanced filters) and Explore (categories).
import { api } from './api.js';
import { S, go, errToast } from './core.js';
import { esc, icon, sheet, debounce, $ } from './ui.js';
import { personCard, skeletons, emptyState } from './components.js';
import { storiesRail } from './stories.js';

const DEFAULTS = { q: '', minAge: 18, maxAge: 60, gender: 'any', goal: 'any', city: '', radius: 0, interests: [], online: false, verified: false, story: false, sort: 'match', category: '' };
let F = null;
const saved = () => { try { return JSON.parse(sessionStorage.getItem('ember-filters')); } catch { return null; } };
const persist = () => sessionStorage.setItem('ember-filters', JSON.stringify(F));

function defaultFilters() {
  const f = { ...DEFAULTS };
  f.gender = S.me.show_me === 'men' ? 'man' : S.me.show_me === 'women' ? 'woman' : 'any';
  return f;
}
function qs(f, page) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.minAge > 18) p.set('minAge', f.minAge);
  if (f.maxAge < 60) p.set('maxAge', f.maxAge);
  if (f.maxAge >= 60) p.set('maxAge', 100);
  if (f.gender !== 'any') p.set('gender', f.gender);
  if (f.goal !== 'any') p.set('goal', f.goal);
  if (f.city) p.set('city', f.city);
  if (f.radius) p.set('radius', f.radius);
  if (f.interests.length) p.set('interests', f.interests.join(','));
  if (f.online) p.set('online', 1); if (f.verified) p.set('verified', 1); if (f.story) p.set('story', 1);
  if (f.category) p.set('category', f.category);
  p.set('sort', f.sort); p.set('page', page);
  return p.toString();
}
function activeCount(f) {
  const d = defaultFilters();
  let n = 0;
  if (f.minAge !== d.minAge || f.maxAge !== d.maxAge) n++;
  if (f.gender !== d.gender) n++;
  if (f.goal !== 'any') n++;
  if (f.city) n++;
  n += f.interests.length ? 1 : 0;
  n += (f.online ? 1 : 0) + (f.verified ? 1 : 0) + (f.story ? 1 : 0);
  return n;
}

// Shared people-grid with infinite scroll. `opts.category` pins a category.
async function mountGrid(host, getFilters, onTotal) {
  let page = 1, loading = false, more = true, token = 0;
  host.innerHTML = skeletons(10);
  const sentinel = document.createElement('div');
  sentinel.style.height = '1px';
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting && more && !loading) load(); }, { rootMargin: '600px' });
  async function load(reset = false) {
    if (loading && !reset) return;
    if (reset) { page = 1; more = true; host.innerHTML = skeletons(10); token++; }
    const my = token; loading = true;
    try {
      const r = await api.get(`/people?${qs(getFilters(), page)}`);
      if (my !== token) return;
      if (page === 1) host.innerHTML = '';
      if (page === 1) onTotal?.(r.total);
      if (page === 1 && !r.people.length) {
        host.innerHTML = `<div style="grid-column:1/-1">${emptyState('🔍', 'No one matches — yet', 'Try widening your age range, distance or interests.', '<button class="btn btn-primary" data-reset>Reset filters</button>')}</div>`;
        more = false;
      } else {
        host.insertAdjacentHTML('beforeend', r.people.map((p, i) => personCard(p, i)).join(''));
        more = r.hasMore; page++;
      }
    } catch (e) { if (my === token) { host.innerHTML = `<div style="grid-column:1/-1">${emptyState('⚠️', 'Could not load people', e.message, '<button class="btn btn-primary" data-retry>Try again</button>')}</div>`; more = false; } }
    loading = false;
    host.after(sentinel); io.observe(sentinel);
  }
  host.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) load(true); });
  await load(true);
  return { reload: () => load(true), stop: () => io.disconnect() };
}

export async function discover(el) {
  if (!F) F = saved() || defaultFilters();
  F.category = '';
  const noPhoto = !S.me.photos.length;
  el.innerHTML = `<div class="view">
    <div class="page-head"><div><p class="muted small" id="d-sub">Good to see you, ${esc(S.me.name)}</p><h1 class="display">Find your <em>people</em></h1></div></div>
    <div class="searchbar"><div class="search">${icon('search')}<input id="q" type="search" placeholder="Search names, interests, jobs, cities…" value="${esc(F.q)}" aria-label="Search people"></div>
      <button class="btn btn-ghost filter-btn" id="fbtn" aria-label="Filters">${icon('sliders')}<span class="hide-xs">Filters</span><span class="badge ${activeCount(F) ? '' : 'hidden'}" id="fcount">${activeCount(F)}</span></button></div>
    <div id="chips" class="active-filters"></div>
    <div id="rail"></div>
    ${noPhoto ? `<div class="nudge"><div class="grow"><b>Add a photo to get noticed 📸</b><p class="small muted">Profiles with photos get 5× more conversations.</p></div><a class="btn btn-primary btn-sm" href="/me" data-link>Add photo</a></div>` : ''}
    <div class="section-title"><span id="total">People near you</span>
      <select class="select" id="sort" style="width:auto;padding:8px 14px;border-radius:99px;font-weight:650;font-size:13.5px" aria-label="Sort">${[['match', 'Best match'], ['active', 'Recently active'], ['new', 'Newest'], ['distance', 'Nearest']].map(([v, l]) => `<option value="${v}" ${F.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="grid" id="grid"></div></div>`;
  storiesRail($('#rail', el));
  const grid = $('#grid', el);
  const ctrl = await mountGrid(grid, () => F, (n) => { $('#total', el).textContent = `${n} ${n === 1 ? 'person' : 'people'} to meet`; });
  const refresh = () => { persist(); paintChips(); ctrl.reload(); const c = activeCount(F); const b = $('#fcount', el); b.textContent = c; b.classList.toggle('hidden', !c); };
  function paintChips() {
    const d = defaultFilters(), chips = [];
    if (F.minAge !== d.minAge || F.maxAge !== d.maxAge) chips.push(['age', `${F.minAge}–${F.maxAge >= 60 ? '60+' : F.maxAge}`]);
    if (F.gender !== d.gender) chips.push(['gender', F.gender === 'any' ? 'Everyone' : { man: 'Men', woman: 'Women', nonbinary: 'Non-binary' }[F.gender]]);
    if (F.goal !== 'any') chips.push(['goal', S.meta.goals[F.goal]]);
    if (F.city) chips.push(['city', `${F.city.split(',')[0]}${F.radius ? ` +${F.radius}km` : ''}`]);
    F.interests.forEach((id) => { const i = S.meta.interests.find((x) => x.id === id); if (i) chips.push([`int:${id}`, `${i.emoji} ${i.name}`]); });
    if (F.online) chips.push(['online', 'Online now']); if (F.verified) chips.push(['verified', 'Verified']); if (F.story) chips.push(['story', 'Has story']);
    $('#chips', el).innerHTML = chips.map(([k, l]) => `<button class="chip on sm" data-rm="${k}">${esc(l)} ${icon('x').replace('class="i', 'style="width:12px;height:12px" class="i')}</button>`).join('') + (chips.length ? '<button class="chip sm soft" data-clear>Clear all</button>' : '');
  }
  paintChips();
  $('#chips', el).onclick = (e) => {
    const rm = e.target.closest('[data-rm]')?.dataset.rm;
    if (e.target.closest('[data-clear]')) { F = { ...defaultFilters(), q: F.q, sort: F.sort }; return refresh(); }
    if (!rm) return;
    const d = defaultFilters();
    if (rm === 'age') { F.minAge = d.minAge; F.maxAge = d.maxAge; } else if (rm === 'gender') F.gender = d.gender; else if (rm === 'goal') F.goal = 'any';
    else if (rm === 'city') { F.city = ''; F.radius = 0; } else if (rm.startsWith('int:')) F.interests = F.interests.filter((i) => i !== Number(rm.slice(4))); else F[rm] = false;
    refresh();
  };
  $('#q', el).oninput = debounce((e) => { F.q = e.target.value.trim(); refresh(); }, 350);
  $('#sort', el).onchange = (e) => { F.sort = e.target.value; refresh(); };
  $('#fbtn', el).onclick = () => filterSheet({ ...F, q: $('#q', el).value.trim() }, (nf) => { F = { ...nf, q: $('#q', el).value.trim() }; refresh(); });
  grid.addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) { F = { ...defaultFilters(), sort: F.sort }; $('#q', el).value = ''; refresh(); } });
  return () => ctrl.stop();
}

function filterSheet(cur, apply) {
  const f = JSON.parse(JSON.stringify(cur));
  const cats = S.meta.categories.map((c) => ({ ...c, items: S.meta.interests.filter((i) => i.category_id === c.id) })).filter((c) => c.items.length);
  const seg = (name, opts) => `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${f[name] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const s = sheet(`<div class="sheet-head"><h3 class="display">Filters</h3><button class="btn btn-sm btn-soft" id="reset">Reset</button></div>
    <div class="col" style="gap:22px">
      <div class="field"><label>Age <b id="agelbl" style="color:var(--ink)"></b></label>
        <div class="range-row"><input type="range" id="amin" min="18" max="60" aria-label="Minimum age"><input type="range" id="amax" min="18" max="60" aria-label="Maximum age"></div></div>
      <div class="field"><label>Show me</label>${seg('gender', [['any', 'Everyone'], ['woman', 'Women'], ['man', 'Men'], ['nonbinary', 'Non-binary']])}</div>
      <div class="field"><label for="fgoal">Looking for</label><select class="select" id="fgoal"><option value="any">Anything</option>${Object.entries(S.meta.goals).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="field"><label for="fcity">Location</label><input class="input" id="fcity" list="fcities" placeholder="Anywhere" autocomplete="off" value="${esc(f.city)}"><datalist id="fcities">${S.meta.cities.map((c) => `<option value="${esc(c.label)}">`).join('')}</datalist>
        <div class="row" style="margin-top:8px"><input type="range" id="frad" min="0" max="1000" step="25" aria-label="Radius"><b class="small" id="radlbl" style="min-width:90px;text-align:right"></b></div></div>
      <div class="col" style="gap:14px">
        ${[['online', 'Online now'], ['verified', 'Verified profiles only'], ['story', 'Has an active story']].map(([k, l]) => `<label class="chk" style="justify-content:space-between"><span>${l}</span><input type="checkbox" class="switch" data-t="${k}" ${f[k] ? 'checked' : ''}></label>`).join('')}</div>
      <div><div class="label" style="margin-bottom:4px">Interests</div>${cats.map((c) => `<div class="cat-group"><span class="label" style="text-transform:none;letter-spacing:0;font-size:13px">${c.emoji} ${esc(c.name)}</span><div class="chips">${c.items.map((i) => `<button class="chip sm ${f.interests.includes(i.id) ? 'on' : ''}" data-i="${i.id}">${i.emoji} ${esc(i.name)}</button>`).join('')}</div></div>`).join('')}</div>
    </div>
    <div style="position:sticky;bottom:calc(-26px - var(--safe-b));margin:22px -22px calc(-26px - var(--safe-b));padding:14px 22px calc(18px + var(--safe-b));background:var(--surface);border-top:1px solid var(--line)"><button class="btn btn-primary btn-lg btn-block" id="go">Show results</button></div>`, { wide: true });
  const r = s.root, amin = $('#amin', r), amax = $('#amax', r), rad = $('#frad', r);
  amin.value = f.minAge; amax.value = f.maxAge; rad.value = f.radius; $('#fgoal', r).value = f.goal;
  const paint = () => {
    $('#agelbl', r).textContent = `${f.minAge} – ${f.maxAge >= 60 ? '60+' : f.maxAge}`;
    $('#radlbl', r).textContent = f.radius ? `within ${f.radius} km` : 'any distance';
  };
  paint();
  amin.oninput = () => { f.minAge = Math.min(+amin.value, f.maxAge); amin.value = f.minAge; paint(); };
  amax.oninput = () => { f.maxAge = Math.max(+amax.value, f.minAge); amax.value = f.maxAge; paint(); };
  rad.oninput = () => { f.radius = +rad.value; paint(); };
  $('#fgoal', r).onchange = (e) => { f.goal = e.target.value; };
  $('#fcity', r).oninput = (e) => { f.city = e.target.value; };
  r.addEventListener('click', (e) => {
    const sg = e.target.closest('[data-seg] [data-v]');
    if (sg) { f.gender = sg.dataset.v; sg.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === sg)); }
    const ib = e.target.closest('[data-i]');
    if (ib) { const id = +ib.dataset.i; f.interests = f.interests.includes(id) ? f.interests.filter((x) => x !== id) : [...f.interests, id]; ib.classList.toggle('on'); }
  });
  r.addEventListener('change', (e) => { const t = e.target.dataset.t; if (t) f[t] = e.target.checked; });
  $('#reset', r).onclick = () => { s.close(); apply({ ...defaultFilters(), q: f.q, sort: f.sort }); };
  $('#go', r).onclick = () => {
    if (f.city && !S.meta.cities.some((c) => c.label === f.city)) f.radius = 0; // free-text city = substring match
    s.close(); apply(f);
  };
}

// ---------------- Explore ----------------
export async function explore(el, { slug } = {}) {
  const cats = S.meta.categories;
  if (!slug) {
    el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">Browse by what people love</p><h1 class="display">Explore <em>categories</em></h1></div></div>
      <div class="cat-grid">${cats.map((c, i) => `<a class="cat" href="/explore/${c.slug}" data-link style="--h:${c.hue};--i:${i}"><span class="emo" aria-hidden="true">${c.emoji}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p><span class="cnt" data-cnt="${c.slug}">${S.meta.interests.filter((x) => x.category_id === c.id).length} interests</span></div></a>`).join('')}</div>
      <div class="section-title">Popular interests</div>
      <div class="chips">${S.meta.interests.slice(0, 40).map((i) => `<a class="chip" href="/explore/${cats.find((c) => c.id === i.category_id)?.slug}?i=${i.id}" data-link>${i.emoji} ${esc(i.name)}</a>`).join('')}</div></div>`;
    return;
  }
  const cat = cats.find((c) => c.slug === slug);
  if (!cat) return go('/explore', { replace: true });
  const only = Number(new URLSearchParams(location.search).get('i')) || 0;
  const items = S.meta.interests.filter((i) => i.category_id === cat.id);
  const f = { ...defaultFilters(), gender: 'any', category: slug, interests: only ? [only] : [], maxAge: 60 };
  el.innerHTML = `<div class="view"><a class="crumbs" href="/explore" data-link>${icon('chevL')} All categories</a>
    <div class="page-head"><div><h1 class="display">${cat.emoji} ${esc(cat.name)}</h1><p class="muted" style="margin-top:6px">${esc(cat.description)}</p></div></div>
    <div class="chips" id="ints"><button class="chip ${only ? '' : 'on'}" data-i="0">Everyone</button>${items.map((i) => `<button class="chip ${only === i.id ? 'on' : ''}" data-i="${i.id}">${i.emoji} ${esc(i.name)}</button>`).join('')}</div>
    <div class="section-title"><span id="total"></span></div><div class="grid" id="grid"></div></div>`;
  const ctrl = await mountGrid($('#grid', el), () => f, (n) => { $('#total', el).textContent = `${n} ${n === 1 ? 'person' : 'people'}`; });
  $('#ints', el).onclick = (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const id = +b.dataset.i; f.interests = id ? [id] : [];
    $('#ints', el).querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b));
    history.replaceState({}, '', id ? `/explore/${slug}?i=${id}` : `/explore/${slug}`);
    ctrl.reload();
  };
  return () => ctrl.stop();
}
