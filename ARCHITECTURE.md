# beekube-dom — Architecture & Documentation

> Micro‑framework **vanilla JavaScript** pour générer et mettre à jour le DOM à partir de
> templates **JSON**, avec un système de **variables `{{...}}`**, des **composants** à cycle
> de vie, et un **moteur de diff** (via [`js-struct-compare`](https://www.npmjs.com/package/js-struct-compare))
> qui ne met à jour que ce qui a changé.

Ce document cartographie le projet : modules, flux de rendu, moteur de diff, et API publique.
Pour l'analyse des défauts (sécurité, fiabilité) et le plan d'amélioration, voir **[`AUDIT.md`](./AUDIT.md)**.

---

## 1. Vue d'ensemble

`beekube-dom` permet de décrire une interface sous forme d'arbre JSON :

```js
import Component from 'beekube-dom/BaseApp/Component';

class Hello extends Component {
  render() {
    return [{
      'div': {
        'class': 'greeting',
        'children': [
          { 'p': { 'textContent': 'Bonjour {{name}}' } },
          { 'button': { 'textContent': 'Cliquez', 'click': this.onClick.bind(this) } },
        ],
      },
    }];
  }
  onClick() { this.props = { name: 'monde' }; }
}

new Hello({ name: 'Damien' }, document.querySelector('#app'));
```

Le composant :

1. transforme le JSON de `render()` en **template indexé** (chaque nœud reçoit une clé) ;
2. extrait les **variables `{{...}}`** présentes dans le template ;
3. **monte** le DOM réel via `CreateElementDOM` ;
4. à chaque changement d'état (`this.props = ...`), **compare** l'ancien et le nouveau template
   et applique **uniquement les différences** au DOM existant.

### Principes de conception

| Principe | Mise en œuvre |
|---|---|
| Pas de dépendance runtime lourde | Vanilla JS + une seule dépendance (`js-struct-compare`) |
| Templates déclaratifs | Arbre JSON `{ balise: { attribut: valeur, children: [...] } }` |
| Variables | Marqueurs `{{nom}}` résolus depuis l'état du composant |
| Rendu incrémental | Diff structurel → opérations DOM chirurgicales (pas de re‑création complète) |
| Composants imbriqués | Clé `Component` dans le template, avec `function` + `states` |

---

## 2. Cartographie des modules

```
beekube-dom/
├── DOM.js                  # CreateElementDOM : JSON → DOM réel, events, SVG, namespaces
├── BaseApp/
│   ├── Component.js        # Classe Component : états, props, cycle de vie, destroy
│   └── DOMModule.js        # Moteur : extraction variables, diff, mise à jour chirurgicale
├── Helper/
│   ├── BEM.js              # Génération de classes CSS BEM (block/element/modifier)
│   ├── Event.js            # on/off/fire d'événements, eventIsOnSelector
│   ├── Object.js           # cloneObject, isObject, isNodeList
│   └── String.js           # getContentVariable (résout fonction ↔ valeur)
└── example/Links.js        # Exemple d'usage (projet consommateur, hors librairie)
```

### Graphe de dépendances

```mermaid
graph TD
    Component["BaseApp/Component.js"]
    DOMModule["BaseApp/DOMModule.js"]
    DOM["DOM.js<br/>(CreateElementDOM)"]
    Obj["Helper/Object.js<br/>(cloneObject, isNodeList)"]
    Str["Helper/String.js<br/>(getContentVariable)"]
    Evt["Helper/Event.js"]
    BEM["Helper/BEM.js"]
    JSC["js-struct-compare<br/>(npm)"]

    Component --> DOMModule
    Component --> Obj
    Component --> JSC
    DOMModule --> DOM
    DOMModule --> Obj
    DOMModule --> Str
    DOMModule --> JSC
    DOMModule --> Component
    DOM --> Str
    Evt --> Obj
    Obj -. "instanceof Component" .-> Component

    class Component,DOMModule,DOM core;
```

> ⚠️ **Cycle de dépendances** : `Component → DOMModule → Component` et
> `Object → Component → … → Object`. Cela fonctionne grâce à l'évaluation paresseuse des modules
> ES, mais reste fragile (voir `AUDIT.md`).

---

## 3. Le format de template JSON

Un template est un **tableau de nœuds**. Chaque nœud est un objet `{ balise: descripteur }` :

```js
[
  { 'p': { 'textContent': 'Bonjour {{name}}' } },
  {
    'div': {
      'class': ['card', 'card--active'],        // string ou tableau de classes
      'data-id': '{{id}}',                       // attribut quelconque
      'children': [ /* sous-nœuds */ ],
      'click': this.onClick.bind(this),          // événement (fonction)
      'change': { listener: this.onChange, options: false }, // événement (objet)
    },
  },
]
```

### Attributs reconnus

| Clé | Effet |
|---|---|
| `textContent` | Définit `element.textContent` (résout les fonctions via `getContentVariable`) |
| `innerHTML` | Définit `element.innerHTML` **(non assaini — voir AUDIT)** |
| `class` | `string` (`"a b"`) ou `array` (`["a", "b"]`) → `classList.add(...)` |
| `children` | Tableau de sous-nœuds, créés récursivement |
| `<nom d'événement>` | Si la valeur est une **fonction** → `addEventListener` ; si c'est un **objet** `{listener, options|useCapture}` → idem avec options |
| toute autre clé | `setAttribute(nom, valeur)` ; supporte les namespaces (`xlink:href`) |

### Composants imbriqués

```js
{
  'Component': {
    key: 'Link' + uid,          // clé stable pour le diff
    id: 'Link' + uid,
    function: Link.bind(null, props),   // constructeur partiellement appliqué
    // states: {...}            // optionnel : passé au constructeur
  },
}
```

### SVG

Si `typeElement === 'svg'` (ou type hérité `svg`), les éléments sont créés via
`createElementNS('http://www.w3.org/2000/svg', ...)`. Les attributs à namespace
(`xlink:href`) passent par `setAttributeNS`.

---

## 4. Variables `{{...}}`

- Repérées par la regex `/\{\{(.*?)\}\}/gm` lors de `getVariableInJSONTemplate`.
- Résolues depuis `DOMModule.variables` (= l'état du composant).
- Si la valeur d'une variable est une **fonction**, elle est **exécutée** et son retour est utilisé.
- Une valeur `null` est remplacée par une chaîne vide.

```js
{ 'span': { 'textContent': '{{count}} message(s)' } }
// avec variables { count: 3 } → "3 message(s)"
```

---

## 5. Cycle de vie d'un composant

```mermaid
stateDiagram-v2
    [*] --> Construction
    Construction --> beforeMount: render() + getAssignKeyTemplate
    beforeMount --> Montage: new DOMModule()
    Montage --> afterMount: DOM créé + inséré
    afterMount --> Monté

    Monté --> beforeRender: this.props = ...
    beforeRender --> Diff: render() + compare()
    Diff --> MAJ_DOM: updateTemplate() chirurgical
    MAJ_DOM --> afterRender
    afterRender --> Monté

    Monté --> beforeDestroy: destroy()
    beforeDestroy --> Suppression: DOMModule.deleteDOM()
    Suppression --> [*]
```

Hooks surchargeables (vides par défaut) : `beforeMount`, `afterMount`, `beforeRender`,
`afterRender`, `beforeDestroy`.

### `props` (getter / setter)

```js
get props()  // → copie superficielle de l'état (Object.assign({}, this.states))
set props(v) // → fusionne v dans l'état, déclenche un nouveau render + diff + MAJ DOM
```

> Note : `DOMModule.variables` et `Component.states` **pointent vers le même objet**.
> Modifier `this.DOMModule.variables[k]` mute donc aussi `this.states`.

---

## 6. Pipeline de **montage** (premier rendu)

```mermaid
sequenceDiagram
    participant U as Code appelant
    participant C as Component
    participant DM as DOMModule
    participant CE as CreateElementDOM
    participant DOM as DOM réel

    U->>C: new Component(states, element)
    C->>C: states = Object.assign(...)
    C->>C: renderTemplate = getAssignKeyTemplate(render())
    C->>C: beforeMount()
    C->>DM: new DOMModule({parentNode, index}, renderTemplate, states)
    DM->>DM: getTemplateVariables() (regex {{...}})
    DM->>DM: render()
    DM->>DM: assignVariableTemplate() → substitue {{vars}}
    DM->>CE: new CreateElementDOM(templateAvecValeurs, parentNode, null, index)
    CE->>DOM: createElement + setAttribute + addEventListener + appendChild
    DM->>DM: context.elements = getFirstLevelDOMElements()
    C->>C: afterMount()
```

`getAssignKeyTemplate` indexe chaque nœud par une **clé** (`element.key` s'il existe, sinon
`<balise>-<index>`), pour stabiliser le diff. `getFirstLevelDOMElements` expose les nœuds
DOM racine via `DOMModule.elements` (utilisé par le code consommateur, ex. `afterMount`).

---

## 7. Pipeline de **mise à jour** (diff incrémental)

C'est le cœur — et la partie la plus délicate — de la librairie.

```mermaid
sequenceDiagram
    participant U as Code appelant
    participant C as Component
    participant JSC as js-struct-compare
    participant DM as DOMModule
    participant UV as recursiveUpdateValuePath
    participant UD as updateValueInDOM
    participant DOM as DOM réel

    U->>C: this.props = nouvelEtat
    C->>C: copie l'état dans DOMModule.variables
    C->>C: beforeRender()
    C->>C: thisRender = getAssignKeyTemplate(render())
    C->>JSC: compare(ancienTemplate, thisRender)
    JSC-->>C: Difference[] (ADDED / CHANGED / DELETED)
    C->>DM: render(null, {compare, template})
    DM->>DM: updateTemplate() → trie DELETED d'abord
    loop pour chaque Difference
        DM->>UV: updateValue(path, right, left, type)
        UV->>UV: incrementType() le long du chemin
        UV->>UD: updateValueInDOM(...) (selon TYPE_*)
        UD->>DOM: remove / append / setAttribute / classList / textContent
    end
    DM->>DM: getTemplateVariables()
    DM->>DM: assignVariableTemplate() → ré-applique {{vars}} au DOM vivant
    C->>C: afterRender()
```

### Étapes clés

1. **`compare()`** produit une liste de `Difference` (chemin + ancienne/nouvelle valeur + type).
2. **`updateTemplate()`** applique les suppressions (`TYPE_DELETED`) **avant** les autres,
   pour libérer les nœuds avant d'en ajouter.
3. **`recursiveUpdateValuePath()`** descend le chemin de la différence dans :
   - le **template de contexte** (`context.template`),
   - le **template cible** (`template`),
   - l'**arbre DOM interne** (`context.DOMElement.DOM`),
   en clonant à chaque niveau (`cloneObject`) et en faisant évoluer le **type de nœud courant**.
4. **`updateValueInDOM()`** exécute l'opération DOM réelle correspondant au type + au type de diff
   (`REMOVE_OLD` / `ADD_NEW`).

---

## 8. La machine à états des types (`incrementType`)

Pendant la descente du chemin de diff, un « type courant » indique la nature du nœud
qu'on manipule (liste de nœuds, élément, attribut, liste de classes, composant). Chaque clé
de chemin fait **avancer** ce type :

```mermaid
stateDiagram-v2
    [*] --> NODELIST

    NODELIST --> COMPONENT: key = "Component"
    NODELIST --> ELEMENT: autre clé

    ELEMENT --> COMPONENT: key = "Component"
    ELEMENT --> ATTRIBUTE: autre clé

    ATTRIBUTE --> NODELIST: key = "children"
    ATTRIBUTE --> ATTRIBUTE_LIST: key = "class"
    ATTRIBUTE --> ATTRIBUTE: autre clé

    ATTRIBUTE_LIST --> ATTRIBUTE_LIST
    COMPONENT --> COMPONENT
```

| Type | Valeur | Signification |
|---|---|---|
| `TYPE_NODELIST` | 1 | Tableau de nœuds (ex. `children`) |
| `TYPE_ELEMENT` | 2 | Un élément balisé |
| `TYPE_ATTRIBUTE` | 3 | Un attribut simple |
| `TYPE_ATTRIBUTE_LIST` | 4 | Liste de classes (`class`) |
| `TYPE_COMPONENT` | 5 | Un composant imbriqué |

`updateValueInDOM` se branche sur ce type pour décider de l'opération DOM :
créer/supprimer une liste, créer/supprimer un élément, instancier/`setProps` un composant,
ou modifier un attribut / une classe / `textContent` / `innerHTML`.

---

## 9. Gestion des événements (`Helper/Event.js`)

```js
import { EventOn, EventOff, EventFire, eventIsOnSelector } from 'beekube-dom/Helper/Event';

EventOn({ element, type: 'click', listener, options });   // addEventListener (NodeList/Array/Element)
EventOff({ element, type: 'click', listener });           // removeEventListener
EventFire(elementOuListe, 'change');                       // dispatchEvent synthétique
eventIsOnSelector(event, '.selector');                    // délégation : cible ou ancêtre correspondant
```

- `configureEvent` accepte un **Element**, une **NodeList** ou un **Array** et applique l'action à chacun.
- `fireEvent` construit un objet d'événement typé (`MouseEvent`, `KeyboardEvent`, …) selon le nom.
- `eventIsOnSelector` implémente la **délégation** : renvoie l'élément correspondant (`matches`
  ou `closest`) ou `false`.

---

## 10. Helper BEM (`Helper/BEM.js`)

```js
import BEM from 'beekube-dom/Helper/BEM';
const b = new BEM('card');

b.getBlock();                 // "card"
b.getElement('title');        // "card__title"
b.getModifier('active');      // "card--active"
b.getModifier('big','title'); // "card__title--big"

b.selector.getElement('title'); // ".card__title"  (pour querySelector)
```

---

## 11. Référence rapide de l'API publique

| Module | Export | Signature | Rôle |
|---|---|---|---|
| `BaseApp/Component` | `Component` (default) | `new Component(states, element, index?)` | Classe de base à étendre (`render()` obligatoire) |
| `BaseApp/DOMModule` | `DOMModule` (default) | `new DOMModule({parentNode, index}, template, variables)` | Moteur de rendu/diff bas niveau |
| `BaseApp/DOMModule` | `getAssignKeyTemplate` | `(json, setKey=true) → template` | Indexe les nœuds par clé |
| `DOM` | `CreateElementDOM` (default) | `new CreateElementDOM(json, parent?, type?, index?)` | JSON → DOM réel |
| `Helper/BEM` | `BEM` (default) | `new BEM(module)` | Générateur de classes BEM |
| `Helper/Event` | `EventOn/Off/Fire`, `eventIsOnSelector` | voir §9 | Gestion d'événements |
| `Helper/Object` | `cloneObject`, `isObject`, `isNodeList` | — | Utilitaires objets/DOM |
| `Helper/String` | `getContentVariable` | `(valeurOuFonction) → valeur` | Résout fonction ↔ valeur |

### Méthodes de `Component`

| Méthode | Rôle |
|---|---|
| `render()` | **À implémenter** : retourne le template JSON |
| `get props` / `set props` | Lecture / mise à jour de l'état (déclenche le diff) |
| `setProps(states)` | Équivalent de `this.props = states` |
| `getProp(variable, index?)` | Retourne une **fonction** lisant une prop (utile dans les templates) |
| `destroy()` | `beforeDestroy()` + `DOMModule.deleteDOM()` |
| hooks | `beforeMount`, `afterMount`, `beforeRender`, `afterRender`, `beforeDestroy` |

---

## 12. Glossaire

- **Template** : arbre JSON décrivant l'UI.
- **Template indexé** : template après `getAssignKeyTemplate` (chaque nœud a une clé stable).
- **Variable** : marqueur `{{nom}}` résolu depuis l'état.
- **Difference** : objet produit par `js-struct-compare` (type ADDED/CHANGED/DELETED + chemin + valeurs).
- **DOMElement.DOM** : miroir interne, en arbre, des nœuds DOM réels gérés par le module.

---

## 13. Réordonnancement keyé & limitations connues

- **Réordonnancement de listes keyées** ✅ **supporté**. Comme les enfants keyés deviennent un
  *objet indexé par clé*, `js-struct-compare` est insensible à l'ordre et un pur réordonnancement
  n'émet aucune différence. Une **passe de réconciliation post-diff** (`reconcileKeyedOrder` dans
  `DOMModule.render`) réaligne donc l'ordre du DOM sur celui du template : elle déplace les nœuds
  existants via `insertBefore` (jamais de recréation → focus/état préservés), de façon **idempotente**
  (cohabite avec un drag externe type Sortable : 0 déplacement si déjà ordonné) et en **minimisant**
  les déplacements via la plus longue sous-suite croissante (LIS). Voir
  [`RESEARCH-keyed-reconciliation.md`](./RESEARCH-keyed-reconciliation.md) et `tests/reconciliation.test.js`.
  *Pré-requis* : utiliser des clés (`key`) explicites **non numériques** (ex. `"Item"+uid`) — des
  clés entières seraient ré-énumérées en ordre numérique et fausseraient l'ordre voulu.
  *Cohabitation Sortable* : la passe est idempotente (0 déplacement si déjà ordonné) ; la mitigation
  « après commit d'état / opt-out par conteneur » contre un re-render en plein drag n'est pas encore
  implémentée — à valider sur le projet consommateur avant publication.
- **`innerHTML`** n'est pas assaini : à réserver à du contenu de confiance (cf. `AUDIT.md` §8).
- Le diff profond de structures complexes (composants imbriqués + attributs profonds) reste la zone
  la moins couverte par les tests (cf. `AUDIT.md` §4–5).

---

> 📌 L'analyse complète des risques (sécurité, fiabilité, mémoire, packaging), les correctifs
> appliqués et le plan d'amélioration priorisé sont dans **[`AUDIT.md`](./AUDIT.md)**, avec la suite
> de tests `tests/` (52 tests, ~86 % de couverture) qui verrouille ces comportements.
