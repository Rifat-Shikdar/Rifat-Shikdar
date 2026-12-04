// Builds the animated SVGs for the profile README.
// Run: node scripts/build.mjs            (uses sample data)
//      GITHUB_TOKEN=... node scripts/build.mjs   (uses live GitHub data)
// No dependencies; Node 18+.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
const USER = process.env.GH_USER || 'Rifat-Shikdar';
const FONT = "'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";

mkdirSync(OUT, { recursive: true });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const save = (name, svg) => { writeFileSync(join(OUT, name), svg.replace(/\n\s+/g, '\n')); console.log('wrote', name); };
const num = (n) => n.toLocaleString('en-US');

// ------------------------------------------------------------------ data
async function liveData(token) {
  const query = `query($login:String!){ user(login:$login){
    repositories(ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC, first:100){ totalCount nodes{ stargazerCount
      languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges{ size node{ name color } } } } }
    pullRequests{ totalCount }
    contributionsCollection{ totalCommitContributions contributionCalendar{ totalContributions
      weeks{ contributionDays{ contributionCount date } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': USER },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const json = await res.json();
  if (!json.data?.user) throw new Error('GitHub API: ' + JSON.stringify(json.errors || json));
  const u = json.data.user;
  const langs = {};
  let stars = 0;
  for (const r of u.repositories.nodes) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      const k = e.node.name;
      langs[k] = langs[k] || { size: 0, color: e.node.color || '#8b949e' };
      langs[k].size += e.size;
    }
  }
  const cal = u.contributionsCollection.contributionCalendar;
  return {
    repos: u.repositories.totalCount,
    stars,
    prs: u.pullRequests.totalCount,
    commits: u.contributionsCollection.totalCommitContributions,
    total: cal.totalContributions,
    weeks: cal.weeks.map((w) => w.contributionDays.map((d) => ({ n: d.contributionCount, date: d.date }))),
    langs: Object.entries(langs).map(([name, v]) => ({ name, size: v.size, color: v.color })),
    sample: false,
  };
}

function sampleData() {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const weeks = [];
  const start = new Date(Date.UTC(2025, 11, 7));
  for (let w = 0; w < 52; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const wk = d > 0 && d < 6;
      const base = rnd() < (wk ? 0.72 : 0.3) ? Math.floor(rnd() * (wk ? 9 : 4)) + 1 : 0;
      const date = new Date(start.getTime() + (w * 7 + d) * 864e5).toISOString().slice(0, 10);
      days.push({ n: base ? base + (w > 36 && w < 45 ? Math.floor(rnd() * 6) : 0) : 0, date });
    }
    weeks.push(days);
  }
  const total = weeks.flat().reduce((a, d) => a + d.n, 0);
  return {
    repos: 31, stars: 42, prs: 37, commits: total, total, weeks, sample: true,
    langs: [
      { name: 'PHP', size: 34, color: '#4F5D95' }, { name: 'JavaScript', size: 22, color: '#f1e05a' },
      { name: 'C#', size: 18, color: '#178600' }, { name: 'Vue', size: 14, color: '#41b883' },
      { name: 'TypeScript', size: 12, color: '#3178c6' },
    ],
  };
}

function streaks(weeks) {
  const days = weeks.flat();
  let longest = 0, run = 0;
  for (const d of days) { run = d.n > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  // current streak: count back from the last day; today may still be empty
  let cur = 0, i = days.length - 1;
  if (i >= 0 && days[i].n === 0) i--;
  for (; i >= 0 && days[i].n > 0; i--) cur++;
  const active = days.filter((d) => d.n > 0).length;
  return { longest, cur, activePct: days.length ? Math.round((active / days.length) * 100) : 0 };
}

// ------------------------------------------------------------------ shared bits
const STARS = (w, h, n, seed0 = 3) => {
  let seed = seed0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let s = '';
  for (let i = 0; i < n; i++) {
    const r = (rnd() * 1.1 + 0.4).toFixed(2);
    s += `<circle class="tw" cx="${(rnd() * w).toFixed(1)}" cy="${(rnd() * h).toFixed(1)}" r="${r}" style="animation-delay:${(rnd() * 4).toFixed(2)}s"/>`;
  }
  return s;
};
const ellipsePath = (cx, cy, rx, ry) => `M${cx + rx},${cy} A${rx},${ry} 0 1,1 ${cx - rx},${cy} A${rx},${ry} 0 1,1 ${cx + rx},${cy}`;

// ------------------------------------------------------------------ hero: solar system
let AVATAR = { mime: 'image/jpeg', b64: readFileSync(join(OUT, 'avatar.jpg')).toString('base64') };
async function freshAvatar() {
  // Use the current GitHub profile picture when online; keep the bundled one otherwise.
  try {
    const r = await fetch(`https://github.com/${USER}.png?size=240`);
    if (!r.ok) return;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 2000 && buf.length < 400000) AVATAR = { mime: r.headers.get('content-type') || 'image/png', b64: buf.toString('base64') };
  } catch { /* offline: keep bundled avatar */ }
}

function hero() {
  const W = 900, H = 470, cx = 450, cy = 196;
  const ORB = [
    { rx: 150, ry: 60, dur: 26, items: [['Laravel', '#ff2d20'], ['PHP', '#8892bf'], ['NestJS', '#e0234e'], ['.NET', '#7b6cf6']] },
    { rx: 238, ry: 96, dur: 40, rev: true, items: [['React', '#61dafb'], ['Next.js', '#e6edf3'], ['Vue 3', '#41b883'], ['Nuxt', '#00dc82'], ['TypeScript', '#3178c6']] },
    { rx: 326, ry: 130, dur: 58, items: [['MySQL', '#4fa3d1'], ['Git', '#f05033'], ['GitHub', '#c9d1d9'], ['Postman', '#ff6c37'], ['Tailwind', '#38bdf8']] },
  ];
  let planets = '';
  ORB.forEach((o, oi) => {
    const path = ellipsePath(cx, cy, o.rx, o.ry);
    o.items.forEach(([name, color], i) => {
      const w = name.length * 7.6 + 30;
      const begin = -((i / o.items.length) * o.dur + oi * 3.1).toFixed(2);
      const kp = o.rev ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : '';
      planets += `<g><g transform="translate(${-w / 2},-14)">
        <rect width="${w}" height="28" rx="14" fill="#141b27" stroke="${color}" stroke-width="1.4" filter="url(#pg)"/>
        <circle cx="15" cy="14" r="5" fill="${color}"/>
        <text x="26" y="18.5" font-size="12.5" font-weight="600" fill="#e6edf3">${esc(name)}</text></g>
        <animateMotion dur="${o.dur}s" begin="${begin}s" repeatCount="indefinite" path="${path}"${kp}/></g>`;
    });
  });
  const orbits = ORB.map((o, i) => `<ellipse cx="${cx}" cy="${cy}" rx="${o.rx}" ry="${o.ry}" fill="none" stroke="url(#og)" stroke-width="1.2"${i === 2 ? ' stroke-dasharray="2 5"' : ''}/>`).join('');
  // eccentric comet orbit, tilted
  const comet = `M ${cx - 380} ${cy - 150} C ${cx - 120} ${cy - 40}, ${cx + 40} ${cy + 120}, ${cx + 120} ${cy + 40} C ${cx + 200} ${cy - 40}, ${cx + 420} ${cy - 120}, ${cx + 520} ${cy - 200}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Md Rifat Shikdar at the centre of a solar system of his skills">
<title>Md Rifat Shikdar, Software Engineer at OrangeBD</title>
<style>
  text{font-family:${FONT}}
  .tw{fill:#cfe3ff;animation:tw 3.2s ease-in-out infinite}
  @keyframes tw{50%{opacity:.15}}
  .glow{animation:gl 4s ease-in-out infinite;transform-origin:${cx}px ${cy}px}
  @keyframes gl{50%{transform:scale(1.12);opacity:.65}}
  .rays{animation:rot 40s linear infinite;transform-origin:${cx}px ${cy}px}
  @keyframes rot{to{transform:rotate(360deg)}}
  .shoot{animation:sh 7s linear infinite;opacity:0}
  @keyframes sh{0%{transform:translate(0,0);opacity:0}2%{opacity:1}9%{transform:translate(220px,95px);opacity:0}100%{opacity:0}}
  .rise{animation:rise 1s cubic-bezier(.16,1,.3,1) both}
  .d2{animation-delay:.25s}
  @keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs>
  <radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#17223a"/><stop offset=".6" stop-color="#0b111c"/><stop offset="1" stop-color="#070b12"/></radialGradient>
  <radialGradient id="neb" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7c4dff" stop-opacity=".22"/><stop offset="1" stop-color="#7c4dff" stop-opacity="0"/></radialGradient>
  <radialGradient id="sunglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f7b955" stop-opacity=".55"/><stop offset=".55" stop-color="#f0883e" stop-opacity=".18"/><stop offset="1" stop-color="#f0883e" stop-opacity="0"/></radialGradient>
  <linearGradient id="og" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#58a6ff" stop-opacity=".12"/><stop offset="1" stop-color="#58a6ff" stop-opacity=".75"/></linearGradient>
  <linearGradient id="tail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8ec5ff" stop-opacity="0"/><stop offset="1" stop-color="#e8f4ff" stop-opacity=".9"/></linearGradient>
  <filter id="pg" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur in="SourceAlpha" stdDeviation="0"/><feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#58a6ff" flood-opacity=".35"/></filter>
  <clipPath id="av"><circle cx="${cx}" cy="${cy}" r="62"/></clipPath>
  <clipPath id="front"><rect x="0" y="${cy}" width="${W}" height="${H}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" rx="18" fill="url(#bg)"/>
<ellipse cx="190" cy="110" rx="230" ry="110" fill="url(#neb)"/>
<ellipse cx="730" cy="330" rx="200" ry="90" fill="url(#neb)" opacity=".7"/>
<g>${STARS(W, H, 70)}</g>
<g class="shoot"><line x1="120" y1="40" x2="170" y2="62" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".9"/></g>
${orbits}
<g opacity=".8">${planets}</g>
<g>
  <circle class="glow" cx="${cx}" cy="${cy}" r="100" fill="url(#sunglow)"/>
  <circle class="rays" cx="${cx}" cy="${cy}" r="80" fill="none" stroke="#ffd58a" stroke-opacity=".45" stroke-width="10" stroke-dasharray="2 10"/>
  <image href="data:${AVATAR.mime};base64,${AVATAR.b64}" x="${cx - 62}" y="${cy - 62}" width="124" height="124" clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>
  <circle cx="${cx}" cy="${cy}" r="63" fill="none" stroke="#f7b955" stroke-width="3"/>
</g>
<g clip-path="url(#front)">${planets}</g>
<g>
  <g><path d="M-120,0 L0,-3.5 L0,3.5 Z" fill="url(#tail)"/><path d="M-70,0 L0,-1.6 L0,1.6 Z" fill="#ffffff" opacity=".5"/><circle r="5" fill="#ffffff"/><circle r="10" fill="#9fd0ff" opacity=".25"/>
  <animateMotion dur="14s" repeatCount="indefinite" rotate="auto" path="${comet}" keyTimes="0;0.5;1" keyPoints="0;0.62;1" calcMode="spline" keySplines=".2 0 .4 1;.6 0 .8 1"/></g>
</g>
<text class="rise" x="${cx}" y="400" text-anchor="middle" font-size="38" font-weight="700" fill="#f0f6fc" letter-spacing="-.5">Md Rifat Shikdar</text>
<text class="rise d2" x="${cx}" y="434" text-anchor="middle" font-size="16" fill="#8d96a0">Software Engineer at OrangeBD, Dhaka</text>
</svg>`;
}

// ------------------------------------------------------------------ simple line icons (24x24)
const ICON = {
  building: '<path d="M4 21V5l8-3v19M12 9h7v12M8 7v.01M8 11v.01M8 15v.01M16 13v.01M16 17v.01M2 21h20"/>',
  rocket: '<path d="M5 15c-1.5 1.5-2 4-2 6 2 0 4.5-.5 6-2M9 13a4 4 0 0 0 2 2M15 4c2 0 4 0 5 1s1 3 1 5c-2 5-6 8-9 9l-6-6c1-3 4-7 9-9zM14.5 9.5h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  book: '<path d="M3 19a9 9 0 0 1 9 0 9 9 0 0 1 9 0V6a9 9 0 0 0-9 0 9 9 0 0 0-9 0zM12 6v13"/>',
};
const icon = (k, x, y, c) => `<g transform="translate(${x},${y})" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</g>`;

// ------------------------------------------------------------------ about cards
function about() {
  const W = 900, H = 356;
  const cards = [
    ['building', '#f0883e', 'Software Engineer at OrangeBD', ['Orange Business Development Ltd., Dhaka.', 'Owning features end to end on live', 'production platforms since 2025.']],
    ['rocket', '#58a6ff', 'Built E-Tizara solo', ['A SaaS e-commerce platform: animated', 'landing page, full admin panel, frontend', 'and backend with React, Laravel and GSAP.']],
    ['globe', '#3fb950', 'Public-sector work', ['BSTI government e-commerce and a', 'UNDP-affiliated waste management', 'platform for Nepal.']],
    ['book', '#d2a8ff', 'Learning next', ['AI, machine learning and data science.', 'Studied at American International', 'University-Bangladesh (AIUB).']],
  ];
  const cw = 438, ch = 164, gap = 24;
  const body = cards.map(([ic, c, t, lines], i) => {
    const x = (i % 2) * (cw + gap), y = Math.floor(i / 2) * (ch + gap) + 4;
    return `<g class="card" style="animation-delay:${(i * 0.12).toFixed(2)}s">
      <g transform="translate(${x},${y})">
        <rect width="${cw}" height="${ch}" rx="14" fill="url(#cg)" stroke="#30363d"/>
        <rect x="0" y="0" width="${cw}" height="${ch}" rx="14" fill="url(#shine)" class="sh" style="animation-delay:${(2 + i * 0.6).toFixed(1)}s" clip-path="url(#cc)"/>
        <rect x="20" y="20" width="44" height="44" rx="11" fill="${c}" fill-opacity=".14"/>
        <rect x="23" y="23" width="44" height="44" rx="11" fill="none" stroke="#000" stroke-opacity=".25"/>
        ${icon(ic, 30, 30, c)}
        <text x="84" y="49" font-size="16.5" font-weight="600" fill="#f0f6fc">${esc(t)}</text>
        ${lines.map((l, k) => `<text x="20" y="${96 + k * 21}" font-size="13.8" fill="#aab3bd">${esc(l)}</text>`).join('')}
      </g></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="About Md Rifat Shikdar">
<style>
  text{font-family:${FONT}}
  .card{animation:up .9s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:50% 100%}
  @keyframes up{from{opacity:0;transform:translateY(34px) skewY(2.5deg) scale(.95)}to{opacity:1;transform:none}}
  .sh{animation:sw 7s ease-in-out infinite;opacity:0}
  @keyframes sw{0%{transform:translateX(-460px);opacity:1}25%{transform:translateX(460px);opacity:1}26%,100%{opacity:0}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}.sh{display:none}}
</style>
<defs>
  <linearGradient id="cg" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#1b2433"/><stop offset="1" stop-color="#121821"/></linearGradient>
  <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0"><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset=".65" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="cc"><rect width="438" height="164" rx="14"/></clipPath>
</defs>
${body}
</svg>`;
}

// ------------------------------------------------------------------ experience timeline
function experience() {
  const W = 900, H = 420;
  const jobs = [
    ['#3fb950', 'Junior Software Engineer', 'Jun 2025 – present', ['Full-stack on live platforms: E-Tizara SaaS e-commerce built solo, backend APIs', 'and frontend modules for civic and government systems, order and warehouse', 'workflows over Laravel REST APIs.'], ['BSTI e-commerce', 'Nepal Waste Management', 'Sanvees by Tony', 'Trace Consulting']],
    ['#58a6ff', 'Software Engineering Trainee', 'Mar – May 2025', ['Order processing, invoice and status APIs, and shop inspection workflows', 'for the Sanvees e-commerce platform.'], []],
    ['#d2a8ff', 'Software Engineer Intern', 'Jan – Mar 2025', ['Laravel CRUD, job queues, markdown mail and Excel exports, plus RESTful', 'APIs built with senior developers.'], []],
  ];
  let y = 4, out = '';
  jobs.forEach(([c, role, when, lines, chips], i) => {
    const h = 64 + lines.length * 21 + (chips.length ? 42 : 0);
    let chipX = 24, chipSvg = '';
    chips.forEach((t) => { const w = t.length * 7.2 + 34; chipSvg += `<g transform="translate(${chipX},${h - 44})"><rect width="${w}" height="28" rx="14" fill="#388bfd" fill-opacity=".1" stroke="#388bfd" stroke-opacity=".35"/><circle cx="15" cy="14" r="3.5" fill="#3fb950"/><text x="25" y="18.5" font-size="12.5" fill="#58a6ff">${esc(t)}</text></g>`; chipX += w + 8; });
    out += `<g class="job" style="animation-delay:${(0.2 + i * 0.18).toFixed(2)}s"><g transform="translate(52,${y})">
      <rect width="844" height="${h}" rx="12" fill="#161b22" stroke="#30363d"/>
      <text x="24" y="36" font-size="16.5" font-weight="600" fill="#f0f6fc">${esc(role)} <tspan fill="#8d96a0" font-weight="400">· OrangeBD</tspan></text>
      <text x="820" y="36" text-anchor="end" font-size="13" fill="#8d96a0">${esc(when)}</text>
      ${lines.map((l, k) => `<text x="24" y="${66 + k * 21}" font-size="13.8" fill="#aab3bd">${esc(l)}</text>`).join('')}
      ${chipSvg}</g>
      <circle cx="20" cy="${y + 31}" r="8" fill="#0d1117" stroke="${c}" stroke-width="3"/>
      ${i === 0 ? `<circle cx="20" cy="${y + 31}" r="8" fill="none" stroke="${c}" class="ping"/>` : ''}</g>`;
    y += h + 16;
  });
  const total = y - 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${total + 8}" width="${W}" height="${total + 8}" role="img" aria-label="Experience at OrangeBD: intern, trainee, junior software engineer">
<style>
  text{font-family:${FONT}}
  .line{stroke-dasharray:${total};stroke-dashoffset:${total};animation:dr 1.8s cubic-bezier(.16,1,.3,1) forwards}
  @keyframes dr{to{stroke-dashoffset:0}}
  .job{animation:slidein .9s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:0 50%}
  @keyframes slidein{from{opacity:0;transform:translateX(30px) skewX(-4deg)}to{opacity:1;transform:none}}
  .ping{animation:pg 2s ease-out infinite;transform-box:fill-box;transform-origin:center}
  @keyframes pg{from{transform:scale(1);opacity:.9}to{transform:scale(2.4);opacity:0}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}.line{stroke-dashoffset:0}}
</style>
<defs><linearGradient id="lg" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2="${total - 20}"><stop offset="0" stop-color="#3fb950"/><stop offset=".5" stop-color="#58a6ff"/><stop offset="1" stop-color="#d2a8ff"/></linearGradient></defs>
<line class="line" x1="20" y1="30" x2="20" y2="${total - 20}" stroke="url(#lg)" stroke-width="2"/>
${out}
</svg>`;
}

// ------------------------------------------------------------------ projects orbit
function projects(repoCount) {
  const W = 900, H = 470, cx = 450, cy = 218, rx = 320, ry = 128, dur = 48;
  const P = [
    ['Employee management', '.NET 8 API + MVC client', 'C#', '#178600'],
    ['OrangeBD', 'Laravel API, Nuxt frontend', 'PHP', '#4F5D95'],
    ['Three-tier Web API', 'Layered ASP.NET API', 'C#', '#178600'],
    ['Portfolio', 'Personal site', 'Vue', '#41b883'],
    ['Student information', 'ASP.NET records app', 'C#', '#178600'],
    ['Authorization demo', 'Sign-in and roles', 'JavaScript', '#f1e05a'],
    ['Product and customer', 'ASP.NET manager', 'JavaScript', '#f1e05a'],
    ['TRP management', 'Rating records app', 'JavaScript', '#f1e05a'],
  ];
  const path = ellipsePath(cx, cy, rx, ry);
  const cards = P.map(([n, d, l, c], i) => `<g><g transform="translate(-105,-38)">
      <rect width="210" height="76" rx="12" fill="#161b22" stroke="#30363d"/>
      <text x="16" y="27" font-size="13.5" font-weight="600" fill="#58a6ff">${esc(n)}</text>
      <text x="16" y="47" font-size="12" fill="#8d96a0">${esc(d)}</text>
      <circle cx="21" cy="62" r="4.5" fill="${c}"/><text x="31" y="66" font-size="11.5" fill="#8d96a0">${esc(l)}</text></g>
      <animateMotion dur="${dur}s" begin="${-(i / P.length) * dur}s" repeatCount="indefinite" path="${path}"/></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Eight projects orbiting a core that shows ${repoCount} repositories">
<style>
  text{font-family:${FONT}}
  .tw{fill:#cfe3ff;animation:tw 3.2s ease-in-out infinite}
  @keyframes tw{50%{opacity:.15}}
  .pulse{animation:pu 3s ease-in-out infinite;transform-origin:${cx}px ${cy}px}
  @keyframes pu{50%{transform:scale(1.08);opacity:.6}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs>
  <radialGradient id="pbg" cx=".5" cy=".46" r=".7"><stop offset="0" stop-color="#132036"/><stop offset="1" stop-color="#0a0f18"/></radialGradient>
  <radialGradient id="cgl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#58a6ff" stop-opacity=".35"/><stop offset="1" stop-color="#58a6ff" stop-opacity="0"/></radialGradient>
  <clipPath id="fr"><rect x="0" y="${cy}" width="${W}" height="${H}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" rx="18" fill="url(#pbg)"/>
<g>${STARS(W, H, 40, 9)}</g>
<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#2b3a55" stroke-dasharray="3 6"/>
<g opacity=".45">${cards}</g>
<circle class="pulse" cx="${cx}" cy="${cy}" r="92" fill="url(#cgl)"/>
<circle cx="${cx}" cy="${cy}" r="58" fill="#0d1117" stroke="#58a6ff" stroke-width="2"/>
<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="32" font-weight="700" fill="#f0f6fc">${repoCount}</text>
<text x="${cx}" y="${cy + 26}" text-anchor="middle" font-size="11.5" fill="#8d96a0">repositories</text>
<g clip-path="url(#fr)">${cards}</g>
<text x="${cx}" y="${H - 18}" text-anchor="middle" font-size="12" fill="#6e7b91">Links to each project are listed below</text>
</svg>`;
}

// ------------------------------------------------------------------ stats: counters, ring, 3D language columns, streak
function stats(d) {
  const W = 900, H = 372;
  const st = streaks(d.weeks);
  const totalSize = d.langs.reduce((a, l) => a + l.size, 0) || 1;
  const top = [...d.langs].sort((a, b) => b.size - a.size).slice(0, 5).map((l) => ({ ...l, pct: Math.round((l.size / totalSize) * 100) }));
  const max = Math.max(...top.map((l) => l.pct), 1);
  const circ = 2 * Math.PI * 38;
  const rows = [['Total stars', d.stars], ['Commits (this year)', d.commits], ['Pull requests', d.prs], ['Public repositories', d.repos]];
  // isometric columns
  const shade = (hex, f) => { const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return '#' + [16, 8, 0].map((s) => Math.min(255, Math.round(((n >> s) & 255) * f)).toString(16).padStart(2, '0')).join(''); };
  const cols = top.map((l, i) => {
    const h = Math.max(8, (l.pct / max) * 120), x = 500 + 22 + i * 72, base = 230, w = 30, dx = 11, dy = 8;
    return `<g class="col" style="animation-delay:${(0.3 + i * 0.12).toFixed(2)}s">
      <path d="M${x},${base} v${-h} h${w} v${h} z" fill="${shade(l.color, 0.95)}"/>
      <path d="M${x + w},${base} v${-h} l${dx},${-dy} v${h} z" fill="${shade(l.color, 0.6)}"/>
      <path d="M${x},${base - h} l${dx},${-dy} h${w} l${-dx},${dy} z" fill="${shade(l.color, 1.3)}"/>
      <text x="${x + w / 2 + 4}" y="${base - h - 16}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#e6edf3">${l.pct}%</text></g>
      <text x="${x + w / 2}" y="${base + 20}" text-anchor="middle" font-size="11.5" fill="#8d96a0">${esc(l.name)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="GitHub stats: ${d.stars} stars, ${d.commits} commits, ${d.prs} pull requests, ${d.repos} repositories; top languages ${top.map((l) => l.name + ' ' + l.pct + '%').join(', ')}; current streak ${st.cur} days, longest ${st.longest} days">
<style>
  text{font-family:${FONT}}
  .card{animation:up .9s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:50% 100%}
  @keyframes up{from{opacity:0;transform:translateY(30px) skewY(2deg) scale(.96)}to{opacity:1;transform:none}}
  .ring{stroke-dasharray:${circ.toFixed(1)};stroke-dashoffset:${circ.toFixed(1)};animation:rg 1.8s .4s cubic-bezier(.16,1,.3,1) forwards}
  @keyframes rg{to{stroke-dashoffset:${(circ * (1 - st.activePct / 100)).toFixed(1)}}}
  .col{animation:grow 1.2s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:50% 100%}
  @keyframes grow{from{transform:scaleY(0);opacity:0}to{transform:none;opacity:1}}
  .fl{animation:fl 1.1s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 100%}
  @keyframes fl{to{transform:scale(1.12) rotate(-5deg)}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}.ring{stroke-dashoffset:${(circ * (1 - st.activePct / 100)).toFixed(1)}}}
</style>
<defs><linearGradient id="cg" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#1b2433"/><stop offset="1" stop-color="#121821"/></linearGradient></defs>
<g class="card"><rect x="2" y="2" width="438" height="254" rx="14" fill="url(#cg)" stroke="#30363d"/>
  <text x="24" y="38" font-size="15" font-weight="600" fill="#58a6ff">Rifat's GitHub stats</text>
  ${rows.map(([k, v], i) => `<text x="24" y="${82 + i * 38}" font-size="14" fill="#c9d1d9">${esc(k)}</text><text x="270" y="${82 + i * 38}" text-anchor="end" font-size="14.5" font-weight="700" fill="#f0f6fc">${num(v)}</text>`).join('')}
  <circle cx="358" cy="138" r="38" fill="none" stroke="#21262d" stroke-width="8"/>
  <circle class="ring" cx="358" cy="138" r="38" fill="none" stroke="#58a6ff" stroke-width="8" stroke-linecap="round" transform="rotate(-90 358 138)"/>
  <text x="358" y="144" text-anchor="middle" font-size="19" font-weight="700" fill="#f0f6fc">${st.activePct}%</text>
  <text x="358" y="200" text-anchor="middle" font-size="11.5" fill="#8d96a0">days active</text></g>
<g class="card" style="animation-delay:.12s"><rect x="460" y="2" width="438" height="254" rx="14" fill="url(#cg)" stroke="#30363d"/>
  <text x="482" y="38" font-size="15" font-weight="600" fill="#58a6ff">Most used languages</text>
  ${cols}</g>
<g class="card" style="animation-delay:.24s"><rect x="2" y="274" width="896" height="94" rx="14" fill="url(#cg)" stroke="#30363d"/>
  <text x="150" y="318" text-anchor="middle" font-size="28" font-weight="700" fill="#f0f6fc">${num(d.total)}</text>
  <text x="150" y="346" text-anchor="middle" font-size="12.5" fill="#8d96a0">Total contributions</text>
  <line x1="300" y1="294" x2="300" y2="348" stroke="#30363d"/>
  <g transform="translate(408,295)"><path class="fl" d="M10 0c2 6 8 8 8 15a8 8 0 0 1-16 0c0-4 2-6 4-8 0 3 1 5 3 5 0-5 1-8 1-12z" fill="#f0883e"/></g>
  <text x="${450 + 16}" y="318" text-anchor="middle" font-size="28" font-weight="700" fill="#f0883e">${st.cur}</text>
  <text x="450" y="346" text-anchor="middle" font-size="12.5" fill="#8d96a0">Current streak (days)</text>
  <line x1="600" y1="294" x2="600" y2="348" stroke="#30363d"/>
  <text x="750" y="318" text-anchor="middle" font-size="28" font-weight="700" fill="#f0f6fc">${st.longest}</text>
  <text x="750" y="346" text-anchor="middle" font-size="12.5" fill="#8d96a0">Longest streak (days)</text></g>
</svg>`;
}

// ------------------------------------------------------------------ contribution city
function city(d) {
  const W = 900, H = 340;
  const weeks = d.weeks.slice(-52);
  const NW = weeks.length;
  const AX = 0.95, AZ = 0.42, BX = 0.16, BZ = 0.5, GAP = 1.18, Q = 0.42;
  const sc = (W - 56) / (NW * GAP * AX + 8 * AZ);
  const maxN = Math.max(1, ...weeks.flat().map((x) => x.n));
  const hs = 100 / maxN;
  const ox = 34 - (-(NW / 2) * GAP * AX - 3.5 * GAP * AZ) * sc;
  const oy = H - 40 - ((NW / 2) * GAP * BX + 4 * GAP * BZ) * sc;
  const pr = (x, z, h) => [ox + (x * AX - z * AZ) * sc, oy + (x * BX + z * BZ) * sc - h];
  const P = (pts) => pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const TOP = ['#1b2433', '#0f5c3a', '#13824c', '#2bb365', '#5ef08f'];
  const lvl = (n) => (n === 0 ? 0 : n <= maxN * 0.25 ? 1 : n <= maxN * 0.5 ? 2 : n <= maxN * 0.75 ? 3 : 4);
  const mix = (hex, f) => { const n = parseInt(hex.slice(1), 16); return '#' + [16, 8, 0].map((s) => Math.min(255, Math.round(((n >> s) & 255) * f)).toString(16).padStart(2, '0')).join(''); };
  const SWEEP = 16; // seconds for the highlight to cross the year
  let body = '';
  weeks.forEach((days, w) => {
    let g = '';
    days.forEach((day, di) => {
      const x = (w - NW / 2) * GAP, z = (di - 3.5) * GAP;
      const h = day.n ? 3 + day.n * hs : 1.2;
      const col = TOP[lvl(day.n)];
      const a = [x - Q, z - Q], b = [x + Q, z - Q], c = [x + Q, z + Q], e = [x - Q, z + Q];
      const front = [pr(...e, 0), pr(...c, 0), pr(...c, h), pr(...e, h)];
      g += `<g class="b" style="animation-delay:${(w / NW * 1.2).toFixed(2)}s"><title>${day.date}: ${day.n} contribution${day.n === 1 ? '' : 's'}</title>`;
      g += `<polygon points="${P([pr(...b, 0), pr(...c, 0), pr(...c, h), pr(...b, h)])}" fill="${mix(col, 0.55)}"/>`;
      g += `<polygon points="${P(front)}" fill="${mix(col, 0.78)}"/>`;
      if (h > 18 && day.n >= maxN * 0.35) {
        const rows = Math.floor(h / 7);
        for (let r = 1; r < rows; r++) for (let k = 0; k < 2; k++) {
          if ((day.date.charCodeAt(9) + r * 3 + k * 5) % 10 < 4) continue;
          const u = 0.28 + k * 0.44;
          const fx = front[0][0] + (front[1][0] - front[0][0]) * u, fy = front[0][1] + (front[1][1] - front[0][1]) * u - r * 7;
          g += `<rect x="${(fx - 1).toFixed(1)}" y="${(fy - 1.5).toFixed(1)}" width="2" height="2.5" fill="#ffe096" opacity=".6"/>`;
        }
      }
      g += `<polygon points="${P([pr(...a, h), pr(...b, h), pr(...c, h), pr(...e, h)])}" fill="${mix(col, 1.1)}"/>`;
      g += `</g>`;
    });
    body += `<g class="wk" style="animation-delay:${(w / NW * SWEEP).toFixed(2)}s">${g}</g>`;
  });
  const x0 = -(NW / 2) * GAP - 0.8, x1 = (NW / 2 - 1) * GAP + 0.8, z0 = -3.5 * GAP - 0.8, z1 = 3.5 * GAP + 0.8;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let months = '', lastM = -1;
  weeks.forEach((days, w) => {
    const m = new Date(days[0].date + 'T00:00:00Z').getUTCMonth();
    if (m !== lastM) { lastM = m; const [mx, my] = pr((w - NW / 2) * GAP, z1 + 0.6, 0); months += `<text x="${mx.toFixed(1)}" y="${(my + 16).toFixed(1)}" font-size="11" fill="#6e7b91" text-anchor="middle">${MON[m]}</text>`; }
  });
  const [bx0] = pr(x0, 0, 0), [bx1] = pr(x1, 0, 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="3D contribution city: ${num(d.total)} contributions in the last year, one building per day">
<style>
  text{font-family:${FONT}}
  .tw{fill:#cfe3ff;animation:tw 3.2s ease-in-out infinite}
  @keyframes tw{50%{opacity:.15}}
  .b{animation:grow 1.4s cubic-bezier(.16,1,.3,1) both;transform-box:fill-box;transform-origin:50% 100%}
  @keyframes grow{from{transform:scaleY(0)}to{transform:none}}
  .wk{animation:hl ${SWEEP}s linear infinite}
  @keyframes hl{0%{filter:none;transform:none}2%{filter:brightness(1.7) saturate(1.2);transform:translateY(-6px)}5%,100%{filter:none;transform:none}}
  .beam{animation:bm ${SWEEP}s linear infinite}
  @keyframes bm{from{transform:translateX(0)}to{transform:translateX(${(bx1 - bx0).toFixed(1)}px)}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}.beam{display:none}}
</style>
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04070f"/><stop offset=".62" stop-color="#0a1424"/><stop offset="1" stop-color="#0c2a22"/></linearGradient>
  <linearGradient id="bmg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ef08f" stop-opacity="0"/><stop offset="1" stop-color="#5ef08f" stop-opacity=".18"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" rx="16" fill="url(#sky)"/>
<g>${STARS(W, H * 0.45, 50, 21)}</g>
<polygon points="${P([pr(x0, z0, 0), pr(x1, z0, 0), pr(x1, z1, 0), pr(x0, z1, 0)])}" fill="#0b1320"/>
<polygon points="${P([pr(x0, z1, 0), pr(x1, z1, 0), pr(x1, z1, -6), pr(x0, z1, -6)])}" fill="#070c15"/>
<polygon points="${P([pr(x1, z0, 0), pr(x1, z1, 0), pr(x1, z1, -6), pr(x1, z0, -6)])}" fill="#050911"/>
<rect class="beam" x="${(bx0 - 16).toFixed(1)}" y="0" width="32" height="${(oy + 10).toFixed(1)}" fill="url(#bmg)"/>
${body}
${months}
<text x="${W - 20}" y="28" text-anchor="end" font-size="12.5" fill="#7ee787">${num(d.total)} contributions in the last year</text>
</svg>`;
}

// ------------------------------------------------------------------ main
const token = process.env.GITHUB_TOKEN;
let data;
try {
  data = token ? await liveData(token) : sampleData();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
if (data.sample) console.log('No GITHUB_TOKEN: using sample data');
else await freshAvatar();
save('hero.svg', hero());
save('about.svg', about());
save('experience.svg', experience());
save('projects.svg', projects(data.repos));
save('stats.svg', stats(data));
save('city.svg', city(data));
