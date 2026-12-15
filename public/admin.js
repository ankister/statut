'use strict';
let S = null, tab = location.hash.slice(1) || 'maintenances', toastTimer;
const app = document.getElementById('app');
// Tout passe par textContent : aucune donnée n'est interprétée comme du HTML.
function h(tag, at = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const toast = t => { const e = document.getElementById('toast'); e.textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => e.textContent = '', 4000); };
async function api(method, url, data) {
  let r;
  try { r = await fetch('/api/' + url, { method, headers: data instanceof Blob || data === undefined ? {} : { 'content-type': 'application/json' }, body: data instanceof Blob || data === undefined ? data : JSON.stringify(data) }); }
  catch { throw new Error('Le serveur ne répond pas.'); }
  const j = await r.json().catch(() => ({ error: `Erreur ${r.status}` }));
  if (r.status === 401 && S) { S = null; start(); }
  if (!r.ok) throw new Error(j.error);
  return j;
}
// Formulaire avec message d'erreur et bouton bloqué pendant l'envoi
function form(cls, submit, ...kids) {
  const err = h('p', { class: 'erreur', role: 'alert' });
  return h('form', { class: cls, onsubmit: async ev => {
    ev.preventDefault(); err.textContent = '';
    const b = ev.submitter; if (b) b.disabled = true;
    try { await submit(); } catch (e) { err.textContent = e.message; } finally { if (b) b.disabled = false; }
  } }, ...kids.slice(0, -1), err, kids.at(-1));
}
const act = fn => async ev => { const b = ev.currentTarget; b.disabled = true; try { await fn(); } catch (e) { toast(e.message); } finally { b.disabled = false; } };
const field = (label, input) => h('label', { class: 'champ' }, label, input);
const input = (value = '', at = {}) => h('input', { type: 'text', value, ...at });

function icon(s, big) {
  const c = big ? 'ic g' : 'ic';
  if (!s.icon) return [h('span', { class: c + ' ini', 'aria-hidden': 'true' }, ([...s.name][0] || '?').toUpperCase())];
  if (s.icon === 'karakeep') return [h('img', { class: c + ' d', src: '/icones/karakeep.svg', alt: '' }), h('img', { class: c + ' l', src: '/icones/karakeep-clair.svg', alt: '' })];
  return [h('img', { class: c + (s.icon === 'freshrss' ? ' fond' : ''), src: '/icones/' + (s.icon.includes('.') ? s.icon : s.icon + '.svg'), alt: '' })];
}
const names = x => x.services === 'all' ? 'Tous les services' : S.services.filter(s => x.services.includes(s.id)).map(s => s.name).join(', ');
const fmt = l => new Date(l).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function picker(sel) {
  const all = h('input', { type: 'checkbox', checked: sel === 'all' });
  const boxes = S.services.map(s => h('input', { type: 'checkbox', value: s.id, checked: sel === 'all' || sel.includes(s.id), disabled: sel === 'all' }));
  all.onchange = () => boxes.forEach(b => { b.checked = all.checked; b.disabled = all.checked; });
  return {
    el: h('fieldset', {}, h('legend', {}, 'Services concernés'), h('label', { class: 'coche' }, all, 'Tout le serveur'), h('div', { class: 'choix' }, S.services.map((s, i) => h('label', {}, boxes[i], icon(s), s.name)))),
    get: () => all.checked ? 'all' : boxes.filter(b => b.checked).map(b => b.value)
  };
}
function dialog(title, build) {
  const d = h('dialog', { onclose: () => d.remove() });
  d.append(h('div', { class: 'pile' }, h('h2', {}, title), build(() => d.close())));
  document.body.append(d); d.showModal();
}
const buttons = (close, label, cls = 'fort') => h('div', { class: 'actions' }, h('button', { class: cls }, label), h('button', { type: 'button', onclick: close }, 'Annuler'));
const ask = (text, label, fn) => dialog('Confirmer', close => form('', async () => { await fn(); close(); }, h('p', {}, text), buttons(close, label, 'danger')));
const update = (s, msg) => { S = s; draw(); if (msg) toast(msg); };

/* ---------- Maintenances ---------- */
function maintForm(m, close) {
  const t = input(m?.title, { maxlength: 80, placeholder: 'Mise à jour du serveur' }), a = h('input', { type: 'datetime-local', value: m?.startLocal || '', required: true }), b = h('input', { type: 'datetime-local', value: m?.endLocal || '', required: true });
  const p = picker(m?.services || []), x = h('textarea', { rows: 3, maxlength: 500 }); x.value = m?.message || '';
  a.onchange = () => { if (a.value && (!b.value || b.value <= a.value)) { const d = new Date(a.value + 'Z'); d.setUTCHours(d.getUTCHours() + 1); b.value = d.toISOString().slice(0, 16); } };
  return form(close ? '' : 'carte', async () => {
    const s = await api(m ? 'PUT' : 'POST', 'maintenances' + (m ? '/' + m.id : ''), { title: t.value, start: a.value, end: b.value, services: p.get(), message: x.value });
    close?.(); update(s, m ? 'Maintenance modifiée' : 'Maintenance programmée');
  }, !close && h('h2', {}, 'Programmer une maintenance'), h('div', { class: 'champs' }, field('Début', a), field('Fin', b)), p.el, field('Titre (facultatif)', t), field('Message affiché (facultatif)', x),
    close ? buttons(close, 'Enregistrer') : h('button', { class: 'fort' }, 'Programmer'));
}
function maintRow(m) {
  return h('div', { class: 'ligne' }, h('div', { class: 'txt' }, h('b', {}, m.title || 'Maintenance'), m.phase === 'encours' && h('span', { class: 'pastille warn' }, h('i'), 'En cours'), h('span', { class: 'gris' }, m.startLocal.slice(0, 10) === m.endLocal.slice(0, 10) ? `${fmt(m.startLocal)} – ${m.endLocal.slice(11)}` : `Du ${fmt(m.startLocal)} au ${fmt(m.endLocal)}`), h('span', { class: 'gris' }, names(m))),
    h('div', { class: 'actions' }, m.phase !== 'finie' && h('button', { type: 'button', onclick: () => dialog('Modifier la maintenance', c => maintForm(m, c)) }, 'Modifier'),
      h('button', { type: 'button', class: 'danger', onclick: () => ask(`Supprimer « ${m.title || 'Maintenance'} » ?`, 'Supprimer', async () => update(await api('DELETE', 'maintenances/' + m.id), 'Maintenance supprimée')) }, 'Supprimer')));
}
function maintTab() {
  const live = S.maintenances.filter(m => m.phase !== 'finie'), done = S.maintenances.filter(m => m.phase === 'finie').reverse();
  return h('div', { class: 'cols' }, maintForm(), h('section', {}, h('h2', {}, 'À venir et en cours'), h('p', { class: 'gris' }, live.length ? ' ' : 'Aucune maintenance programmée.'), live.map(maintRow),
    done.length ? h('details', {}, h('summary', { class: 'coche' }, `Terminées (${done.length})`), done.map(maintRow)) : null));
}

/* ---------- Pannes ---------- */
function incForm(i) {
  dialog(i ? 'Modifier la panne' : 'Signaler une panne', close => {
    const p = picker(i?.services || []), x = h('textarea', { rows: 3, maxlength: 500, placeholder: 'Je suis dessus, retour prévu ce soir.' }); x.value = i?.message || '';
    return form('', async () => { const s = await api(i ? 'PUT' : 'POST', 'incidents' + (i ? '/' + i.id : ''), { services: p.get(), message: x.value }); close(); update(s, i ? 'Panne modifiée' : 'Panne affichée sur la page'); }, p.el, field('Message affiché (facultatif)', x), buttons(close, i ? 'Enregistrer' : 'Afficher la panne'));
  });
}
const incidents = () => S.incidents.length ? h('section', { class: 'alerte', 'aria-label': 'Pannes en cours' }, S.incidents.map(i => h('div', { class: 'ligne' }, h('div', { class: 'txt' }, h('b', {}, `En panne : ${names(i)}`), i.message && h('span', { class: 'gris' }, i.message)),
  h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => incForm(i) }, 'Modifier'), h('button', { type: 'button', class: 'fort', onclick: act(async () => update(await api('DELETE', 'incidents/' + i.id), 'Panne terminée')) }, 'C’est réparé'))))) : null;

/* ---------- Services ---------- */
const plain = s => { const { live, ...r } = s; return r; };
const putServices = async (list, msg) => update(await api('PUT', 'services', { services: list.map(plain) }), msg);
function serviceForm(s) {
  dialog(s ? `Modifier ${s.name}` : 'Ajouter un service', close => {
    let ic = s?.icon || '';
    const n = input(s?.name, { required: true, maxlength: 40 }), d = input(s?.desc, { maxlength: 80 }), u = input(s?.url, { type: 'url', placeholder: 'https://' }), c = input(s?.checkUrl, { type: 'url', placeholder: 'https://' }), v = h('input', { type: 'checkbox', checked: s?.visible ?? true });
    const prev = h('span', { class: 'actions' }), sel = h('select', {}), show = () => prev.replaceChildren(...icon({ name: n.value || '?', icon: ic }, true));
    const fill = () => { sel.replaceChildren(...[['', 'Première lettre du nom'], ...S.builtin.map(b => [b, b[0].toUpperCase() + b.slice(1)]), ...(ic.includes('.') ? [[ic, 'Image envoyée']] : [])].map(([k, t]) => h('option', { value: k }, t))); sel.value = ic; show(); };
    sel.onchange = () => { ic = sel.value; show(); }; n.oninput = () => !ic && show();
    const err = h('p', { class: 'erreur', role: 'alert' });
    const file = h('input', { type: 'file', class: 'cache', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', 'aria-label': 'Envoyer une image', onchange: async () => { err.textContent = ''; if (!file.files[0]) return; try { ic = (await api('POST', 'icon', file.files[0])).icon; fill(); } catch (e) { err.textContent = e.message; } } });
    fill();
    return form('', async () => {
      const x = { ...(s ? plain(s) : {}), name: n.value, desc: d.value, url: u.value, checkUrl: c.value, icon: ic, visible: v.checked };
      await putServices(s ? S.services.map(o => o.id === s.id ? x : o) : [...S.services, x], 'Service enregistré'); close();
    }, h('div', { class: 'champs' }, field('Nom', n), field('Description', d)), field('Adresse publique', u), field('Adresse à vérifier, si différente (facultatif)', c),
      field('Icône', sel), h('div', { class: 'actions' }, prev, h('label', { class: 'fichier' }, 'Envoyer une image', file)), err, h('label', { class: 'coche' }, v, 'Afficher sur la page publique'), buttons(close, 'Enregistrer'));
  });
}
function serviceTab() {
  const L = S.services, move = (i, d) => act(async () => { const a = [...L]; [a[i], a[i + d]] = [a[i + d], a[i]]; await putServices(a); });
  const pill = s => { const [c, t] = !s.url ? ['warn', 'Adresse à renseigner : pas encore sur la page'] : !s.visible ? ['', 'Masqué'] : !s.live ? ['', 'Vérification en cours'] : s.live.up ? ['ok', 'En ligne'] : ['bad', `Hors ligne : ${s.live.reason}`]; return h('span', { class: 'pastille ' + c }, h('i'), t); };
  return h('section', { class: 'pile' }, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'fort', onclick: () => serviceForm() }, 'Ajouter un service'), h('button', { type: 'button', onclick: act(async () => update(await api('POST', 'check'), 'Vérification terminée')) }, 'Vérifier maintenant')),
    h('div', {}, L.map((s, i) => h('div', { class: 'ligne' }, icon(s, true), h('div', { class: 'txt' }, h('b', {}, s.name), s.url && h('span', { class: 'gris' }, s.url), pill(s)),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'carre', disabled: !i, 'aria-label': `Monter ${s.name}`, onclick: move(i, -1) }, '↑'), h('button', { type: 'button', class: 'carre', disabled: i === L.length - 1, 'aria-label': `Descendre ${s.name}`, onclick: move(i, 1) }, '↓'),
        h('button', { type: 'button', onclick: () => serviceForm(s) }, 'Modifier'), h('button', { type: 'button', class: 'danger', onclick: () => ask(`Supprimer ${s.name} ? Il sera aussi retiré des maintenances et des pannes.`, 'Supprimer', () => putServices(L.filter(x => x.id !== s.id), 'Service supprimé')) }, 'Supprimer'))))));
}

/* ---------- Réglages ---------- */
function settingsTab() {
  const v = { ...S.settings }, box = h('div', { class: 'pile' }); let view = v.mode === 'clair' ? 'light' : 'dark';
  const title = input(v.title, { required: true, maxlength: 60 }), every = h('input', { type: 'number', min: 30, max: 3600, value: v.interval, required: true });
  const intro = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Bienvenue ! Une question ? Écris-moi.', oninput: () => preview() }); intro.value = v.intro;
  title.oninput = () => preview();
  const lerr = h('p', { class: 'erreur', role: 'alert' }), lbox = h('div', { class: 'actions' });
  const setLogo = l => { v.logo = l; drawLogo(); preview(); };
  const drawLogo = () => {
    const file = h('input', { type: 'file', class: 'cache', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', 'aria-label': 'Envoyer une icône d’en-tête', onchange: async () => { lerr.textContent = ''; if (!file.files[0]) return; try { setLogo((await api('POST', 'icon', file.files[0])).icon); } catch (e) { lerr.textContent = e.message; } } });
    lbox.replaceChildren(...[v.logo && h('img', { class: 'ic g', src: '/icones/' + v.logo, alt: '' }), h('label', { class: 'fichier' }, v.logo ? 'Changer l’image' : 'Envoyer une image', file), v.logo && h('button', { type: 'button', class: 'danger', onclick: () => setLogo('') }, 'Retirer')].filter(Boolean));
  };
  drawLogo();
  const swatches = kind => h('div', { class: 'themes' }, Object.entries(S.themes[kind]).map(([n, p]) => {
    const e = h('span', { class: 'ech' }, h('i'), h('i'), h('i')); e.style.background = p.bg; [...e.children].forEach((x, i) => x.style.background = i < 2 ? p.card : p.accent);
    return h('button', { type: 'button', 'aria-pressed': String(v[kind] === n), onclick: ev => { v[kind] = n; view = kind; for (const b of ev.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === ev.currentTarget)); preview(); } }, e, h('span', {}, n));
  }));
  function preview() {
    const p = S.themes[view][v[view]], light = view === 'light', a = h('div', { class: 'apercu' });
    Object.assign(a.style, { background: p.bg, color: p.text });
    for (const [k, x] of Object.entries({ '--d': light ? 'none' : 'block', '--l': light ? 'block' : 'none' })) a.style.setProperty(k, x);
    const bd = h('div', { class: 'bd' }, h('b', {}, 'Maintenance samedi, de 14 h à 16 h')); bd.style.borderColor = light ? '#a85a00' : '#fbbf24';
    const gr = h('div', { class: 'gr' }, S.services.slice(0, 6).map(s => { const d = h('div', {}, icon(s), s.name); Object.assign(d.style, { background: p.card, borderColor: p.line }); return d; }));
    const sub = intro.value.trim() && h('span', { class: 'sub' }, intro.value.trim()); if (sub) sub.style.color = p.muted;
    a.append(h('div', { class: 'ent' }, v.logo && h('img', { class: 'ic g', src: '/icones/' + v.logo, alt: '' }), h('div', {}, h('strong', {}, title.value || 'Statut'), sub)), bd, gr);
    box.replaceChildren(h('h3', {}, `Aperçu : ${v[view]}`), a);
  }
  preview();
  const modes = [['auto', 'Comme l’appareil'], ['sombre', 'Toujours sombre'], ['clair', 'Toujours clair']].map(([k, t]) => h('label', { class: 'coche' }, h('input', { type: 'radio', name: 'mode', checked: v.mode === k, onchange: () => { v.mode = k; if (k !== 'auto') { view = k === 'clair' ? 'light' : 'dark'; preview(); } } }), t));
  const uScript = input(v.umamiScript, { type: 'url', maxlength: 500, placeholder: 'https://umami.exemple.fr/script.js' }), uId = input(v.umamiId, { maxlength: 36, placeholder: '1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f', spellcheck: 'false' });
  const c = input('', { type: 'password', autocomplete: 'current-password', required: true }), n = input('', { type: 'password', autocomplete: 'new-password', minlength: 10, required: true });
  return h('div', { class: 'cols' }, form('', async () => {
    const s = await api('PUT', 'settings', { ...v, title: title.value, intro: intro.value, interval: Number(every.value), umamiScript: uScript.value, umamiId: uId.value });
    document.getElementById('theme').href = '/theme.css?' + Date.now(); update(s, 'Réglages enregistrés');
  }, h('h3', {}, 'En-tête'), field('Titre de la page', title), field('Texte sous le titre (facultatif)', intro), h('fieldset', {}, h('legend', {}, 'Icône (facultatif) : PNG, JPG, WebP ou SVG, 1 Mo maximum'), lbox, lerr), h('h3', {}, 'Surveillance'), field('Vérifier toutes les (secondes)', every), h('fieldset', {}, h('legend', {}, 'Affichage par défaut'), h('div', { class: 'choix' }, modes)), h('h3', {}, 'Thème sombre'), swatches('dark'), h('h3', {}, 'Thème clair'), swatches('light'),
    h('h3', {}, 'Statistiques Umami (facultatif)'), h('p', { class: 'gris' }, 'Remplis les deux champs pour ajouter le script de suivi à la page publique. Laisse-les vides pour ne rien charger.'), field('Adresse du script', uScript), field('Identifiant du site (data-website-id)', uId), h('button', { class: 'fort' }, 'Enregistrer')),
    h('div', { class: 'pile' }, box, form('carte', async () => { await api('POST', 'password', { current: c.value, password: n.value }); c.value = n.value = ''; toast('Mot de passe changé'); }, h('h3', {}, 'Changer le mot de passe'), field('Mot de passe actuel', c), field('Nouveau mot de passe (10 caractères minimum)', n), h('button', {}, 'Changer')),
      h('button', { type: 'button', onclick: act(async () => { await api('POST', 'logout'); S = null; start(); }) }, 'Se déconnecter')));
}

/* ---------- Écrans ---------- */
const TABS = { maintenances: ['Maintenances', maintTab], services: ['Services', serviceTab], reglages: ['Réglages', settingsTab] };
function draw() {
  if (!TABS[tab]) tab = 'maintenances';
  document.documentElement.dataset.mode = S.settings.mode;
  app.className = '';
  const todo = S.services.every(s => !s.url) && tab !== 'services';
  app.replaceChildren(h('header', {}, h('h1', {}, 'Administration'), h('a', { class: 'btn', href: '/', target: '_blank', rel: 'noopener' }, 'Voir la page'), h('button', { type: 'button', class: 'danger', onclick: () => incForm() }, 'Signaler une panne')),
    h('nav', { class: 'onglets', 'aria-label': 'Sections' }, Object.entries(TABS).map(([k, [t]]) => h('button', { type: 'button', 'aria-current': k === tab ? 'page' : null, onclick: () => { tab = k; history.replaceState(null, '', '#' + k); draw(); } }, t))),
    ...[incidents(), todo && h('p', {}, 'Pour commencer, renseigne l’adresse de tes services dans l’onglet Services.')].filter(Boolean), TABS[tab][1]());
}
async function start() {
  app.className = 'porte';
  let s; try { s = await api('GET', 'session'); } catch (e) { return app.replaceChildren(h('p', { class: 'erreur' }, e.message)); }
  if (s.admin) { S = await api('GET', 'state'); return draw(); }
  const pw = input('', { type: 'password', required: true, autocomplete: s.configured ? 'current-password' : 'new-password', minlength: s.configured ? null : 10 }), code = input('', { required: true, autocomplete: 'off', maxlength: 8 });
  app.replaceChildren(h('h1', {}, 'Statut'), form('carte', async () => { await api('POST', s.configured ? 'login' : 'setup', { password: pw.value, code: code.value }); S = await api('GET', 'state'); draw(); },
    !s.configured && h('p', {}, 'Première installation. Le code se trouve dans les logs du container.'), !s.configured && field('Code d’installation', code), field(s.configured ? 'Mot de passe' : 'Mot de passe à créer (10 caractères minimum)', pw), h('button', { class: 'fort' }, s.configured ? 'Se connecter' : 'Créer l’accès')));
  (s.configured ? pw : code).focus();
}
start();
