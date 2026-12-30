/* Page Boutique : filtre les articles, tient le panier dans le navigateur du
   client et prépare un message WhatsApp. Rien n'est envoyé au site.
   Articles et prix : /assets/boutique-produits.json */
(async function () {
  'use strict';
  var NUMERO = '41791238939';
  var CLE = 'caniplus-panier';
  // Commande groupée au fournisseur : 0 = dimanche, 3 = mercredi. Une commande
  // passée ce jour-là avant HEURE_LIMITE en fait encore partie. Retrait possible le lendemain.
  var JOUR_GROUPE = 3;
  var HEURE_LIMITE = 12;
  // Fermetures du fournisseur, premier et dernier jour compris.
  var FERMETURES = [['2026-12-24', '2027-01-04']];
  var base = document.documentElement.dataset.base || '/';
  var $ = function (id) { return document.getElementById(id); };
  var grille = $('b-grille'), panier = $('b-panier'), barre = $('b-barre'), envoi = $('b-envoi');
  var produits;
  try {
    var rep = await fetch(base + 'assets/boutique-produits.json');
    if (!rep.ok) throw new Error(rep.status);
    produits = await rep.json();
  } catch (e) {
    grille.innerHTML = '<li class="b-vide">Les articles ne se chargent pas. Recharge la page, ou écris-moi sur WhatsApp au 079 123 89 39.</li>';
    return;
  }

  var variantes = {};
  produits.forEach(function (p) { p.v.forEach(function (v) { variantes[v[0]] = { p: p, taille: v[1], prix: v[2] }; }); });

  var qte = {}, choix = {}, cat = 'tout';
  try {
    var garde = JSON.parse(localStorage.getItem(CLE) || '{}');
    Object.keys(garde).forEach(function (id) {
      var n = parseInt(garde[id], 10);
      if (variantes[id] && n > 0) qte[id] = Math.min(n, 99);
    });
  } catch (e) { /* navigation privée : le panier vit le temps de la page */ }

  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var chf = function (n) { return 'CHF ' + n.toFixed(2); };
  var sans = function (s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe'); };
  var nomComplet = function (id) { var x = variantes[id]; return x.p.nom + (x.p.v.length > 1 || x.p.cat === 'croquettes' ? ', ' + x.taille : ''); };
  var total = function () { return Object.keys(qte).reduce(function (s, id) { return s + qte[id] * variantes[id].prix; }, 0); };
  var nombre = function () { return Object.keys(qte).reduce(function (s, id) { return s + qte[id]; }, 0); };
  produits.forEach(function (p) { p.cherche = sans(p.nom + ' ' + p.texte + ' ' + p.cat); });

  function boutonQte(id) {
    var n = esc(nomComplet(id));
    return '<div class="b-qte"><button type="button" data-moins="' + esc(id) + '" aria-label="Enlever : ' + n + '">−</button><span>' + qte[id] +
      '</span><button type="button" data-plus="' + esc(id) + '" aria-label="Ajouter : ' + n + '">+</button></div>';
  }
  function action(p) {
    var id = choix[p.id];
    return qte[id] ? boutonQte(id) : '<button type="button" class="b-ajout" data-plus="' + esc(id) + '" aria-label="Ajouter à ma commande : ' + esc(nomComplet(id)) + '">Ajouter</button>';
  }
  function carte(p) {
    if (!choix[p.id]) choix[p.id] = p.v[0][0];
    var plusieurs = p.v.length > 1;
    return '<li class="b-carte" data-p="' + esc(p.id) + '">' +
      '<img src="' + base + 'images/boutique/' + esc(p.img) + '" alt="" width="520" height="520" loading="lazy" decoding="async">' +
      '<h2>' + esc(p.nom) + '</h2>' +
      '<details><summary>Composition</summary><p>' + esc(p.texte) + '</p>' +
      p.infos.map(function (i) { return '<p>' + (i[0] ? '<strong>' + esc(i[0]) + '</strong>\n' : '') + esc(i[1]) + '</p>'; }).join('') + '</details>' +
      '<div class="b-bas">' +
      (plusieurs ? '<select data-choix="' + esc(p.id) + '" aria-label="Format : ' + esc(p.nom) + '">' + p.v.map(function (v) {
        return '<option value="' + esc(v[0]) + '"' + (v[0] === choix[p.id] ? ' selected' : '') + '>' + esc(v[1]) + '</option>'; }).join('') + '</select>'
        : (p.cat === 'croquettes' ? '<span>' + esc(p.v[0][1]) + '</span>' : '')) +
      '<span class="b-prix">' + chf(variantes[choix[p.id]].prix) + '</span><div class="b-action">' + action(p) + '</div></div></li>';
  }

  function liste() {
    var mots = sans($('b-cherche').value).split(/\s+/).filter(Boolean);
    var avecCereales = cat === 'croquettes' || cat === 'friandises';
    $('b-sc-bloc').hidden = !avecCereales;
    $('b-age').hidden = cat !== 'croquettes';
    var l = produits.filter(function (p) {
      return (cat === 'tout' || p.cat === cat) &&
        (!avecCereales || !$('b-sc').checked || p.sc) &&
        (cat !== 'croquettes' || !$('b-age').value || p.age === $('b-age').value) &&
        mots.every(function (m) { return p.cherche.indexOf(m) > -1; });
    });
    grille.innerHTML = l.length ? l.map(carte).join('') : '<li class="b-vide">Aucun article ne correspond. Essaie un autre mot, ou enlève un filtre.</li>';
    $('b-compte').textContent = l.length + (l.length > 1 ? ' articles' : ' article');
  }

  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function retraitDes(maintenant) {
    var d = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + (maintenant.getHours() < HEURE_LIMITE ? 0 : 1));
    while (d.getDay() !== JOUR_GROUPE || FERMETURES.some(function (f) { return iso(d) >= f[0] && iso(d) <= f[1]; })) d.setDate(d.getDate() + 1);
    d.setDate(d.getDate() + 1);
    return d.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '');
  }
  function delais() {
    var ids = Object.keys(qte), masti = ids.some(function (id) { return variantes[id].p.cat === 'mastication'; });
    return { date: ids.some(function (id) { return variantes[id].p.cat !== 'mastication'; }) ? retraitDes(new Date()) : '', masti: masti };
  }
  // Sans indicatif, on n'accepte que les mobiles suisses (07x).
  function numero(t) {
    var n = t.replace(/\(0\)/g, '').replace(/[^\d+]/g, '').replace(/^00/, '+');
    if (/^07\d{8}$/.test(n)) n = '+41' + n.slice(1);
    return /^\+[1-9]\d{8,14}$/.test(n) ? n : '';
  }

  function message() {
    var retrait = document.querySelector('input[name="b-retrait"]:checked').value;
    var l = ['Bonjour Tiffany, voici ma commande :', ''];
    Object.keys(qte).forEach(function (id) { l.push(qte[id] + ' x ' + nomComplet(id) + ' : ' + chf(qte[id] * variantes[id].prix)); });
    l.push('', 'Total : ' + chf(total()), 'Nom : ' + $('b-nom').value.trim(), 'WhatsApp : ' + numero($('b-tel').value), 'Retrait : ' + retrait);
    var d = delais();
    if (d.date) l.push('Disponible dès : ' + d.date);
    if (d.masti) l.push('Mastication : date à confirmer');
    if ($('b-remarque').value.trim()) l.push('Remarque : ' + $('b-remarque').value.trim());
    return l.join('\n');
  }
  function lien() { envoi.href = 'https://wa.me/' + NUMERO + '?text=' + encodeURIComponent(message()); }

  function majPanier() {
    var ids = Object.keys(qte), n = nombre();
    $('b-plein').hidden = !ids.length;
    $('b-rien').hidden = !!ids.length;
    $('b-lignes').innerHTML = ids.map(function (id) {
      return '<li><span class="b-nom">' + esc(nomComplet(id)) + '</span>' + boutonQte(id) + '<span class="b-somme">' + chf(qte[id] * variantes[id].prix) + '</span></li>';
    }).join('');
    $('b-total').textContent = chf(total());
    barre.classList.toggle('visible', n > 0);
    barre.innerHTML = '<span>Voir ma commande (' + n + ')</span><span>' + chf(total()) + '</span>';
    try { localStorage.setItem(CLE, JSON.stringify(qte)); } catch (e) { /* idem */ }
    var d = delais();
    $('b-delai').innerHTML = (d.date ? 'À retirer au plus tôt le <strong>' + esc(d.date) + '</strong>.' : '') + (d.masti ? (d.date ? ' ' : '') + 'Pour la mastication, je te donne la date par WhatsApp.' : '');
    lien();
  }

  function change(id, d, source) {
    var dansPanier = panier.contains(source);
    qte[id] = Math.min((qte[id] || 0) + d, 99);
    if (qte[id] <= 0) delete qte[id];
    majPanier();
    var p = variantes[id].p, c = grille.querySelector('[data-p="' + p.id + '"] .b-action');
    if (c) c.innerHTML = action(p);
    $('b-annonce').textContent = nomComplet(id) + ' : ' + (qte[id] || 0) + ' dans ta commande.';
    // Le bouton cliqué vient d'être redessiné : on lui rend le focus.
    var zone = dansPanier ? panier : c;
    var b = zone && (zone.querySelector('[data-' + (d > 0 ? 'plus' : 'moins') + '="' + id + '"]') || zone.querySelector('button'));
    if (b) b.focus({ preventScroll: true });
  }

  function ouvre(oui) {
    panier.classList.toggle('ouvert', oui);
    document.body.style.overflow = oui ? 'hidden' : '';
    if (oui) { panier.scrollTop = 0; $('b-fermer').focus(); } else if (barre.classList.contains('visible')) barre.focus();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.plus) change(b.dataset.plus, 1, b);
    else if (b.dataset.moins) change(b.dataset.moins, -1, b);
    else if (b.dataset.cat) {
      cat = b.dataset.cat;
      document.querySelectorAll('[data-cat]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      liste();
    }
  });
  grille.addEventListener('change', function (e) {
    var id = e.target.dataset.choix;
    if (!id) return;
    choix[id] = e.target.value;
    var c = e.target.closest('.b-carte'), p = variantes[e.target.value].p;
    c.querySelector('.b-prix').textContent = chf(variantes[e.target.value].prix);
    c.querySelector('.b-action').innerHTML = action(p);
  });
  ['b-cherche', 'b-sc', 'b-age'].forEach(function (i) { $(i).addEventListener('input', liste); });
  panier.addEventListener('input', function () { $('b-erreur').textContent = ''; $('b-nom').removeAttribute('aria-invalid'); $('b-tel').removeAttribute('aria-invalid'); lien(); });

  function manque() {
    var f = !$('b-nom').value.trim() ? ['b-nom', 'Écris ton nom pour que je sache à qui est la commande.']
      : !numero($('b-tel').value) ? ['b-tel', 'Vérifie ton numéro WhatsApp, par exemple 079 123 45 67. Hors de Suisse, commence par + et l’indicatif du pays.'] : null;
    if (!f) return false;
    $('b-erreur').textContent = f[1];
    $(f[0]).setAttribute('aria-invalid', 'true');
    $(f[0]).focus();
    return true;
  }
  envoi.addEventListener('click', function (e) { if (manque()) { e.preventDefault(); return; } lien(); });
  $('b-copier').addEventListener('click', async function () {
    if (manque()) return;
    try { await navigator.clipboard.writeText(message()); $('b-copier').textContent = 'Copié'; }
    catch (e) { $('b-copier').textContent = 'Copie impossible ici'; }
    setTimeout(function () { $('b-copier').textContent = 'Copier la commande'; }, 2500);
  });
  $('b-effacer').addEventListener('click', function () { qte = {}; majPanier(); liste(); ouvre(false); });
  barre.addEventListener('click', function () { ouvre(true); });
  $('b-fermer').addEventListener('click', function () { ouvre(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panier.classList.contains('ouvert')) ouvre(false); });

  liste();
  majPanier();
})();
