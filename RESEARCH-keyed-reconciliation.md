# Réconciliation keyée / réordonnancement DOM

> Document de décision — beekube-dom
> Statut : ✅ **implémenté** — option (c) passe post-diff + LIS (`reconcileKeyedOrder` dans `DOMModule.render`), couvert par `tests/reconciliation.test.js`.
> Public : mainteneur
> Note : numéros de ligne indicatifs (instantané au moment de la recherche) ; le code fait foi.

---

## 1. Problème

Le moteur ne réordonne jamais le DOM lors d'un pur changement d'ordre d'une liste keyée. Ce n'est pas un bug isolé mais une conséquence directe de l'architecture du diff. La contrainte est **prouvée empiriquement** (exécution de test à l'appui), pas seulement lue.

**Chaîne de causalité (file:line vérifiés) :**

1. **Aplatissement en objet keyé** — `BaseApp/DOMModule.js:103-140` (`getAssignKeyTemplate`). Un tableau ordonné d'enfants `[{Component:{key:'ItemC'}}, {Component:{key:'ItemA'}}, …]` est transformé en **objet** `{ 'ItemC':{…}, 'ItemA':{…}, 'ItemB':{…} }`. La clé est `element.key` si présente, sinon le fallback `` `${elementType}-${dataKey}` `` (`DOMModule.js:114`, où `dataKey` est l'**index du tableau**). À noter : l'ordre voulu **n'est pas perdu ici** — il survit comme ordre d'insertion des clés de l'objet.

2. **Le diff est aveugle à l'ordre** — `BaseApp/Component.js:66` :
   ```js
   let templateCompare = compare(this.renderTemplate, thisRender); // js-struct-compare
   ```
   `js-struct-compare/src/Comparator.mjs` (`compare_objects`) itère les clés **par nom** (`for…in`), jamais par position. Pour un pur réordonnancement, l'ensemble des clés et leurs valeurs sont identiques → `templateCompare === []` (zéro `Difference`). **C'est ici, à `Component.js:66`, que l'ordre est perdu** — non détruit, simplement jamais comparé.

3. **Aucune passe d'ordonnancement dans le moteur** — `updateTemplate` (`DOMModule.js:392-406`) reçoit une liste vide → aucun `editTemplate` → `recursiveUpdateValuePath` / `updateValueInDOM` ne sont **jamais appelés**. `DOMModule.prototype.render` (`DOMModule.js:358-375`) applique seulement les `Difference` puis rafraîchit `context.elements` (`DOMModule.js:374`). Il ne contient **aucune** logique de réordonnancement.

**Brique déjà présente — la map DOM keyée vivante** (`context.DOMElement.DOM`) :
- Élément HTML : `map[key] = { <tag>: { DOM: <HTMLElement>, children?: <sous-map> } }` → nœud réel = `map[key][tag].DOM`.
- Composant : `map[key] = instanceof Component` → nœud réel = `map[key].DOMModule.elements[0]`.
- La résolution clé → nœud **existe déjà** : `getFirstLevelDOMElements` (`DOMModule.js:330-350`) distingue ces deux formes.
- La primitive de déplacement **existe déjà** : `parentElement.insertBefore(elem, parentElement.children[indexInsert])` (`DOM.js:143`).

**Validation empirique** — `tests/engine.scenarios.test.js:119-138` : après `list.reorder(['c','a','b'])`, l'input caché (état sérialisé) vaut `['c','a','b']` (ligne 133) **mais** `uids(parent)` reste `['a','b','c']` (ligne 137). Le DOM n'est pas réordonné. C'est pourquoi `example/Links.js` délègue le déplacement visuel à Sortable.

**Portée exacte du problème :** le réordonnancement n'est invisible au diff **que pour les listes explicitement keyées** (`element.key`). Les listes en fallback `` `${tag}-${index}` `` voient déjà leurs clés changer à chaque réordre → elles churnent via add/delete. La solution ne doit cibler que les listes à clé explicite.

beekube-dom est donc **à mi-chemin** d'un reconciler keyé : il a déjà (1) des clés stables, (2) la map clé → nœud vivante, (3) `insertBefore`. Le seul chaînon manquant est la **comparaison des deux ordres de clés**, que le diff jette.

---

## 2. État de l'art

Trois algorithmes de référence pour la réconciliation d'**une** liste d'enfants frères keyés. Tous opèrent par `insertBefore` sur des nœuds existants (jamais remove+create), ce qui préserve l'état natif : focus, valeur d'input, sélection, scroll, lecture vidéo.

### Tableau comparatif

| Algo | Minimisation des déplacements | Complexité | Portabilité vanilla | Pièges principaux |
|---|---|---|---|---|
| **Snabbdom — two-ended** (`src/init.ts`, `updateChildren`) | 4 pointeurs convergents : start/start et end/end ne bougent rien ; start/end et end/start émettent 1 `insertBefore` ; fallback table clé→index pour le milieu. **Heuristique, NON optimale** sur les permutations internes. | O(n) temps, O(n) espace (table construite paresseusement, fenêtre restante seulement). Déplacements ~ nb de nœuds réellement bougés. | Très bonne (~30 lignes). Verbe unique `insertBefore` déjà présent en beekube. | Garde tag/`sel` : même clé mais tag différent → recréer, pas déplacer. Trous (`oldCh[i]=undefined`) à sauter. Pas le minimum de moves. |
| **Vue 3 — LIS** (`runtime-core/src/renderer.ts`, `patchKeyedChildren` + `getSequence`) | Two-ended d'abord (préfixe/suffixe communs), puis **LIS** (`getSequence`) sur le milieu : la plus longue sous-suite croissante = nœuds qui **restent en place** ; on ne déplace que le complément. **Minimum de déplacements prouvé** (n − \|LIS\|). | O(n log n) temps (recherche dichotomique), O(n) espace. LIS calculée **seulement** si `moved===true`. | Bonne. `getSequence` ≈ 40 lignes inlinables, sans dépendance, pensé pour vnodes mais transposable. | Sentinel `0` = `oldIndex+1` absent ⇒ « à monter », **pas** index 0. LIS = nœuds à **ne pas** bouger (l'inverse est une erreur classique). Parcours **arrière** obligatoire (ancre = frère droit déjà placé). |
| **udomdiff** (@WebReflection, utilisé par lit-html/uhtml) | 4 chemins rapides two-ended (tête, queue, reverse-swap symétrique/asymétrique) + fallback Map avec décision d'effort gloutonne (préfixe une séquence consécutive plutôt que déplacer un à un). **Quasi-minimal, non prouvé optimal.** | O(n) sur chemins rapides ; O(n) espace/temps additionnels au fallback Map (une seule construction). Pas de O(n²). | **Maximale** : ~100 lignes, zéro dépendance, ISC, fonction pure `(parentNode, a, b, get, before)`. Le callback `get` déballe la map keyée vers le vrai `Element` — copiable telle quelle. | Suppose **1 nœud par clé** (casse sur Component multi-racines). `get()` doit gérer les deux formes (element + Component). Localiser le `parentNode` par groupe pour listes imbriquées. |

### React fiber — explicitement écarté comme modèle

Le reconciler à fibres de React **n'est PAS un bon modèle ici**, pour des raisons architecturales :

- Sa valeur vient de l'**ordonnancement interruptible** (time-slicing, lanes, priorités) et du **double-buffering** sur un arbre vDOM **persistant** que React gère lui-même.
- beekube-dom n'a **aucun arbre vDOM persistant** : il diffe du JSON via un comparateur externe (`js-struct-compare`), et sa map DOM est **déjà matérialisée** (`context.DOMElement.DOM`).
- Les mises à jour sont **synchrones** (`Component.set props`, `Component.js:62-80`) — aucun scheduler ni boucle commit/reconcile séparée.

Le sous-algorithme transférable est le `updateChildren` **plat, par parent** (Snabbdom/Vue 3/Inferno), pas le scheduler de React. Importer fibre serait une réécriture massive et inadaptée.

---

## 3. Options pour beekube-dom

### Option (a) — Compléter `js-struct-compare` : children en tableaux ordonnés diffés à part

**Principe.** Conserver l'objet keyé pour le diff de contenu, mais extraire les groupes `children` keyés et les differ séparément avec un comparateur **sensible à l'ordre** (tableaux), produisant des `Difference` de type `MOVE`.

**Fichiers touchés.** `node_modules/js-struct-compare/src/Comparator.mjs` (ou un wrapper), `BaseApp/Component.js:66` (orchestration du double diff), `BaseApp/DOMModule.js` (chemin `TYPE_NODELIST` pour appliquer les `MOVE`).

**Effort.** Élevé. **Risque.** Élevé : touche le cœur du diff. Le chemin `TYPE_NODELIST` (`DOMModule.js:552-578`) **détruit puis recrée** les enfants (`child.destroy`) au lieu de les déplacer → perte d'état des composants, `beforeDestroy` parasites, fuite de listeners. Il faudrait y ajouter une sémantique de déplacement.

**Compat ascendante (Sortable !).** Risque accru de double-déplacement : si le diff émet des `MOVE` synthétiques pendant un drag, ils entrent en collision avec Sortable. Aucune idempotence garantie sans travail supplémentaire.

### Option (b) — Children en tableaux ordonnés de bout en bout

**Principe.** Ne plus aplatir les `children` en objet keyé (`getAssignKeyTemplate`, `DOMModule.js:103-140`). Garder des tableaux ordonnés ; le diff devient nativement positionnel (modèle Vue 3 / Snabbdom complet).

**Fichiers touchés.** `getAssignKeyTemplate`, tout `js-struct-compare`, `recursiveAssignVariables`, `updateValueInDOM`, `editTemplate`, la construction de `DOMElement.DOM` — **impact très large**, quasi-réécriture du moteur de diff.

**Effort.** Très élevé. **Risque.** Très élevé. Casse l'optimisation actuelle (le diff keyé évite de reconstruire un sous-arbre quand seul l'ordre change) et l'invariant clé → nœud sur lequel reposent `getFirstLevelDOMElements`, `updateValueInDOM`, etc. **Alternative explicitement rejetée** par l'analyse de sources.

**Compat ascendante (Sortable !).** Le contrat clé → nœud change ; tout consommateur qui s'appuie sur la forme keyée (et Sortable, qui mute le DOM sous le moteur) doit être revu. Régression potentielle large.

### Option (c) — Passe de réordonnancement POST-diff sur la map DOM keyée existante (RECOMMANDÉE)

**Principe.** Une passe **purement additive**, exécutée **après** le diff, qui n'émet **que** des `insertBefore` sur des nœuds **existants**. Elle ne touche ni `getAssignKeyTemplate`, ni `js-struct-compare`, ni `updateValueInDOM`. Elle lit deux ordres de clés (cible = template ; courant = DOM) et corrige le DOM. Idempotente : DOM déjà ordonné ⇒ 0 déplacement.

**Où l'injecter (file:line).** Dans `DOMModule.prototype.render`, **après** `updateTemplate(context, …)` (`DOMModule.js:362`) et après `assignVariableTemplate` (`DOMModule.js:367`), juste **avant** le rafraîchissement de `context.elements` (`DOMModule.js:374`). C'est le point d'injection à **risque le plus faible** : le flux de diff est inchangé, la passe est localisée et désactivable. (Variante équivalente : `Component.js:68`, où `thisRender` est directement disponible ; moins bonne cohésion car hors du moteur DOM.)

**Pourquoi pas le chemin de diff.** Un pur réordre émet **0 `Difference`** → `recursiveUpdateValuePath` / `updateValueInDOM` ne sont jamais atteints. Il n'y a **rien à hooker** là. C'est ce qui impose une passe séparée pilotée par l'ordre des clés.

**Algorithme.** LIS (modèle Vue 3 `getSequence`) — voir §4 et §5. Two-ended de Snabbdom comme premier jet plus simple si nécessaire.

**Fichiers touchés.** `BaseApp/DOMModule.js` uniquement (une nouvelle fonction `reconcileKeyedOrder` + un appel ligne ~374). Optionnellement `Helper/lis.js` pour `getSequence`. **Zéro dépendance npm.**

**Effort.** Faible à moyen. **Risque.** Faible : additif, idempotent, réutilise les briques existantes (`insertBefore` `DOM.js:143`, résolution clé → nœud `DOMModule.js:336-348`).

**Compat ascendante (Sortable !).** **Point clé.** `example/Links.js` délègue déjà le déplacement à Sortable (`onChangeOrder` ne met à jour que l'état). Grâce à l'**idempotence** : si Sortable a déjà placé les nœuds, la passe les trouve ordonnés et n'émet **aucun** `insertBefore` → cohabitation sans régression. Le seul risque (le moteur « corrige » l'ordre de Sortable en plein drag) se cadre en exécutant la passe **après commit d'état**, ou via un opt-out par conteneur. Sortable peut alors être rétrogradé en « state-only » dans une itération ultérieure.

---

## 4. Recommandation

**Implémenter l'option (c)** : passe de réordonnancement POST-diff dans `DOMModule.prototype.render` (`DOMModule.js:~374`), **avec un algorithme de minimisation des déplacements**.

**Algorithme retenu : LIS (Vue 3 `getSequence`).**

La décision LIS vs heuristique (two-ended / udomdiff) se tranche sur **un discriminant propre à beekube** : le coût normalement dominant d'un reconciler keyé est la construction de la map clé → nœud. **beekube la possède déjà, vivante** (`context.DOMElement.DOM`, `DOMModule.js:330-348`). Le principal handicap de la LIS disparaît donc ici. Comme la consigne impose « un algo de minimisation des déplacements » et que le cas réel (drag-reorder type Links.js) est précisément un milieu entièrement mélangé où la LIS évite de réinsérer N nœuds quand un seul a logiquement bougé, **LIS est le bon choix cible** : déplacements prouvés minimaux (n − \|LIS\|), O(n log n), `getSequence` ≈ 40 lignes.

**Reconciliation des sources :** Source 3 recommande udomdiff comme drop-in (gain de portabilité maximal, écart de moves négligeable sur quelques dizaines d'items). Sources 1/2/4 recommandent two-ended puis LIS. Les deux convergent sur (c) comme emplacement et sur l'additivité. Je tranche pour **LIS** parce que la map clé → nœud déjà disponible neutralise l'avantage « drop-in » d'udomdiff, et parce que la consigne demande explicitement la minimisation. **Chemin pragmatique :** livrer d'abord le squelette de la passe avec le **two-ended de Snabbdom** (portage trivial, sûr, valide l'intégration et fait passer le test d'acceptation), puis remplacer le cœur par `getSequence` une fois l'intégration stabilisée. Le contrat de la passe (lecture ordre template + map DOM, émission `insertBefore`) est identique ; seul le cœur de décision change.

---

## 5. Esquisse d'intégration

Pseudo-code rattaché aux vraies fonctions. La passe est **récursive** (les groupes `children` peuvent être imbriqués, cf. `getAssignKeyTemplate(jsonData, dataKey === 'children')`, `DOMModule.js:125`) — elle ne se limite **pas** au premier niveau, contrairement à `getFirstLevelDOMElements`.

```js
// BaseApp/DOMModule.js — appelée dans render(), juste avant context.elements (ligne ~374)
DOMModule.prototype.render = function (context = null, templateCompare = null) {
  context = context === null ? this : context;
  if (templateCompare !== null && ...) {
    context = updateTemplate(context, templateCompare.compare, templateCompare.template); // :362
    this.getTemplateVariables();
  }
  let templateWithVariables = assignVariableTemplate(context); // :367
  if (context.DOMElement === null) { context.DOMElement = new CreateElementDOM(...); }

  reconcileKeyedOrder(context.template, context.DOMElement.DOM); // <-- NOUVELLE PASSE

  context.elements = getFirstLevelDOMElements(context); // :374
};

// Parcourt récursivement le template à la recherche des groupes 'children' keyés.
function reconcileKeyedOrder(templateNode, domMapNode) {
  if (!templateNode || !domMapNode) return;
  for (const key in templateNode) {
    const tmplEntry = templateNode[key];
    const domEntry  = domMapNode[key];
    if (!domEntry) continue;

    // Résoudre la sous-map 'children' (forme element {tag:{children}} OU Component)
    const childrenTmpl = findChildrenTemplate(tmplEntry); // sous-objet keyé, ordre voulu
    const childrenDom  = findChildrenDomMap(domEntry);    // sous-map keyée vivante

    if (childrenTmpl && childrenDom && isExplicitlyKeyed(childrenTmpl)) {
      reorderGroup(childrenTmpl, childrenDom);            // <-- LIS ici
      reconcileKeyedOrder(childrenTmpl, childrenDom);     // descente récursive
    }
  }
}

function reorderGroup(childrenTmpl, childrenDom) {
  const targetKeys = Object.keys(childrenTmpl);          // ordre VOULU (insertion JS)
  // Résoudre chaque clé en NŒUD(S) réel(s) — réutilise la logique DOMModule.js:336-348
  const resolve = (key) => {
    const el = childrenDom[key];
    if (!el) return null;
    if (el instanceof Component) return el.DOMModule && el.DOMModule.elements; // TOUS les racines
    const tag = Object.keys(el)[0];
    return tag && el[tag].DOM ? [el[tag].DOM] : null;
  };
  const nodesByKey = {};
  for (const k of targetKeys) { const n = resolve(k); if (n && n.length) nodesByKey[k] = n; }
  const keys = targetKeys.filter(k => nodesByKey[k]);    // ignore null/cycle en cours
  if (keys.length < 2) return;

  const parent = nodesByKey[keys[0]][0].parentNode;      // parent commun du groupe
  // Ordre DOM courant des SEULS nœuds keyés (ne touche pas les frères étrangers)
  const oldOrder = keys.slice().sort((a, b) =>
    comparePosition(nodesByKey[a][0], nodesByKey[b][0]));

  // newIndexToOldIndex (sentinel 0 = nouveau, déjà inséré par le diff)
  const oldPos = {}; oldOrder.forEach((k, i) => oldPos[k] = i + 1);
  const map = keys.map(k => oldPos[k] || 0);

  const stay = getSequence(map);                         // LIS = nœuds à NE PAS bouger
  let j = stay.length - 1;
  for (let i = keys.length - 1; i >= 0; i--) {           // parcours ARRIÈRE
    const block = nodesByKey[keys[i]];                   // 1..N nœuds (Component multi-racines)
    const anchor = (i + 1 < keys.length) ? nodesByKey[keys[i + 1]][0] : null;
    if (map[i] === 0 || j < 0 || i !== stay[j]) {
      for (const node of block) parent.insertBefore(node, anchor); // déplace le BLOC entier
    } else {
      j--;                                               // dans la LIS : on ne bouge pas
    }
  }
}
// getSequence : LIS O(n log n), entrées === 0 sautées, backtrack via prédécesseurs (≈40 lignes Vue 3)
```

Points d'ancrage réels : ordre voulu = `Object.keys` du `children` template (ordre d'insertion préservé par `getAssignKeyTemplate`) ; nœuds = `context.DOMElement.DOM` via la résolution de `getFirstLevelDOMElements` (`DOMModule.js:336-348`) ; déplacement = `parent.insertBefore` (déjà `DOM.js:143`).

---

## 6. Plan de tests

Tout dans `tests/engine.scenarios.test.js`.

**Le test de limitation actuel DEVIENT le test d'acceptation.**
- Ligne **137** : `expect(uids(parent)).toEqual(['a','b','c'])` → `expect(uids(parent)).toEqual(['c','a','b']);` (le DOM est désormais réordonné).
- Ligne **133** (état sérialisé `['c','a','b']`) : **conservée** comme garde de non-régression.
- Commentaire de limitation **120-124** : devient caduc, à réécrire (la délégation à Sortable n'est plus une nécessité).

**Cas d'acceptation supplémentaires :**
- **Réordre partiel** : `reorder(['b','a','c'])` → `uids == ['b','a','c']`, avec déplacements minimaux.
- **Ajout + déplacement simultanés** : ajouter `'d'` et réordonner en `['d','b','a','c']` dans le même cycle → les ADDED (insérés en fin par `appendChild`, `DOM.js:141`) sont repositionnés correctement (sentinel 0 = nouveau, déjà posé).
- **Préservation d'état / identité de nœud** : capturer la référence du nœud de `'a'` **avant**, vérifier qu'après réordre c'est le **même** nœud (`===`) déplacé, pas recréé (`destroyed` ne contient pas `'a'`). Garantit la préservation d'état des composants enfants.
- **Préservation du focus** : poser le focus sur un input d'un enfant, réordonner, vérifier `document.activeElement` inchangé (corollaire d'`insertBefore`).
- **Idempotence** : `reorder(['a','b','c'])` sur liste déjà ordonnée → 0 mutation (nœuds identiques, `isConnected` reste `true`, 0 `insertBefore`). Test direct de cohabitation avec Sortable.
- **Clés dupliquées** : deux enfants partageant une `key` (ou collision sur le fallback) → `getAssignKeyTemplate` écrase silencieusement (`template[newKey]={}`, `DOMModule.js:114-117`). Asserter qu'un `warn` est émis (validation d'unicité) et que la passe ne plante pas.
- **Non-régression** : le test `[engine] DOMModule.elements rafraîchi` (160-169) doit continuer à passer (la passe s'exécute avant `context.elements`, `DOMModule.js:374`).

---

## 7. Risques & points de vigilance

- **Double déplacement avec Sortable.** `example/Links.js` mute déjà le DOM via Sortable (`this.sortable`) tandis que `onChangeOrder` ne met à jour que l'état. Mitigation : **idempotence** (0 move si déjà ordonné) + n'exécuter la passe qu'**après commit d'état**, jamais en plein drag. Cadrer un opt-out par conteneur. Itération future : rétrograder Sortable en « state-only ».

- **Frères non keyés.** Un parent peut contenir des nœuds étrangers à la liste keyée (input caché, bouton « Ajouter » ; cf. `Links.js` et `engine.scenarios.test.js:64-72`). La passe doit réordonner **uniquement entre eux** les nœuds du groupe keyé (ancre = frère keyé suivant déjà placé), sans déplacer ni casser la position des frères étrangers.

- **Composants multi-racines.** Une clé Composant peut rendre **plusieurs** nœuds racine. Déplacer le seul `elements[0]` casse la contiguïté. La passe déplace **tous** les `DOMModule.elements[]` du composant en bloc (cf. §5), en préservant leur ordre interne.

- **`elements[0]` null pendant un cycle.** Un Composant sans nœud rendu donne `elements` vide → filtrer les `null` **avant** `insertBefore` sous peine de `NotFoundError`.

- **Clés instables / fallback indexé.** Le fallback `` `${tag}-${index}` `` (`DOMModule.js:114`) **change** la clé à chaque réordre → ces listes churnent déjà via add/delete et ne sont **pas** invisibles au diff. La passe ne doit cibler que les listes à `element.key` **explicite**. Recommandation robustesse : dériver l'ordre voulu de la forme tableau (avant aplatissement) plutôt que de `Object.keys`, pour ne pas dépendre de la fragile propriété « ordre d'insertion » (les clés **numériques** ressortent en ordre numérique ascendant, indépendamment de l'insertion).

- **Garde tag/forme.** Sous une clé identique, si le tag (ou la forme element vs Component) a changé, **recréer** (laisser au diff existant) plutôt que déplacer un nœud du mauvais type (équivalent de `elmToMove.sel !== newStartVnode.sel` de Snabbdom).

- **Source de vérité de l'ordre.** Après réordre le moteur n'émet aucune `Difference`, donc `.DOM` n'est **pas** réindexée. Lire l'ordre voulu depuis `context.template` (et l'ordre courant depuis le DOM réel via `comparePosition`), **pas** depuis l'énumération de la map `.DOM` si elle venait à diverger. Vérifier que `cloneObject` (`Helper/Object.js`) préserve l'ordre des clés (utilisé massivement dans les `recursive*`).

- **Ne jamais fabriquer de `Difference` synthétiques de reorder.** Cela réactiverait `TYPE_NODELIST` (`DOMModule.js:552-578`) qui **détruit puis recrée** (`child.destroy` / `.remove`) → perte d'état des composants, `beforeDestroy` parasites, fuite de listeners. La passe doit rester **purement DOM** (`insertBefore` uniquement).

- **Perte de focus.** `insertBefore` déplace sans cloner (effet voulu : préserve listeners/état). Un algorithme non minimisant émettrait des déplacements superflus qui peuvent perturber focus/scroll/animation (`Links.js` utilise `slideDown`/`slideUp`). D'où le choix de la LIS, qui minimise strictement les nœuds touchés.