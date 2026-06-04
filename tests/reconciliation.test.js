/**
 * Réconciliation keyée — réordonnancement DOM (option (c) : passe post-diff additive).
 *
 * Cf. RESEARCH-keyed-reconciliation.md. Ces tests valident que le moteur réordonne
 * désormais le DOM keyé (déplacement par insertBefore, sans recréation), de façon
 * idempotente (cohabitation avec un lib de drag type Sortable) et en préservant
 * l'état natif (identité de nœud, focus).
 */
import { describe, it, expect, vi } from 'vitest';
import Component from '../BaseApp/Component.js';

let destroyed = [];

// Enfant keyé contenant un input (pour tester la préservation du focus/état).
class Item extends Component {
  constructor(states, element) {
    states = Object.assign({ uid: '', label: '' }, states);
    super(states, element);
  }
  beforeDestroy() {
    destroyed.push(this.props.uid);
  }
  render() {
    return [{
      div: {
        'class': ['item', 'item--' + this.props.uid],
        'data-uid': this.props.uid,
        children: [
          { input: { type: 'text', 'class': 'item__input', 'data-uid-input': this.props.uid } },
          { span: { textContent: this.props.label } },
        ],
      },
    }];
  }
}

class ItemList extends Component {
  constructor(states, element) {
    super(Object.assign({ items: [] }, states), element);
  }
  add(item) { const s = this.props; s.items.push(item); this.props = s; }
  reorder(order) {
    const s = this.props;
    s.items = order.map(uid => s.items.find(it => it.uid === uid)).filter(Boolean);
    this.props = s;
  }
  addAndReorder(item, order) {
    const s = this.props;
    s.items.push(item);
    s.items = order.map(uid => s.items.find(it => it.uid === uid)).filter(Boolean);
    this.props = s;
  }
  render() {
    const children = this.props.items.map(it => ({
      Component: {
        key: 'Item' + it.uid,
        id: 'Item' + it.uid,
        function: Item.bind(null, { uid: it.uid, label: it.label }),
      },
    }));
    return [{
      div: {
        'class': 'list',
        children: [
          { div: { 'class': 'list__items', children } },
          { button: { 'class': 'list__add', type: 'button', textContent: '+' } },
        ],
      },
    }];
  }
}

function mount(items) {
  destroyed = [];
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const list = new ItemList({ items: items.map(i => ({ ...i })) }, parent);
  return { parent, list };
}

const order = (parent) =>
  Array.from(parent.querySelectorAll('.item')).map(n => n.getAttribute('data-uid'));

const ABC = [{ uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }, { uid: 'c', label: 'C' }];

describe('[reconciliation] réordonnancement du DOM keyé', () => {
  it('réordonne complètement (a,b,c) → (c,a,b)', () => {
    const { parent, list } = mount(ABC);
    expect(order(parent)).toEqual(['a', 'b', 'c']);
    list.reorder(['c', 'a', 'b']);
    expect(order(parent)).toEqual(['c', 'a', 'b']);
  });

  it('réordonne partiellement (a,b,c) → (b,a,c)', () => {
    const { parent, list } = mount(ABC);
    list.reorder(['b', 'a', 'c']);
    expect(order(parent)).toEqual(['b', 'a', 'c']);
  });

  it('inversion complète (a,b,c) → (c,b,a)', () => {
    const { parent, list } = mount(ABC);
    list.reorder(['c', 'b', 'a']);
    expect(order(parent)).toEqual(['c', 'b', 'a']);
  });

  it('ne touche pas les frères non keyés (le bouton reste en fin)', () => {
    const { parent, list } = mount(ABC);
    list.reorder(['c', 'a', 'b']);
    const lastChildOfList = parent.querySelector('.list').lastElementChild;
    expect(lastChildOfList.classList.contains('list__add')).toBe(true);
  });
});

describe('[reconciliation] préservation de l\'état (déplacement, pas recréation)', () => {
  it('conserve l\'identité des nœuds DOM (===) après réordre', () => {
    const { parent, list } = mount(ABC);
    const nodeA = parent.querySelector('[data-uid="a"]');
    list.reorder(['c', 'a', 'b']);
    const nodeAafter = parent.querySelector('[data-uid="a"]');
    expect(nodeAafter).toBe(nodeA); // même nœud, déplacé
  });

  it('ne détruit aucun composant enfant lors d\'un simple réordre', () => {
    const { list } = mount(ABC);
    list.reorder(['c', 'a', 'b']);
    expect(destroyed).toEqual([]);
  });

  it('déplace les sous-nœuds (input) sans les recréer — préalable à la préservation du focus', () => {
    const { parent, list } = mount(ABC);
    const inputA = parent.querySelector('[data-uid-input="a"]');
    list.reorder(['c', 'a', 'b']);
    const inputAafter = parent.querySelector('[data-uid-input="a"]');
    // Même nœud input, déplacé avec son parent (pas recréé) : c'est ce qui garantit
    // la préservation du focus/sélection/scroll en navigateur réel via insertBefore.
    // NB : jsdom n'émule PAS document.activeElement à travers le déplacement d'un
    // ancêtre du focus, donc le focus lui-même n'est pas assertable ici.
    expect(inputAafter).toBe(inputA);
  });
});

describe('[reconciliation] idempotence (cohabitation Sortable)', () => {
  it('réordonner vers l\'ordre courant ne déplace rien', () => {
    const { parent, list } = mount(ABC);
    const before = Array.from(parent.querySelectorAll('.item'));
    list.reorder(['a', 'b', 'c']); // même ordre
    const after = Array.from(parent.querySelectorAll('.item'));
    expect(after).toEqual(before); // mêmes nœuds, même ordre
    expect(order(parent)).toEqual(['a', 'b', 'c']);
  });

  it('réordre déjà appliqué par le DOM (simulation Sortable) → idempotent', () => {
    const { parent, list } = mount(ABC);
    // Simule un déplacement DOM externe (Sortable) : on bouge 'c' en tête manuellement
    const itemsContainer = parent.querySelector('.list__items');
    const nodeC = parent.querySelector('[data-uid="c"]');
    itemsContainer.insertBefore(nodeC, itemsContainer.firstChild);
    expect(order(parent)).toEqual(['c', 'a', 'b']);
    // L'état suit (comme onChangeOrder de Links.js)
    list.reorder(['c', 'a', 'b']);
    // La passe trouve le DOM déjà ordonné → pas de double déplacement
    expect(order(parent)).toEqual(['c', 'a', 'b']);
  });
});

describe('[reconciliation] ajout + déplacement dans le même cycle', () => {
  it('ajoute d et réordonne en (d,b,a,c)', () => {
    const { parent, list } = mount(ABC);
    list.addAndReorder({ uid: 'd', label: 'D' }, ['d', 'b', 'a', 'c']);
    expect(order(parent)).toEqual(['d', 'b', 'a', 'c']);
  });
});

describe('[reconciliation] minimisation des déplacements (LIS)', () => {
  it('remonter un seul élément en tête n\'émet qu\'UN seul insertBefore', () => {
    const { list } = mount([
      { uid: 'a', label: 'A' }, { uid: 'b', label: 'B' },
      { uid: 'c', label: 'C' }, { uid: 'd', label: 'D' },
    ]);
    // Pur réordre : aucune création DOM → tous les insertBefore viennent de la passe.
    const spy = vi.spyOn(window.Node.prototype, 'insertBefore');
    list.reorder(['d', 'a', 'b', 'c']); // d remonte : 1 déplacement optimal
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBe(1);
  });

  it('envoyer un seul élément en fin n\'émet qu\'UN seul insertBefore', () => {
    const { list } = mount([
      { uid: 'a', label: 'A' }, { uid: 'b', label: 'B' },
      { uid: 'c', label: 'C' }, { uid: 'd', label: 'D' },
    ]);
    const spy = vi.spyOn(window.Node.prototype, 'insertBefore');
    list.reorder(['b', 'c', 'd', 'a']); // a descend : 1 déplacement optimal
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBe(1);
  });
});

describe('[reconciliation] composants multi-racines', () => {
  // Un composant qui rend PLUSIEURS nœuds racine : la passe doit déplacer tout le bloc
  // ensemble, en préservant l'ordre interne des racines.
  class Multi extends Component {
    constructor(s, e) { super(Object.assign({ uid: '' }, s), e); }
    render() {
      return [
        { div: { 'class': 'm', 'data-uid': this.props.uid + '-1' } },
        { div: { 'class': 'm', 'data-uid': this.props.uid + '-2' } },
      ];
    }
  }
  class MultiList extends Component {
    constructor(s, e) { super(Object.assign({ items: [] }, s), e); }
    reorder(order) {
      const s = this.props;
      s.items = order.map(uid => s.items.find(it => it.uid === uid)).filter(Boolean);
      this.props = s;
    }
    render() {
      const children = this.props.items.map(it => ({
        Component: { key: 'M' + it.uid, id: 'M' + it.uid, function: Multi.bind(null, { uid: it.uid }) },
      }));
      return [{ div: { 'class': 'mlist', children } }];
    }
  }

  it('déplace les racines d\'un composant multi-racines en bloc, ordre interne préservé', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const list = new MultiList({ items: [{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }] }, parent);
    list.reorder(['c', 'a', 'b']);
    const got = Array.from(parent.querySelectorAll('.m')).map(n => n.getAttribute('data-uid'));
    expect(got).toEqual(['c-1', 'c-2', 'a-1', 'a-2', 'b-1', 'b-2']);
  });
});

describe('[reconciliation] robustesse', () => {
  it('ne plante pas avec des clés dupliquées', () => {
    const { parent, list } = mount(ABC);
    expect(() => list.reorder(['a', 'a', 'b', 'c'])).not.toThrow();
    expect(parent.querySelector('.list')).toBeTruthy();
  });

  it('liste à un seul élément : aucun réordre', () => {
    const { parent, list } = mount([{ uid: 'a', label: 'A' }]);
    expect(() => list.reorder(['a'])).not.toThrow();
    expect(order(parent)).toEqual(['a']);
  });
});
