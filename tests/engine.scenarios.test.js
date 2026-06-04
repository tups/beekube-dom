/**
 * Scénarios "moteur de diff" reproduisant l'usage réel de type example/Links.js :
 * liste dynamique de composants enfants keyés (ajout / suppression / réordonnancement /
 * duplication), classes en tableau, nettoyage à la destruction, et lecture de
 * DOMModule.elements dans les hooks.
 *
 * Objectif : exercer le chemin de mise à jour (compare → updateTemplate →
 * reccursiveUpdateValuePath → updateValueInDOM) là où les crashs se produisent.
 */
import { describe, it, expect, vi } from 'vitest';
import Component from '../BaseApp/Component.js';

let destroyed = [];

class Child extends Component {
  constructor(states, element) {
    states = Object.assign({ label: '', uid: '' }, states);
    super(states, element);
  }
  beforeDestroy() {
    destroyed.push(this.props.uid);
  }
  render() {
    return [{
      div: {
        'class': ['child', 'child--' + this.props.uid],
        'data-uid': this.props.uid,
        children: [
          { span: { textContent: this.props.label } },
        ],
      },
    }];
  }
}

class List extends Component {
  constructor(states, element) {
    states = Object.assign({ items: [] }, states);
    super(states, element);
  }
  add(item) {
    const s = this.props;
    s.items.push(item);
    this.props = s;
  }
  removeAt(i) {
    const s = this.props;
    s.items.splice(i, 1);
    this.props = s;
  }
  reorder(orderUids) {
    const s = this.props;
    s.items = orderUids.map(uid => s.items.find(it => it.uid === uid)).filter(Boolean);
    this.props = s;
  }
  render() {
    const children = this.props.items.map(it => ({
      Component: {
        key: 'Item' + it.uid,
        id: 'Item' + it.uid,
        function: Child.bind(null, { label: it.label, uid: it.uid }),
      },
    }));
    return [{
      div: {
        'class': 'list',
        children: [
          { div: { 'class': 'list__items', children } },
          { input: { type: 'hidden', name: 'data', value: JSON.stringify(this.props.items) } },
        ],
      },
    }];
  }
}

function mountList(items) {
  destroyed = [];
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const list = new List({ items: items.map(i => ({ ...i })) }, parent);
  return { parent, list };
}

const uids = (parent) => Array.from(parent.querySelectorAll('.child')).map(n => n.getAttribute('data-uid'));

describe('[engine] liste de composants enfants — rendu initial', () => {
  it('monte N enfants keyés', () => {
    const { parent } = mountList([{ uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }]);
    expect(uids(parent)).toEqual(['a', 'b']);
    expect(parent.querySelectorAll('.child span')[0].textContent).toBe('A');
  });
});

describe('[engine] ajout d\'un enfant (addLink)', () => {
  it('ajoute un enfant sans planter et reflète le nouvel item', () => {
    const { parent, list } = mountList([{ uid: 'a', label: 'A' }]);
    expect(() => list.add({ uid: 'b', label: 'B' })).not.toThrow();
    expect(uids(parent)).toContain('b');
    expect(uids(parent).length).toBe(2);
  });
});

describe('[engine] suppression d\'un enfant (removeLink)', () => {
  it('retire l\'enfant ciblé sans planter', () => {
    const { parent, list } = mountList([{ uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }]);
    expect(() => list.removeAt(0)).not.toThrow();
    expect(uids(parent)).not.toContain('a');
    expect(uids(parent)).toContain('b');
  });

  it('détruit le composant enfant supprimé (pas de fuite)', () => {
    const { list } = mountList([{ uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }]);
    list.removeAt(0);
    // Le composant enfant retiré doit avoir reçu beforeDestroy.
    expect(destroyed).toContain('a');
  });
});

describe('[engine] réordonnancement (onChangeOrder)', () => {
  // LIMITATION DE CONCEPTION documentée (voir AUDIT.md §Réordonnancement) :
  // getAssignKeyTemplate transforme les enfants keyés en OBJET indexé par clé ;
  // js-struct-compare est insensible à l'ordre des clés → un simple réordonnancement
  // n'émet AUCUNE Difference structurelle. Le DOM n'est donc PAS réordonné par le moteur.
  // C'est pourquoi example/Links.js délègue le déplacement visuel à Sortable.
  it('réordonne l\'état sans planter ; le DOM keyé n\'est pas réordonné (limitation)', () => {
    const { parent, list } = mountList([
      { uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }, { uid: 'c', label: 'C' },
    ]);
    expect(() => list.reorder(['c', 'a', 'b'])).not.toThrow();

    // L'état sérialisé (input caché) reflète bien le nouvel ordre...
    const data = JSON.parse(parent.querySelector('input[name=data]').value);
    expect(data.map(d => d.uid)).toEqual(['c', 'a', 'b']);

    // ...mais les nœuds DOM keyés restent dans l'ordre initial (réconciliation
    // insensible à l'ordre). Le déplacement visuel est à la charge du consommateur.
    expect(uids(parent)).toEqual(['a', 'b', 'c']);
  });
});

describe('[engine] cycles répétés add/remove (stabilité)', () => {
  it('enchaîne plusieurs mutations sans planter ni dupliquer le DOM', () => {
    const { parent, list } = mountList([{ uid: 'a', label: 'A' }]);
    expect(() => {
      list.add({ uid: 'b', label: 'B' });
      list.add({ uid: 'c', label: 'C' });
      list.removeAt(1); // retire b
      list.add({ uid: 'd', label: 'D' });
    }).not.toThrow();
    const got = uids(parent);
    // Pas de doublons d'éléments DOM
    expect(new Set(got).size).toBe(got.length);
    expect(got).toContain('a');
    expect(got).toContain('c');
    expect(got).toContain('d');
    expect(got).not.toContain('b');
  });
});

describe('[engine] DOMModule.elements rafraîchi après mise à jour', () => {
  it('elements[0] pointe vers un nœud encore attaché après update', () => {
    const { list } = mountList([{ uid: 'a', label: 'A' }]);
    list.add({ uid: 'b', label: 'B' });
    const root = list.DOMModule.elements[0];
    expect(root).toBeTruthy();
    expect(root.isConnected).toBe(true);
    expect(root.querySelectorAll('.child').length).toBe(2);
  });
});

describe('[engine] destruction de la liste', () => {
  it('destroy() détruit tous les composants enfants', () => {
    const { list } = mountList([{ uid: 'a', label: 'A' }, { uid: 'b', label: 'B' }]);
    list.destroy();
    expect(destroyed).toEqual(expect.arrayContaining(['a', 'b']));
  });
});

describe('[engine] classes en tableau (toggle)', () => {
  it('met à jour une classe stockée en tableau sans planter', () => {
    class Toggler extends Component {
      constructor(s, e) { super(Object.assign({ on: false }, s), e); }
      flip() { this.props = { on: !this.props.on }; }
      render() {
        const cls = ['box'];
        if (this.props.on) cls.push('box--on');
        return [{ div: { 'class': cls, textContent: 'x' } }];
      }
    }
    const parent = document.createElement('div');
    const t = new Toggler({}, parent);
    expect(() => { t.flip(); }).not.toThrow();
    expect(() => { t.flip(); }).not.toThrow();
    expect(parent.querySelector('div')).toBeTruthy();
  });
});
