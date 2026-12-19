// Deterministic generative "portrait" art for demo profiles (no stock photos needed).
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function portraitSvg(name, seed, variant = 0) {
  const r = rng(seed * 7919 + variant * 104729);
  const h1 = Math.floor(r() * 360), h2 = (h1 + 40 + Math.floor(r() * 90)) % 360;
  const skin = [`#f3d5bf`, `#e6b995`, `#c98e63`, `#9c6a47`, `#6b4430`][Math.floor(r() * 5)];
  const hair = [`#1c1612`, `#3b2415`, `#7a4a26`, `#c28d4d`, `#a33b2c`, `#2b2b33`][Math.floor(r() * 6)];
  const cloth = `hsl(${(h1 + 180) % 360} 45% 38%)`;
  let blobs = '';
  for (let i = 0; i < 4; i++) {
    blobs += `<circle cx="${Math.floor(r() * 800)}" cy="${Math.floor(r() * 1000)}" r="${180 + Math.floor(r() * 260)}" fill="hsl(${(h1 + i * 35) % 360} 85% ${60 + i * 5}%)" opacity=".55"/>`;
  }
  const long = r() > 0.5;
  const initial = esc((name || '?').trim()[0]?.toUpperCase() || '?');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1} 80% 62%)"/><stop offset="1" stop-color="hsl(${h2} 75% 48%)"/></linearGradient>
<filter id="b"><feGaussianBlur stdDeviation="60"/></filter>
<linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs>
<rect width="800" height="1000" fill="url(#g)"/><g filter="url(#b)">${blobs}</g>
${long ? `<path d="M230 470 Q230 250 400 250 Q570 250 570 470 L590 760 L210 760 Z" fill="${hair}"/>` : ''}
<path d="M120 1000 Q130 700 400 690 Q670 700 680 1000 Z" fill="${cloth}"/>
<rect x="350" y="590" width="100" height="120" rx="40" fill="${skin}"/>
<ellipse cx="400" cy="470" rx="132" ry="160" fill="${skin}"/>
<path d="M262 450 Q262 295 400 295 Q538 295 538 450 Q500 380 400 372 Q300 380 262 450 Z" fill="${hair}"/>
<circle cx="352" cy="478" r="9" fill="#2a1a12" opacity=".8"/><circle cx="448" cy="478" r="9" fill="#2a1a12" opacity=".8"/>
<path d="M360 548 Q400 580 440 548" stroke="#7a3b2e" stroke-width="9" fill="none" stroke-linecap="round" opacity=".75"/>
<rect width="800" height="1000" fill="url(#v)"/>
<text x="40" y="96" font-family="Georgia,serif" font-size="64" fill="#fff" opacity=".18" font-style="italic">${initial}</text>
</svg>`;
}
