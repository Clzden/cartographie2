/* Widget Grist : professionnalisation sportive en Hauts-de-France (accès « full ») */
'use strict';

/** Configuration centralisée. Les colonnes sont reconnues par le début de leur nom. */
const CONFIG = {
  /** Catégories d'acteurs : une table Grist par catégorie. */
  TYPES: [
    { table: 'Structures', label: 'Structures' },
    { table: 'Liste_Clubs_Sportif', label: 'Clubs sportifs' },
    { table: 'Liste_Federations_Sportives', label: 'Fédérations sportives' },
    { table: 'Bases_nautiques', label: 'Bases nautiques' },
    { table: 'Listes_EPLE', label: 'EPLE', resume: true },
    { table: 'Liste_Autres_Acteurs', label: 'Autres acteurs' },
  ],
  FILTERS: [
    ['dep', 'Département'], ['sport', 'Sport pratiqué'], ['type', 'Type de structure'],
    ['public', 'Public cible'], ['saison', 'Saisonnalité'],
  ],
  DEPTS: ['Aisne', 'Nord', 'Oise', 'Pas-de-Calais', 'Somme'],
  COLORS: ['#734495', '#2a9d8f', '#e76f51', '#3b82c4', '#c2410c', '#4d7c0f'],
  TABS: [['accueil', 'Accueil'], ['parcours', 'Le Parcours'], ['annuaire', 'Annuaire'], ['carte', 'Carte'], ['formulaire', 'Formulaire']],
  GEO_URL: 'https://data.geopf.fr/geocodage/search/',
  CENTER: [50.0, 2.9], ZOOM: 8,
  /** Ajouter une démarche = ajouter une entrée ici. Champ : [colonne, libellé, type, obligatoire]. */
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
  data: { etapes: [], structures: [], dispositifs: [] }, map: null };
CONFIG.FILTERS.forEach(([k]) => { S.f[k] = new Set(); });

/** @param {string} id @returns {HTMLElement} */
const $ = (id) => document.getElementById(id);
/** Échappe le HTML. @param {*} s @returns {string} */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Normalise un texte (accents, casse, ponctuation). @param {*} s @returns {string} */
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Convertit une valeur Grist (liste, référence, texte) en tableau. @param {*} v @returns {Array} */
const list = (v) => (Array.isArray(v) ? (v[0] === 'L' ? v.slice(1) : v) : typeof v === 'string' ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : v ? [v] : []);
/** Lit la première colonne dont le nom commence par un mot-clé. @param {Object} r @param {...string} keys @returns {*} */
const col = (r, ...keys) => {
  for (const key of keys) {
    const k = Object.keys(r).find((n) => norm(n).startsWith(norm(key)));
    if (k) return r[k] ?? '';
  }
  return '';
};

/** Lit une table Grist en lignes ; une table absente donne une liste vide. @param {string} name @returns {Promise<Object[]>} */
async function rows(name) {
  try {
    const t = await grist.docApi.fetchTable(name);
    return t.id.map((_, i) => Object.fromEntries(Object.keys(t).map((k) => [k, t[k][i]])));
  } catch (e) { console.warn('Table non lue', name, e); return []; }
}

/** Charge et relie toutes les données, puis affiche (sans effacer un formulaire en cours). */
async function load() {
  const [et, di, co, ro, ...cats] = await Promise.all(
    ['Etapes', 'Dispositifs', 'Contacts', 'Roles', ...CONFIG.TYPES.map((t) => t.table)].map(rows));
  const etapes = et.sort((a, b) => a.Ordre - b.Ordre).map((e, i) => ({ id: e.id, nom: e.Nom, desc: e.Description, color: CONFIG.COLORS[i % 6] }));
  const steps = (r) => list(col(r, 'etapes')).map((v) => etapes.find((e) => e.id === v || norm(e.nom) === norm(v))?.id).filter(Boolean);
  const structures = cats.flatMap((lines, i) => lines.filter((r) => col(r, 'nom') && col(r, 'proposition') !== true).map((r) => {
    const cat = CONFIG.TYPES[i];
    return { uid: `${cat.table}:${r.id}`, id: r.id, cat, raw: r, nom: col(r, 'nom'), etapes: steps(r),
      ville: col(r, 'commune', 'ville'), site: col(r, 'siteweb', 'site'), lat: parseFloat(col(r, 'latitude')), lng: parseFloat(col(r, 'longitude')),
      dep: list(col(r, 'departement')), sport: list(col(r, 'sport', 'typedesport')), public: list(col(r, 'public')),
      saison: list(col(r, 'saison')), type: list(col(r, 'type') || cat.label), links: [], contacts: [] };
  }));
  /* Contacts et Rôles référencent la table Structures ; les autres listes sont rapprochées par le nom. */
  const main = new Map(structures.filter((s) => s.cat.table === 'Structures').map((s) => [s.id, norm(s.nom)]));
  const named = (id) => structures.filter((s) => main.has(id) && norm(s.nom) === main.get(id));
  co.forEach((c) => named(c.Structure).forEach((s) => s.contacts.push(c)));
  const dispositifs = di.filter((r) => r.Nom).map((r) => ({ uid: `D:${r.id}`, id: r.id, raw: r, nom: r.Nom, etapes: steps(r),
    site: r.Lien, public: list(r.Public), links: [], dispositif: true }));
  ro.forEach((r) => {
    const d = dispositifs.find((x) => x.id === r.Dispositif);
    if (d) list(r.Structure).flatMap(named).forEach((s) => {
      const role = list(r.Role).join(', ');
      d.links.push({ item: s, role }); s.links.push({ item: d, role });
    });
  });
  dispositifs.forEach((d) => ['dep', 'sport', 'type', 'saison'].forEach((k) => { d[k] = [...new Set(d.links.flatMap((l) => l.item[k]))]; }));
  S.data = { etapes, structures, dispositifs };
  if (S.tab !== 'formulaire' || !$('view').innerHTML) render();
}

/** Applique filtres (OU dans un filtre, ET entre filtres), recherche et étapes. @param {Object[]} items @returns {Object[]} */
const filtered = (items) => items.filter((x) =>
  CONFIG.FILTERS.every(([k]) => !S.f[k].size || x[k].some((v) => S.f[k].has(v)))
  && (S.tab !== 'annuaire' || norm(x.nom + (x.ville || '')).includes(norm(S.q)))
  && (S.tab !== 'parcours' || [...S.etapes].every((e) => x.etapes.includes(e))));

/** Composant unique : sélecteur et filtres multiples. @param {boolean} kinds affiche Structures/Dispositifs @param {Function} update */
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

/** @param {string} titre @param {string} texte @returns {string} bandeau */
const hero = (titre, texte) => `<div class="hero"><span class="pill">Hauts-de-France</span><h1>${titre}</h1><p>${texte}</p></div>`;
/** @param {number[]} ids @returns {string} pastilles d'étapes */
const chips = (ids) => S.data.etapes.filter((e) => ids.includes(e.id)).map((e) => `<span class="chip" style="--c:${e.color}">${esc(e.nom)}</span>`).join('');
/** Lien sûr (http/https uniquement). @param {string} url @returns {string} */
const link = (url) => {
  if (!url) return '';
  const u = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return `<a href="${esc(u)}" target="_blank" rel="noopener">Visiter le site web</a>`;
};
/** Carte d'un élément ; les EPLE montrent une sélection d'informations. @param {Object} x @returns {string} */
function card(x) {
  const info = x.dispositif ? esc(x.raw.Description) : esc([x.ville, ...x.dep].filter(Boolean).join(', '));
  const eple = x.cat?.resume ? `<p>${esc(col(x.raw, 'nomducontact', 'contact', 'email', 'telephone'))}</p>` : chips(x.etapes);
  return `<article class="card"><h3>${esc(x.nom)}</h3><p>${info}</p>${eple}<p>${link(x.site)}</p><button class="btn" data-uid="${esc(x.uid)}">Voir la fiche</button></article>`;
}
/** @param {Object[]} items @returns {string} grille ou message vide */
const grid = (items) => (items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<p>Aucun résultat. Retirez un filtre ou une étape.</p>');

/** Ouvre la fiche complète d'un acteur ou d'un dispositif. @param {string} uid */
function openFiche(uid) {
  const x = [...S.data.structures, ...S.data.dispositifs].find((i) => i.uid === uid);
  if (!x) return;
  const fields = Object.entries(x.raw).filter(([k, v]) => !/^(id$|manualSort|gristHelper|etapes)/i.test(k) && v !== '' && v != null && !(Array.isArray(v) && v.length < 2));
  $('fbody').innerHTML = `<h2 id="fiche-titre">${esc(x.nom)}</h2>${chips(x.etapes)}<p>${link(x.site)}</p>
    <dl>${fields.map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(list(v).length > 1 && Array.isArray(v) ? list(v).join(', ') : v)}</dd>`).join('')}</dl>
    ${x.contacts?.length ? `<h3>Contacts</h3>${x.contacts.map((c) => `<p>${esc([c.Prenom, c.Nom].join(' '))}, ${esc([c.Fonction, c.Email, c.Telephone].filter(Boolean).join(', '))}</p>`).join('')}` : ''}
    ${x.links.length ? `<h3>${x.dispositif ? 'Structures liées' : 'Dispositifs liés'}</h3>${x.links.map((l) => `<p>${esc(l.role)} : <button class="step" style="--c:var(--main)" data-uid="${esc(l.item.uid)}">${esc(l.item.nom)}</button></p>`).join('')}` : ''}`;
  if (!$('fiche').open) $('fiche').showModal();
}

/** Vues : chacune remplit la zone principale. */
const VIEWS = {
  /** Accueil. @param {HTMLElement} v */
  accueil(v) {
    const { etapes, structures, dispositifs } = S.data;
    const n = (l, id) => l.filter((x) => x.etapes.includes(id)).length;
    v.innerHTML = hero('Cartographie des acteurs et des dispositifs', `${structures.length} structures et ${dispositifs.length} dispositifs, classés selon le parcours : découvrir, pratiquer, s'orienter, se former, s'insérer, développer les territoires.`)
      + `<h2>Explorez le parcours, étape par étape</h2><div class="grid">${etapes.map((e, i) => `<button class="card" data-go="${e.id}"><span class="num" style="background:${e.color}">${i + 1}</span><h3>${esc(e.nom)}</h3><p>${esc(e.desc)}</p><p>${n(structures, e.id)} structure(s), ${n(dispositifs, e.id)} dispositif(s)</p></button>`).join('')}</div>`;
  },
  /** Le Parcours. @param {HTMLElement} v */
  parcours(v) {
    v.innerHTML = hero('Le parcours', 'Sélectionnez une ou plusieurs étapes : seuls les éléments présents sur toutes ces étapes s’affichent.')
      + `<div id="filters"></div><div class="bar">${S.data.etapes.map((e, i) => `<button class="step" style="--c:${e.color}" data-step="${e.id}" aria-pressed="${S.etapes.has(e.id)}">${i + 1}. ${esc(e.nom)}</button>`).join('')}</div><div id="res" aria-live="polite"></div>`;
    const update = () => { const l = filtered(S.data[S.kind]); $('res').innerHTML = `<h2>${l.length} résultat(s)</h2>${grid(l)}`; };
    filterBar(true, update); update();
  },
  /** Annuaire, groupé par catégorie d'acteur. @param {HTMLElement} v */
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
  /** Carte des structures. @param {HTMLElement} v */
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
  /** Formulaires publics générés depuis CONFIG.FORMS. @param {HTMLElement} v */
  formulaire(v) {
    const form = CONFIG.FORMS[S.form];
    const input = ([k, label, type = 'text', req]) => {
      const a = `name="${k}" ${req ? 'required' : ''}`;
      const el = type === 'textarea' ? `<textarea ${a} rows="4"></textarea>`
        : type === 'dept' ? `<select ${a}><option value="">Choisir</option>${CONFIG.DEPTS.map((d) => `<option>${d}</option>`).join('')}</select>`
          : `<input ${a} type="${type}">`;
      return `<label>${label}${req ? ' (obligatoire)' : ''}${el}</label>`;
    };
    v.innerHTML = hero('Proposer une information', 'Votre proposition sera vérifiée avant publication.')
      + `<div class="bar seg">${CONFIG.FORMS.map((f, i) => `<button data-form="${i}" aria-pressed="${i === S.form}">${f.label}</button>`).join('')}</div><form class="fields card">${form.fields.map(input).join('')}<button class="btn">Envoyer ma proposition</button><p role="status"></p></form>`;
    v.querySelector('form').onsubmit = (e) => { e.preventDefault(); submit(e.target, form); };
  },
};

/** Géocode une adresse. @param {Object} v valeurs saisies @returns {Promise<Object>} coordonnées, ou objet vide */
async function geocode(v) {
  try {
    const q = encodeURIComponent([v.Adresse, v.Code_postal, v.Commune].filter(Boolean).join(' '));
    const res = await fetch(`${CONFIG.GEO_URL}?q=${q}&limit=1`);
    const c = (await res.json()).features?.[0]?.geometry.coordinates;
    return c ? { Longitude: c[0], Latitude: c[1] } : {};
  } catch { return {}; }
}

/** Crée une ligne « Proposition » dans la table du formulaire. @param {HTMLFormElement} el @param {Object} form */
async function submit(el, form) {
  const msg = el.querySelector('[role=status]');
  const button = el.querySelector('.btn');
  button.disabled = true;
  msg.textContent = 'Envoi en cours…';
  const vals = Object.fromEntries(new FormData(el));
  if (form.geo) Object.assign(vals, await geocode(vals));
  try {
    await grist.docApi.applyUserActions([['AddRecord', form.table, null, { ...vals, Proposition: true }]]);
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

/** Gère les clics délégués (navigation, étapes, fiches). @param {MouseEvent} e */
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