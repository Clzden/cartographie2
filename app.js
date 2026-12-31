/* Widget Grist : professionnalisation sportive en Hauts-de-France (accès « full ») */
'use strict';

/** Configuration centralisée. Les colonnes sont reconnues par leur nom. */
const CONFIG = {
  /** Catégories d'acteurs : une table Grist par catégorie. */
  TYPES: [
    { table: 'Liste_Bases_de_Loisirs', label: 'Bases de loisirs' },
    { table: 'Liste_Clubs_Sportif', label: 'Clubs sportifs' },
    { table: 'Liste_Federations_Sportives', label: 'Fédérations sportives' },
  ],
  FILTERS: [
    ['dep', 'Département'], ['sport', 'Sport pratiqué'], ['type', 'Type de structure'],
    ['public', 'Public cible'], ['saison', 'Saisonnalité'],
  ],
  /** Colonne (normalisée) qui référence la table References → colonne du libellé. */
  REFS: { departement: 'Departement', sportpratique: 'Sport_Pratique', publiccible: 'Public_Cible',
    saisonnalite: 'Saisonnalite', portagepresume: 'Portage_Presume', portagespresume: 'Portage_Presume' },
  DEPTS: ['Aisne', 'Nord', 'Oise', 'Pas-de-Calais', 'Somme'],
  COLORS: ['#734495', '#2a9d8f', '#e76f51', '#3b82c4', '#c2410c', '#4d7c0f'],
  TABS: [['accueil', 'Accueil'], ['parcours', 'Le Parcours'], ['annuaire', 'Annuaire'], ['carte', 'Carte'], ['formulaire', 'Formulaire']],
  GEO_URL: 'https://data.geopf.fr/geocodage/search/',
  CENTER: [50.0, 2.9], ZOOM: 8,
  /** Champ : [colonne, libellé, type, obligatoire]. Seules les colonnes existantes sont affichées.
      La première colonne est indispensable au formulaire. */
  FORMS: [
    { label: 'Acteur', table: 'Propositions', geo: true, fields: [
      ['Nom', 'Nom de la structure', 'text', true], ['Type', 'Type de structure', 'text', true],
      ['Sport', 'Sport pratiqué'], ['Public_cible', 'Public cible'], ['Saisonnalite', 'Saisonnalité'],
      ['Email', 'Email de contact', 'email', true], ['Telephone', 'Téléphone', 'tel'], ['Site_web', 'Site web', 'url'],
      ['Adresse', 'Adresse', 'text', true], ['Code_postal', 'Code postal', 'text', true],
      ['Commune', 'Commune', 'text', true], ['Departement', 'Département', 'dept', true]] },
    { label: 'Stages', table: 'Offre_de_Stage', geo: true, fields: [
      ['Structure', 'Structure d’accueil', 'text', true], ['Intitule', 'Intitulé du stage', 'text', true],
      ['Periode_de_stage', 'Période de stage', 'text', true], ['Description', 'Missions', 'textarea'],
      ['Email', 'Email de contact', 'email', true], ['Adresse', 'Adresse', 'text', true],
      ['Code_postal', 'Code postal', 'text', true], ['Commune', 'Commune', 'text', true]] },
  ],
};

/** État de l'application. */
const S = { tab: 'accueil', kind: 'structures', form: 0, etapes: new Set(), f: {}, q: '',
  data: { etapes: [], structures: [], dispositifs: [] }, cols: {}, map: null };
CONFIG.FILTERS.forEach(([k]) => { S.f[k] = new Set(); });

const $ = (id) => document.getElementById(id);
/** Échappe le HTML. */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Normalise un texte (accents, casse, ponctuation). */
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Convertit une valeur Grist (liste, référence, texte) en tableau. */
const list = (v) => (Array.isArray(v) ? (v[0] === 'L' ? v.slice(1) : v) : typeof v === 'string' ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : v ? [v] : []);
/** Lit une colonne : nom exact d'abord, puis début du nom. */
const col = (r, ...keys) => {
  for (const key of keys) {
    const names = Object.keys(r);
    const k = names.find((n) => norm(n) === norm(key)) || names.find((n) => norm(n).startsWith(norm(key)));
    if (k) return r[k] ?? '';
  }
  return '';
};

/** Lit une table Grist en lignes et mémorise ses colonnes ; table absente = liste vide. */
async function rows(name) {
  try {
    const t = await grist.docApi.fetchTable(name);
    S.cols[name] = Object.keys(t);
    return t.id.map((_, i) => Object.fromEntries(Object.keys(t).map((k) => [k, t[k][i]])));
  } catch (e) { console.warn('Table non lue', name, e); return []; }
}

/** Charge et relie toutes les données, puis affiche (sans effacer un formulaire en cours). */
async function load() {
  const [et, di, po, refs, ...cats] = await Promise.all(
    ['Etapes', 'Liste_Dispositifs', 'Porteurs_Dispositifs', 'References', ...CONFIG.TYPES.map((t) => t.table)].map(rows));
  await Promise.all(CONFIG.FORMS.map((f) => rows(f.table)));
  const etapes = et.sort((a, b) => a.Ordre - b.Ordre).map((e, i) => ({ id: e.id, nom: e.Nom, desc: e.Description, color: CONFIG.COLORS[i % CONFIG.COLORS.length] }));
  const steps = (r) => list(col(r, 'etapes')).map((v) => etapes.find((e) => e.id === v || norm(e.nom) === norm(v))?.id).filter(Boolean);
  /* Remplace les identifiants de la table References par leurs libellés. */
  const byId = new Map(refs.map((r) => [r.id, r]));
  const resolve = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => {
    const c = CONFIG.REFS[norm(k)];
    return [k, c ? list(v).map((id) => byId.get(id)?.[c]).filter(Boolean) : v];
  }));
  const structures = cats.flatMap((lines, i) => lines.map(resolve).filter((r) => col(r, 'nom')).map((r) => {
    const cat = CONFIG.TYPES[i];
    return { uid: `${cat.table}:${r.id}`, id: r.id, cat, raw: r, nom: col(r, 'nom'), etapes: steps(r),
      ville: col(r, 'commune'), site: col(r, 'siteweb'), lat: parseFloat(col(r, 'latitude')), lng: parseFloat(col(r, 'longitude')),
      dep: list(col(r, 'departement')), sport: list(col(r, 'sport')), public: list(col(r, 'public')),
      saison: list(col(r, 'saison')), type: list(col(r, 'type') || cat.label), links: [] };
  }));
  const dispositifs = di.filter((r) => r.Nom).map((r) => ({ uid: `D:${r.id}`, id: r.id, raw: r, nom: r.Nom, etapes: steps(r),
    site: r.Lien, public: list(r.Public), links: [], dispositif: true }));
  /* Porteurs_Dispositifs référence uniquement les bases de loisirs. */
  po.forEach((p) => {
    const d = dispositifs.find((x) => x.id === p.Dispositif);
    if (!d) return;
    const role = list(p.Role).join(', ');
    list(p.Structure).forEach((id) => {
      const s = structures.find((x) => x.uid === `Liste_Bases_de_Loisirs:${id}`);
      if (s) { d.links.push({ item: s, role }); s.links.push({ item: d, role }); }
    });
  });
  dispositifs.forEach((d) => ['dep', 'sport', 'type', 'saison'].forEach((k) => { d[k] = [...new Set(d.links.flatMap((l) => l.item[k]))]; }));
  S.data = { etapes, structures, dispositifs };
  if (S.tab !== 'formulaire' || !$('view').querySelector('form')?.elements.length) render();
}

/** Filtres (OU dans un filtre, ET entre filtres), recherche et étapes. */
const filtered = (items) => items.filter((x) =>
  CONFIG.FILTERS.every(([k]) => !S.f[k].size || x[k].some((v) => S.f[k].has(v)))
  && (S.tab !== 'annuaire' || norm(x.nom + (x.ville || '')).includes(norm(S.q)))
  && (S.tab !== 'parcours' || [...S.etapes].every((e) => x.etapes.includes(e))));

/** Sélecteur Structures/Dispositifs et filtres multiples. */
function filterBar(kinds, update) {
  const host = $('filters');
  const all = [...S.data.structures, ...S.data.dispositifs];
  host.innerHTML = (kinds ? `<div class="bar seg">${['structures', 'dispositifs'].map((k) => `<button data-kind="${k}" aria-pressed="${S.kind === k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>` : '')
    + `<div class="bar">${CONFIG.FILTERS.map(([k, label]) => {
      const values = [...new Set([...(k === 'dep' ? CONFIG.DEPTS : []), ...all.flatMap((x) => x[k])])].sort();
      return `<details class="multi"><summary>${label} (<span>${S.f[k].size}</span>)</summary><div>${values.map((v) => `<label><input type="checkbox" data-f="${k}" value="${esc(v)}" ${S.f[k].has(v) ? 'checked' : ''}> ${esc(v)}</label>`).join('') || 'Aucune valeur'}</div></details>`;
    }).join('')}<button class="step" style="--c:var(--main)" data-reset>Effacer les filtres</button></div>`;
  host.onchange = (e) => {
    const { f } = e.target.dataset;
    if (!f) return;
    S.f[f][e.target.checked ? 'add' : 'delete'](e.target.value);
    e.target.closest('details').querySelector('span').textContent = S.f[f].size;
    update();
  };
  host.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.kind) S.kind = b.dataset.kind; else Object.values(S.f).forEach((s) => s.clear());
    render();
  };
}

const hero = (titre, texte) => `<div class="hero"><span class="pill">Hauts-de-France</span><h1>${titre}</h1><p>${texte}</p></div>`;
const chips = (ids) => S.data.etapes.filter((e) => ids.includes(e.id)).map((e) => `<span class="chip" style="--c:${e.color}">${esc(e.nom)}</span>`).join('');
/** Lien sûr (http/https uniquement). */
const link = (url) => {
  if (!url) return '';
  const u = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return `<a href="${esc(u)}" target="_blank" rel="noopener">Visiter le site web</a>`;
};
function card(x) {
  const info = x.dispositif ? esc(x.raw.Description) : esc([x.ville, ...x.dep].filter(Boolean).join(', '));
  return `<article class="card"><h3>${esc(x.nom)}</h3><p>${info}</p>${chips(x.etapes)}<p>${link(x.site)}</p><button class="btn" data-uid="${esc(x.uid)}">Voir la fiche</button></article>`;
}
const grid = (items) => (items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<p>Aucun résultat. Retirez un filtre ou une étape.</p>');

/** Ouvre la fiche complète d'un acteur ou d'un dispositif. */
function openFiche(uid) {
  const x = [...S.data.structures, ...S.data.dispositifs].find((i) => i.uid === uid);
  if (!x) return;
  const fields = Object.entries(x.raw)
    .map(([k, v]) => [k, Array.isArray(v) ? list(v).join(', ') : v])
    .filter(([k, v]) => !/^(id$|manualSort|gristHelper|etapes)/i.test(k) && v !== '' && v != null && v !== 0);
  $('fbody').innerHTML = `<h2 id="fiche-titre">${esc(x.nom)}</h2>${chips(x.etapes)}<p>${link(x.site)}</p>
    <dl>${fields.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${x.links.length ? `<h3>${x.dispositif ? 'Structures liées' : 'Dispositifs liés'}</h3>${x.links.map((l) => `<p>${esc(l.role)} : <button class="step" style="--c:var(--main)" data-uid="${esc(l.item.uid)}">${esc(l.item.nom)}</button></p>`).join('')}` : ''}`;
  if (!$('fiche').open) $('fiche').showModal();
}

/** Vues : chacune remplit la zone principale. */
const VIEWS = {
  accueil(v) {
    const { etapes, structures, dispositifs } = S.data;
    const n = (l, id) => l.filter((x) => x.etapes.includes(id)).length;
    v.innerHTML = hero('Cartographie des acteurs et des dispositifs', `${structures.length} structures et ${dispositifs.length} dispositifs, classés selon les étapes du parcours.`)
      + `<h2>Explorez le parcours, étape par étape</h2><div class="grid">${etapes.map((e, i) => `<button class="card" data-go="${e.id}"><span class="num" style="background:${e.color}">${i + 1}</span><h3>${esc(e.nom)}</h3><p>${esc(e.desc)}</p><p>${n(structures, e.id)} structure(s), ${n(dispositifs, e.id)} dispositif(s)</p></button>`).join('')}</div>`;
  },
  parcours(v) {
    v.innerHTML = hero('Le parcours', 'Sélectionnez une ou plusieurs étapes : seuls les éléments présents sur toutes ces étapes s’affichent.')
      + `<div id="filters"></div><div class="bar">${S.data.etapes.map((e, i) => `<button class="step" style="--c:${e.color}" data-step="${e.id}" aria-pressed="${S.etapes.has(e.id)}">${i + 1}. ${esc(e.nom)}</button>`).join('')}</div><div id="res" aria-live="polite"></div>`;
    const update = () => { const l = filtered(S.data[S.kind]); $('res').innerHTML = `<h2>${l.length} résultat(s)</h2>${grid(l)}`; };
    filterBar(true, update); update();
  },
  annuaire(v) {
    v.innerHTML = hero('Annuaire', 'Trouvez une structure ou un dispositif.') + `<div id="filters"></div><input type="search" id="q" aria-label="Rechercher par nom ou ville" placeholder="Rechercher un nom, une ville" value="${esc(S.q)}"><div id="res" aria-live="polite"></div>`;
    const update = () => {
      const l = filtered(S.data[S.kind]);
      $('res').innerHTML = S.kind === 'dispositifs' ? `<h2>Dispositifs (${l.length})</h2>${grid(l)}`
        : CONFIG.TYPES.map((t) => { const g = l.filter((x) => x.cat === t); return g.length ? `<h2>${t.label} (${g.length})</h2>${grid(g)}` : ''; }).join('') || grid([]);
    };
    $('q').oninput = (e) => { S.q = e.target.value; update(); };
    filterBar(true, update); update();
  },
  carte(v) {
    v.innerHTML = hero('Carte des acteurs', 'Cliquez sur un marqueur pour ouvrir la fiche.') + '<div id="filters"></div><p id="count" aria-live="polite"></p><div id="map"></div>';
    S.map = L.map('map').setView(CONFIG.CENTER, CONFIG.ZOOM);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(S.map);
    const layer = L.layerGroup().addTo(S.map);
    const update = () => {
      layer.clearLayers();
      const all = filtered(S.data.structures);
      const pts = all.filter((s) => s.lat && s.lng);
      pts.forEach((s) => L.marker([s.lat, s.lng], { title: s.nom, alt: s.nom }).on('click', () => openFiche(s.uid)).addTo(layer));
      if (pts.length) S.map.fitBounds(pts.map((s) => [s.lat, s.lng]), { maxZoom: 13, padding: [30, 30] });
      $('count').textContent = `${pts.length} structure(s) sur la carte, ${all.length - pts.length} sans position.`;
    };
    filterBar(false, update); update();
  },
  formulaire(v) {
    const form = CONFIG.FORMS[S.form];
    const cols = S.cols[form.table] || [];
    const input = ([k, label, type = 'text', req]) => {
      const a = `name="${k}" ${req ? 'required' : ''}`;
      const el = type === 'textarea' ? `<textarea ${a} rows="4"></textarea>`
        : type === 'dept' ? `<select ${a}><option value="">Choisir</option>${CONFIG.DEPTS.map((d) => `<option>${d}</option>`).join('')}</select>`
          : `<input ${a} type="${type}">`;
      return `<label>${label}${req ? ' (obligatoire)' : ''}${el}</label>`;
    };
    v.innerHTML = hero('Proposer une information', 'Votre proposition sera vérifiée avant publication.')
      + `<div class="bar seg">${CONFIG.FORMS.map((f, i) => `<button data-form="${i}" aria-pressed="${i === S.form}">${f.label}</button>`).join('')}</div><form class="fields card">${form.fields.filter(([k]) => cols.includes(k)).map(input).join('')}<button class="btn">Envoyer ma proposition</button><p role="status"></p></form>`;
    const el = v.querySelector('form');
    if (!cols.includes(form.fields[0][0])) el.innerHTML = '<p>Ce formulaire est momentanément indisponible.</p>';
    else el.onsubmit = (e) => { e.preventDefault(); submit(el, form); };
  },
};

/** Géocode une adresse ; objet vide en cas d'échec. */
async function geocode(v) {
  try {
    const q = encodeURIComponent([v.Adresse, v.Code_postal, v.Commune].filter(Boolean).join(' '));
    const res = await fetch(`${CONFIG.GEO_URL}?q=${q}&limit=1`);
    const c = (await res.json()).features?.[0]?.geometry.coordinates;
    return c ? { Longitude: c[0], Latitude: c[1] } : {};
  } catch { return {}; }
}

/** Crée une ligne dans la table du formulaire, avec les seules colonnes existantes. */
async function submit(el, form) {
  const msg = el.querySelector('[role=status]');
  const button = el.querySelector('.btn');
  button.disabled = true;
  msg.textContent = 'Envoi en cours…';
  const vals = Object.fromEntries(new FormData(el));
  if (form.geo) Object.assign(vals, await geocode(vals));
  const record = Object.fromEntries(Object.entries({ ...vals, Proposition: true }).filter(([k]) => S.cols[form.table].includes(k)));
  try {
    await grist.docApi.applyUserActions([['AddRecord', form.table, null, record]]);
    el.reset();
    msg.textContent = 'Proposition envoyée. Elle est en attente de validation.';
  } catch (e) {
    console.error(e);
    msg.textContent = 'La proposition n’a pas été enregistrée. Contactez l’administration du site.';
  }
  button.disabled = false;
}

/** Affiche la navigation et la vue courante. */
function render() {
  if (S.map) { S.map.remove(); S.map = null; }
  $('tabs').innerHTML = CONFIG.TABS.map(([k, l]) => `<button data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  VIEWS[S.tab]($('view'));
}

/** Gère les clics délégués (navigation, étapes, fiches). */
function onClick(e) {
  document.querySelectorAll('.multi[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  const b = e.target.closest('button');
  if (!b) return;
  const { tab, go, step, uid, form } = b.dataset;
  if (uid) { openFiche(uid); return; }
  if (tab) S.tab = tab;
  else if (go) { S.tab = 'parcours'; S.etapes = new Set([+go]); }
  else if (step) S.etapes[S.etapes.has(+step) ? 'delete' : 'add'](+step);
  else if (form) S.form = +form;
  else return;
  render();
  (step ? document.querySelector(`[data-step="${step}"]`) : $('view')).focus();
}

document.addEventListener('click', onClick);
if (window.parent === window) {
  $('status').textContent = 'Ouvrez cette page comme widget personnalisé dans Grist pour afficher les données.';
  render();
} else {
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(load);
  load();
}