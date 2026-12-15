// Page publique, rendue par le serveur : lisible sans JavaScript.
import { themeCss } from './themes.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} et ${a.at(-1)}`;
const hour = t => { const d = new Date(t), m = d.getMinutes(); return `${d.getHours()} h${m ? ' ' + String(m).padStart(2, '0') : ''}`.replace(/ /g, '\u00a0'); };
const day = t => {
  const d = new Date(t), o = { weekday: 'long', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) };
  const n = d.getDate();
  return d.toLocaleDateString('fr-FR', { ...o, day: 'numeric' }).replace(` ${n} `, ` ${n === 1 ? '1er' : n}\u00a0`);
};
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const range = m => sameDay(m.start, m.end) ? `${day(m.start)}, de ${hour(m.start)} à ${hour(m.end)}` : `du ${day(m.start)} à ${hour(m.start)} au ${day(m.end)} à ${hour(m.end)}`;

const SVG = d => `<svg aria-hidden="true" viewBox="0 0 24 24">${d}</svg>`;
const CAL = SVG('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>');
const WARN = SVG('<path d="M12 4l9 16H3zM12 10v4M12 17v.5"/>');
const SUN = '<svg aria-hidden="true" class="d" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/></svg>';
const MOON = '<svg aria-hidden="true" class="l" viewBox="0 0 24 24"><path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/></svg>';

const CSS = `*{box-sizing:border-box}body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:15px/1.45 Roboto,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1040px;margin:0 auto;padding:64px 24px 40px;display:grid;gap:32px}
header{display:flex;align-items:center;gap:20px}.tit{flex:1;min-width:0}.tit p{margin:4px 0 0;color:var(--muted);overflow-wrap:anywhere;white-space:pre-line}.logo{width:56px;height:56px;flex:none;object-fit:contain}h1{margin:0;font-size:34px;line-height:1.2;font-weight:600;letter-spacing:-.3px;overflow-wrap:anywhere}
.etat{display:flex;align-items:center;gap:10px}.p{width:9px;height:9px;border-radius:50%;flex:none;background:var(--muted)}.ok .p{background:var(--ok)}.warn .p{background:var(--warn)}.bad .p{background:var(--bad)}
button{width:44px;height:44px;padding:0;display:grid;place-items:center;background:var(--card);border:1px solid var(--line);border-radius:10px;color:var(--text);cursor:pointer}
svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.700;stroke-linecap:round;stroke-linejoin:round;flex:none}button svg{width:20px;height:20px}.d{display:var(--d)}.l{display:var(--l)}
.infos{display:grid;gap:16px}.infos[hidden]{display:none}.info{display:flex;gap:16px;padding:20px 24px;border:1px solid var(--warn);border-radius:12px}.info>svg{color:var(--warn)}.info.bad{border-color:var(--bad)}.info.bad>svg{color:var(--bad)}
h2{margin:0 0 4px;font-size:17px;line-height:1.35;font-weight:600}.info div{min-width:0}.info p{margin:0;color:var(--muted);overflow-wrap:anywhere;white-space:pre-line}.info p+p{margin-top:6px;font-size:14px}
nav{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(290px,100%),1fr));gap:16px}
nav a{display:flex;align-items:center;gap:16px;padding:24px;min-width:0;background:var(--card);border:1px solid var(--line);border-radius:12px;color:inherit;text-decoration:none}nav a:hover{border-color:var(--accent)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
nav img,.ini{width:44px;height:44px;flex:none;object-fit:contain}.ini{display:grid;place-items:center;border-radius:10px;background:var(--line);font-size:20px;font-weight:600}.fond{background:#fff;border-radius:7px;padding:4px}
.nom{flex:1;min-width:0;overflow-wrap:anywhere}.nom b{display:block;font-size:19px;line-height:1.3;font-weight:600}.nom span{font-size:14px;color:var(--muted)}
.st{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted);white-space:nowrap}.st.warn{color:var(--warn)}.st.bad{color:var(--bad)}
footer{font-size:13px;color:var(--muted)}
@media(max-width:600px){main{padding:32px 16px 20px;gap:20px}header{flex-wrap:wrap;gap:10px 12px}h1{font-size:28px}.logo{width:44px;height:44px}.etat{order:1;flex-basis:100%}.etat:empty{display:none}nav{gap:10px}nav a{padding:14px 16px}nav img,.ini{width:34px;height:34px}.nom b{font-size:17px}.info{padding:16px}}`;

const JS = `const r=document.documentElement,K='statut-mode';
document.getElementById('mode').onclick=()=>{const c=getComputedStyle(r).getPropertyValue('--d').trim()==='none'?'sombre':'clair';r.dataset.mode=c;try{localStorage.setItem(K,c)}catch{}};
let v='';const maj=async()=>{if(document.hidden)return;try{const x=await fetch('/',{cache:'no-store'});if(!x.ok)return;const n=x.headers.get('x-statut');if(n===v)return;v=n;const d=new DOMParser().parseFromString(await x.text(),'text/html');for(const i of['etat','infos','services','pied']){const a=document.getElementById(i),b=d.getElementById(i);if(a&&b&&a.outerHTML!==b.outerHTML)a.replaceWith(document.adoptNode(b))}}catch{}};
setInterval(maj,60000);document.addEventListener('visibilitychange',maj);`;

const img = s => {
  if (!s.icon) return `<span class="ini" aria-hidden="true">${esc([...s.name][0].toUpperCase())}</span>`;
  const t = (f, c) => `<img src="/icones/${f}" alt="" width="44" height="44"${c}>`;
  if (s.icon === 'karakeep') return t('karakeep.svg', ' class="d" loading="lazy"') + t('karakeep-clair.svg', ' class="l" loading="lazy"');
  return t(s.icon.includes('.') ? s.icon : s.icon + '.svg', s.icon === 'freshrss' ? ' class="fond"' : '');
};

export function renderPage({ db, live, lastCheck, nonce }) {
  const now = Date.now(), { settings } = db;
  const shown = db.services.filter(s => s.visible && s.url);
  const hits = x => shown.filter(s => x.services === 'all' || x.services.includes(s.id));
  // une annonce qui ne vise que des services masqués n'apparaît pas
  const seen = x => x.services === 'all' || hits(x).length;
  const inc = db.incidents.filter(seen);
  const mt = db.maintenances.filter(m => m.end > now && seen(m)).sort((a, b) => a.start - b.start);
  const on = mt.filter(m => m.start <= now), next = mt.filter(m => m.start > now);

  const status = s => {
    if (inc.some(i => hits(i).includes(s))) return ['bad', 'En panne'];
    if (on.some(m => hits(m).includes(s))) return ['warn', 'Maintenance'];
    const l = live.get(s.id);
    return !l ? ['', 'Vérification'] : l.up ? ['ok', 'En ligne'] : ['bad', 'Hors ligne'];
  };
  const st = new Map(shown.map(s => [s, status(s)])), kinds = [...st.values()].map(x => x[0]);
  const head = inc.length || kinds.includes('bad') ? ['bad', 'Service perturbé'] : on.length ? ['warn', 'Maintenance en cours']
    : !shown.length || kinds.includes('') ? ['', shown.length ? 'Vérification en cours' : ''] : ['ok', 'Tout fonctionne'];

  const who = (x, one, many) => x.services === 'all' ? `Tous les services ${many}` : `${list(hits(x).map(s => s.name))} ${hits(x).length > 1 ? many : one}`;
  const box = (c, ic, t, ...ps) => `<section class="info ${c}">${ic}<div><h2>${esc(t)}</h2>${ps.filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')}</div></section>`;
  const join = (a, b) => [a, b].filter(Boolean).join('\n');
  const infos = [
    ...inc.map(i => box('bad', WARN, i.services === 'all' ? 'Le serveur est en panne' : who(i, 'est en panne', 'sont en panne'), i.message, `Signalé ${sameDay(i.since, now) ? '' : day(i.since) + ' '}à ${hour(i.since)}`)),
    ...on.map(m => box('', CAL, `${m.title ? m.title + ' :' : 'Maintenance'} en cours jusqu’${sameDay(m.end, now) ? 'à' : `au ${day(m.end)} à`} ${hour(m.end)}`, join(who(m, 'est indisponible.', 'sont indisponibles.'), m.message)))
  ];
  if (next.length) {
    const [m, ...rest] = next;
    infos.push(box('', CAL, `Maintenance ${range(m)}`, join([m.title && `${m.title}.`, who(m, 'sera indisponible.', 'seront indisponibles.')].filter(Boolean).join(' '), m.message),
      rest.length && rest.slice(0, 3).map(x => `Ensuite : ${range(x)}, ${x.services === 'all' ? 'tous les services' : list(hits(x).map(s => s.name))}.`).join('\n')));
  }
  return `<!doctype html><html lang="fr" data-mode="${settings.mode}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(settings.title)}</title><link rel="icon" href="${settings.logo ? `/icones/${settings.logo}` : '/favicon.svg'}"><style nonce="${nonce}">${themeCss(settings)}${CSS}</style>${settings.umamiScript && settings.umamiId ? `<script defer nonce="${nonce}" src="${esc(settings.umamiScript)}" data-website-id="${esc(settings.umamiId)}"></script>` : ''}<script nonce="${nonce}">try{const m=localStorage.getItem('statut-mode');if(m==='sombre'||m==='clair')document.documentElement.dataset.mode=m}catch{}</script></head><body><main><header>${settings.logo ? `<img class="logo" src="/icones/${settings.logo}" alt="" width="56" height="56">` : ''}<div class="tit"><h1>${esc(settings.title)}</h1>${settings.intro ? `<p>${esc(settings.intro)}</p>` : ''}</div><div id="etat" class="etat ${head[0]}" role="status">${head[1] ? `<span class="p"></span>${head[1]}` : ''}</div><button id="mode" type="button" aria-label="Changer entre clair et sombre">${SUN}${MOON}</button></header><div id="infos" class="infos"${infos.length ? '' : ' hidden'}>${infos.join('')}</div><nav id="services" aria-label="Services">${shown.map(s => { const [c, t] = st.get(s); return `<a href="${esc(s.url)}">${img(s)}<span class="nom"><b>${esc(s.name)}</b><span>${esc(s.desc)}</span></span><span class="st ${c}"><span class="p"></span>${t}</span></a>`; }).join('') || '<p>Aucun service pour le moment.</p>'}</nav><footer id="pied">${lastCheck && shown.length ? `Dernière vérification à ${hour(lastCheck)}` : ''}</footer></main><script nonce="${nonce}">${JS}</script></body></html>`;
}
