# beekube-dom — Audit sécurité / fiabilité / tests & plan d'amélioration

> Audit complet de la librairie en vue de la **fiabiliser**. Pour la cartographie et le
> fonctionnement, voir **[`ARCHITECTURE.md`](./ARCHITECTURE.md)**.

- **Date** : 2026-06-04
- **Version auditée** : 0.0.34
- **Périmètre** : `DOM.js`, `BaseApp/Component.js`, `BaseApp/DOMModule.js`, `Helper/*`, `package.json`.
  `example/Links.js` et ses imports (Sortable, IDGenerator, AnimationUI, IconInput, HrefInput)
  appartiennent à un **projet consommateur** : utilisés uniquement comme révélateurs de fragilité,
  **non audités** et **non modifiés**.

---

## 1. Résumé exécutif

La librairie est fonctionnelle mais présentait plusieurs défauts de fiabilité **à fort impact**,
dont **la cause racine des plantages observés en usage réel** (listes dynamiques type `Links.js`).

| Indicateur | Avant | Après |
|---|---|---|
| Tests unitaires | **0** (`npm test` échouait volontairement) | **52** (vitest + jsdom), tous verts |
| Couverture lignes | 0 % | **85,8 %** (Object/String 100 %, moteur 78,8 %) |
| Point d'entrée `main` | pointe vers un fichier inexistant | `index.js` créé + `exports` (vérifié en Node natif) |
| Fuite d'écouteurs | systématique | corrigée (collecte + `removeEvent` fonctionnels) |
| Crash diff de liste | `cloneObject(null)` → `TypeError` | corrigé (garde null) |
| Garde anti-crash rendu | aucune | error boundary dans `set props` |

### Les 3 défauts les plus graves (corrigés)

1. **`cloneObject(null/undefined)` lève `TypeError`** (`Helper/Object.js:14`) — **cause racine la plus
   probable des crashs de listes dynamiques**. Pendant un diff où un sous-arbre n'existe que d'un
   côté (ajout/suppression d'élément), `recursiveUpdateValuePath` récurse avec une valeur
   `undefined`, que `cloneObject` déréférence (`src.ownerDocument`).
2. **Fuite d'écouteurs systématique** (`DOM.js`) — `_this.event.concat(...)` ne mutait pas le
   tableau (`concat` renvoie un nouveau tableau), et les écouteurs passés en fonction n'étaient
   jamais enregistrés. `removeEvent()` ne retirait donc **rien**.
3. **`main` pointe vers `index.js` inexistant** + absence de `type`/`exports` — paquet non
   résoluble par Node, imports ESM sans extension `.js` (`ERR_MODULE_NOT_FOUND`).

### Décompte des findings confirmés (après vérification adverse)

| Sévérité | Total | ✅ Corrigés | 📝 Documentés / différés |
|---|---|---|---|
| **P0** (bloquant) | 2 | 2 | 0 |
| **P1** (grave) | ~10 | 7 | 3 (XSS, injection d'attribut, lint — voir §3 & §8) |
| **P2** (modéré) | ~9 | 8 | 1 |
| **P3** (mineur) | ~12 | 7 | 5 (cosmétique différé) |

---

## 2. Méthodologie

1. **Cartographie** complète du code (lecture intégrale des 7 modules + l'exemple consommateur).
2. **Audit multi-agents** : 90 sous-agents en orchestration — analyse indépendante du moteur de
   diff, puis 6 dimensions (sécurité, fiabilité, mémoire/cycle de vie, packaging, robustesse d'API,
   balayage complet), suivies d'une **vérification adverse de chaque finding** (relecture du code,
   rejet par défaut si non prouvé). 81 findings émis → 64 confirmés, **13 réfutés** (voir §6).
3. **Preuve empirique** : mise en place d'un harnais **vitest + jsdom** et conversion des défauts en
   **tests qui échouaient** sur le code d'origine, puis correction jusqu'au vert. Les correctifs de
   packaging ont en plus été validés en **Node ESM natif**.

---

## 3. Synthèse priorisée des findings

Légende statut : ✅ corrigé (+ test) · ⚠️ atténué · 📝 documenté/recommandé · ⏭️ différé (cosmétique).

### Sécurité

| ID | Sév. | Fichier:ligne | Problème | Statut |
|---|---|---|---|---|
| SEC-1 | P1 | `DOM.js:109`, `DOMModule.js:617` | `innerHTML` injecté sans assainissement → **XSS** si la valeur provient d'une entrée utilisateur | 📝 voir §8 |
| SEC-2 | P1 | `DOM.js:189`, `DOMModule.js:~625` | `setAttribute` accepte des noms/valeurs arbitraires → `href="javascript:…"`, attributs `on*` | 📝 voir §8 |
| SEC-3 | P2 | `DOM.js:187` | `setAttributeNS` (`xlink:href` SVG) non filtré → `javascript:` dans un SVG | 📝 voir §8 |
| SEC-4 | P3 | `Event.js:120` | `fireEvent` fait `Object.assign(event, data)` (copie de propriétés arbitraires sur l'événement) | 📝 documenté |

> **Décision explicite** : `innerHTML` et `setAttribute` sont des **fonctionnalités** de l'API.
> Les « assainir » silencieusement casserait des usages légitimes et donnerait une fausse
> impression de sécurité (contournements faciles). Recommandation en §8 : assainissement
> **côté appelant** + assainisseur **opt-in** fourni. La pollution de prototype et l'exécution de
> fonctions du template ont été **réfutées** (§6).

### Fiabilité — moteur & logique

| ID | Sév. | Fichier:ligne | Problème | Statut |
|---|---|---|---|---|
| REL-1 | P1 | `Helper/Object.js:14` | `cloneObject(null/undefined)` → `TypeError` (cause racine crash diff de liste) | ✅ `clone-null-crash` + scénarios moteur |
| REL-2 | P1 | `Component.js:67` | Aucun `try/catch` autour de `render()`/`DOMModule.render()` : une exception casse toute mise à jour | ✅ `no-error-boundary` |
| REL-3 | P2 | `DOMModule.js:351` | `context.elements` figé au 1er rendu → `afterMount`/`afterRender` lisent un nœud périmé/`null` | ✅ `elements rafraîchi` + scénarios |
| REL-4 | P2 | `DOMModule.js:297` | `value.replace('{{x}}', v)` : 1ʳᵉ occurrence seulement + interprète les motifs `$&`/`$1` | ✅ `replace-dollar` |
| REL-5 | P2 | `DOMModule.js:312` | `typeof element.hasAttribute(name) === 'string'` **toujours faux** (branche morte) | ✅ supprimée |
| REL-6 | P2 | `DOMModule.js:595/637` | `oldValue.split(' ')` plante si la classe est un **tableau** ou `undefined` | ✅ `toClassTokens` + `toggle classes` |
| REL-7 | P2 | `Event.js:153` | `isElement(null)` plante (`typeof null === 'object'` puis `.nodeType`) → `eventIsOnSelector` | ✅ `eventIsOnSelector` |
| REL-8 | P2 | `Helper/Object.js:36` | `isNodeList(null/undefined)` plante (`el.length`) | ✅ `isnodelist-null-crash` |
| REL-9 | P3 | `Component.js:67` | `renderTemplate` écrasé **avant** application → désync template/DOM si crash en cours | ⚠️ mémorisé seulement après succès + error boundary |

### Mémoire / cycle de vie / événements

| ID | Sév. | Fichier:ligne | Problème | Statut |
|---|---|---|---|---|
| MEM-1 | P1 | `DOM.js:102,127` | `_this.event.concat(...)` ne mute pas → écouteurs jamais collectés → fuite | ✅ `event-leak-concat`, `event-children-lost` |
| MEM-2 | P1 | `DOM.js:194` | Écouteurs passés en **fonction** jamais enregistrés dans `event[]` → non retirables | ✅ `event-fn-not-tracked` |
| MEM-3 | P1 | `DOMModule.js:776` | `deleteDOM()` ne détruit **pas** les composants enfants (pas de `destroy()`) | ✅ `destroy enfants` |
| MEM-4 | P3 | `Component.js:111` | `delete this` = no-op trompeur (code mort) | ✅ supprimé (+ `DOMModule=null`) |

### Packaging / DX

| ID | Sév. | Fichier:ligne | Problème | Statut |
|---|---|---|---|---|
| PKG-1 | P0 | `package.json:5` | `main: "index.js"` pointe vers un fichier inexistant | ✅ `index.js` créé + `pkg-main` + entrée publique testée |
| PKG-2 | P1 | `package.json` | Pas de `type:module`/`exports` → non résoluble en Node ESM | ✅ ajoutés (**vérifié en Node natif**, voir §7) |
| PKG-3 | P1 | tous les imports | Imports ESM sans extension `.js` → `ERR_MODULE_NOT_FOUND` en Node | ✅ extensions ajoutées (vérifié Node natif) |
| PKG-4 | P1 | `package.json:11` | Script `test` factice (`exit 1`) | ✅ `vitest run` |
| PKG-5 | P2 | `package.json` | Pas de `files` → le paquet publierait `example/`, tests, configs | ✅ `files` allowlist |
| PKG-6 | P3 | `yarn.lock`/`package-lock.json` | **Deux** lockfiles concurrents committés | 📝 choisir npm **ou** yarn, supprimer l'autre |
| PKG-7 | P1 | — | Aucune CI ni lint/format | ✅ CI GitHub Actions ajoutée · 📝 ESLint recommandé (§9) |
| PKG-8 | P2 | `package.json:12` | Pas de build ; `watch` référence `webpack.config.js` absent (gitignoré) | 📝 documenté |

### Qualité / maintenabilité

| ID | Sév. | Fichier:ligne | Problème | Statut |
|---|---|---|---|---|
| QUA-1 | P3 | `Helper/BEM.js` | `break` après `return` (mort) + aucun `default` → `undefined` possible | ✅ nettoyé |
| QUA-2 | P3 | `Event.js:182` | `window` référencé au chargement du module → `ReferenceError` en SSR/Node | ✅ garde `typeof window` |
| QUA-3 | P3 | `Helper/Object.js:22` | `target[prop]=[]` immédiatement écrasé (redondant) | ✅ supprimé |
| QUA-4 | P3 | `Component.js:23` | JSDoc du constructeur dans le mauvais ordre des paramètres | ✅ corrigé |
| QUA-5 | P3 | `DOMModule.js:323` | `getFirstLevelDOMElements` suppose une structure DOM pleine (plante sur Component de 1ᵉʳ niveau) | ✅ rendu défensif |
| QUA-6 | P3 | `DOMModule.js`, `BEM.js` | Fautes dans les identifiants (`reccursive`→`recursive`, `diffenrence`→`difference`, `incrementeType`→`incrementType`, `separateur`→`separator`) | ✅ corrigé (refactor outillé, internes, 52 tests verts) |
| QUA-7 | P3 | `Event.js:84,115` | `getEventObject(evt, options)` arg superflu + support legacy `document.fireEvent` (IE) | 📝 documenté |

---

## 4. Analyse du moteur de diff (robustesse)

Le chemin de mise à jour (`set props` → `compare` → `updateTemplate` →
`recursiveUpdateValuePath` → `updateValueInDOM`) est la partie la plus délicate. Les correctifs
**REL-1** (garde `cloneObject`), **REL-6** (classes en tableau) et **REL-3** (`elements` rafraîchi)
ont été **validés sur des scénarios réalistes** reproduisant `Links.js` (voir
`tests/engine.scenarios.test.js`) : montage de N enfants keyés, **ajout**, **suppression**,
**cycles répétés add/remove** (sans doublon DOM), **destruction** (composants enfants bien
détruits), **toggle de classes en tableau** — tous passants.

> ✅ **Conclusion empirique** : après REL-1, les hypothèses de crash profondes du moteur
> (résolution dans `deleteChildElement`, itération `TYPE_NODELIST`, `indexInsert`, perte de
> prototype `CreateElementDOM`) **ne se reproduisent plus** dans l'usage réaliste testé. Elles
> restent **théoriquement possibles** sur des structures plus complexes ; un éventuel passage à un
> algorithme de **réconciliation keyée** dédié est listé en §9 (non entrepris ici car risqué et non
> justifié par les scénarios reproduits).

### ⚠️ Limitation de conception : réordonnancement de listes keyées

`getAssignKeyTemplate` transforme les enfants keyés en **objet indexé par clé**. `js-struct-compare`
étant insensible à l'ordre des clés, un **simple réordonnancement n'émet aucune `Difference`** :
**le moteur ne réordonne pas le DOM**. C'est précisément pourquoi `example/Links.js` confie le
déplacement visuel à **Sortable**, `onChangeOrder` ne mettant à jour que l'état/la valeur sérialisée.
→ Comportement documenté et **couvert par un test** (`tests/engine.scenarios.test.js`). Le
déplacement visuel reste à la charge du consommateur.

---

## 5. Stratégie & suite de tests

- **Framework** : `vitest` + environnement `jsdom` (la librairie touche `window`/`document`/`NodeList`).
- **Commandes** : `npm test` (run) · `npm run test:watch` · `npm run coverage`.
- **Fichiers** :

| Fichier | Rôle | Cas |
|---|---|---|
| `tests/smoke.test.js` | Chargement des modules + **point d'entrée public** | 3 |
| `tests/bugs.regression.test.js` | **Prouve** chaque bug (échouaient avant correctif) | 11 |
| `tests/engine.scenarios.test.js` | Scénarios moteur type `Links.js` (liste dynamique) | 9 |
| `tests/nominal.test.js` | Couverture nominale (DOM, BEM, Event, Object, String, Component, templating) | 29 |

- **Couverture actuelle** : **85,8 %** lignes. Zones moins couvertes (assumées) : branches profondes
  du diff dans `DOMModule.js` (78,8 %) et chemins legacy d'`Event.js` (compat IE).

---

## 6. Pistes investiguées mais **non confirmées** (transparence)

La vérification adverse a **rejeté** ces hypothèses (relecture du code, parfois reproduction) — à ne
**pas** considérer comme des bugs :

| Piste | Verdict |
|---|---|
| `.bind(this)` à chaque render provoquerait du « churn » de diff | **Réfuté** : le mécanisme allégué est contredit par le code. |
| Pollution de prototype via `Object.assign`/clés `__proto__` | **Réfuté** : aucun sink exploitable. |
| `regexVariable` (`/g`) : bug de `lastIndex` partagé en récursion | **Non confirmé** : la boucle gère déjà `lastIndex`. |
| `getProp(variable, index)` : bug sur l'index 0 | **Non confirmé** : le code est exact. |
| `updateValueInDOM` : arité (8 params déclarés vs 9 passés) | Fait exact mais **impact nul** (le 9ᵉ arg est ignoré sans conséquence). |
| `CreateElementDOM` sans `destroy()` | Fait exact mais **impact réfuté** (nettoyage assuré via `removeEvent` + `deleteDOM`). |
| Exécution de fonctions issues du template | **Par conception**, pas une vulnérabilité. |

---

## 7. Changements de comportement / migration

> ⚠️ **Paquet publié (0.0.34) avec des consommateurs en place.** Plusieurs correctifs modifient des
> comportements observables → **bump de version recommandé (au moins mineur)** + note de migration.

1. **Error boundary** (`set props`) : lors d'une **mise à jour**, une exception dans `render()` n'est
   plus propagée — elle est **journalisée** via `console.error` et le DOM est conservé en l'état.
   *Avantage* : une mise à jour fautive ne casse plus toute l'application. *À connaître* : un
   composant dont le `render` échoue apparaîtra **figé** plutôt que de lever ; le message
   `console.error` reste **bruyant** à dessein pour ne pas masquer le bug. ⚠️ Le **montage initial**
   (constructeur) **propage toujours** l'exception, par conception (un échec d'initialisation doit
   rester visible).
2. **`type: "module"` + `exports`** : la résolution peut changer pour certaines configs de bundler.
   **À vérifier avant publication** : un smoke-test dans le projet consommateur sur les sous-chemins
   réellement importés — `beekube-dom/BaseApp/Component`, `beekube-dom/Helper/Event`,
   `beekube-dom/Helper/BEM`. *(Résolution validée ici en Node natif, y compris ces sous-chemins via
   l'`exports` map ; le build webpack du consommateur reste à confirmer.)*
3. **`deleteDOM()`/`destroy()`** détruisent désormais les **composants enfants** (appel de leur
   `beforeDestroy`/`destroy`). Si un consommateur s'appuyait sur l'ancien non-nettoyage, vérifier.
4. **`removeEvent()`** retire enfin réellement les écouteurs : comportement attendu, mais
   nouveau.

> Note sur la **cause racine** : le crash de `Links.js` a été reproduit et corrigé dans un scénario
> **équivalent** (liste de composants keyés add/remove), **sans** `IconInput`/`HrefInput`/`Sortable`
> réels. C'est la cause la **plus probable** ; une validation contre le projet réel reste conseillée.

---

## 8. Sécurité — recommandations (non appliquées par défaut)

Ces points sont **documentés** plutôt que « corrigés » silencieusement (voir §3). Options :

- **XSS `innerHTML` (SEC-1)** : préférer `textContent` ; si `innerHTML` est nécessaire, assainir la
  valeur **côté appelant** (ex. `DOMPurify`). Possibilité d'ajouter un **assainisseur opt-in** dans
  la librairie (hook configurable appliqué à `innerHTML`).
- **Injection d'attribut (SEC-2/SEC-3)** : valider/neutraliser les schémas d'URL dangereux
  (`javascript:`, `data:text/html`) pour `href`/`src`/`xlink:href` côté appelant, ou via un
  assainisseur opt-in. Un contrôle **partiel** intégré donnerait une fausse confiance — d'où le
  choix de l'expliciter ici.

👉 **Si vous voulez que j'implémente un assainisseur opt-in** (désactivé par défaut, donc sans
casser l'existant), c'est faisable rapidement — voir §9.

---

## 9. Plan d'amélioration priorisé

### ✅ Fait dans cette passe
- [x] **P0/P1** : point d'entrée `index.js` + `type`/`exports`/`module`/`files` + extensions `.js`.
- [x] **P1** : fuite d'écouteurs (collecte + fonctions + enfants) + `removeEvent` opérationnel.
- [x] **P1** : error boundary + `cloneObject(null)` (cause racine crash liste).
- [x] **P1** : `deleteDOM()` détruit les composants enfants.
- [x] **P2** : `elements` rafraîchi, `{{var}}` (split/join), branche morte L312, classes en tableau,
  `isElement`/`isNodeList` robustes, garde `window` SSR.
- [x] **P3** : `delete this`, BEM, JSDoc, `getFirstLevelDOMElements` défensif.
- [x] **Tests** : 52 tests vitest+jsdom, 85,8 % couverture, CI GitHub Actions.

### 🔜 Court terme (recommandé)
- [ ] **Sécurité** : décider XSS/injection → assainisseur **opt-in** (je peux l'implémenter).
- [ ] **Packaging** : supprimer un des deux lockfiles (PKG-6) ; smoke-test du build consommateur.
- [ ] **Lint** : ajouter ESLint (config flat) + l'intégrer à la CI (la config est prête à fournir).
- [ ] **Version** : bump mineur + CHANGELOG mentionnant les changements de comportement (§7).

### 🌱 Moyen terme
- [ ] Couvrir davantage les branches profondes du diff (`DOMModule.js` 78 % → 90 %+).
- [x] **Réconciliation keyée** dédiée (réordonnancement DOM natif) → étudiée dans **[`RESEARCH-keyed-reconciliation.md`](./RESEARCH-keyed-reconciliation.md)** **puis implémentée** (option c : passe post-diff additive + LIS, `reconcileKeyedOrder` dans `DOMModule.render`). Couverte par `tests/reconciliation.test.js` (réordre, idempotence, identité de nœud, ajout+déplacement, déplacements minimaux).
- [ ] Renommer les identifiants mal orthographiés via un refactor outillé (QUA-6).
- [ ] Documenter/migrer le legacy `document.fireEvent` (IE) si la cible navigateur l'exclut.
- [ ] Ajouter des types (JSDoc `@typedef` ou `.d.ts`) pour le format de template.

---

> Suite de tests, correctifs et documentation forment un socle pour itérer sereinement.
> Les éléments **📝/⏭️** ci-dessus sont des décisions à valider avec le mainteneur (sécurité,
> version, lockfile), pas des oublis.
