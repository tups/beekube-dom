/**
 * Tests nominaux : comportements attendus de chaque module (couverture de base
 * pour fiabiliser la librairie et prévenir les régressions).
 */
import { describe, it, expect, vi } from 'vitest';
import CreateElementDOM from '../DOM.js';
import Component from '../BaseApp/Component.js';
import BEM from '../Helper/BEM.js';
import { cloneObject, isObject, isNodeList } from '../Helper/Object.js';
import { getContentVariable } from '../Helper/String.js';
import { EventOn, EventOff, EventFire, eventIsOnSelector } from '../Helper/Event.js';

// ───────────────────────────── DOM.js (CreateElementDOM) ─────────────────────────────
describe('CreateElementDOM', () => {
  it('crée un élément avec textContent et l\'insère dans le parent', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ p: { p: { textContent: 'Bonjour' } } }, parent);
    expect(parent.querySelector('p').textContent).toBe('Bonjour');
  });

  it('applique les attributs simples', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ i: { input: { type: 'text', id: 'champ', 'data-x': '42' } } }, parent);
    const input = parent.querySelector('input');
    expect(input.getAttribute('type')).toBe('text');
    expect(input.id).toBe('champ');
    expect(input.getAttribute('data-x')).toBe('42');
  });

  it('gère class en chaîne (plusieurs classes)', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ d: { div: { class: 'a b c' } } }, parent);
    expect([...parent.querySelector('div').classList]).toEqual(['a', 'b', 'c']);
  });

  it('gère class en tableau', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ d: { div: { class: ['x', 'y'] } } }, parent);
    expect([...parent.querySelector('div').classList]).toEqual(['x', 'y']);
  });

  it('crée des enfants imbriqués', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({
      d: { div: { children: [{ span: { textContent: 'S' } }, { b: { textContent: 'B' } }] } },
    }, parent);
    expect(parent.querySelector('div span').textContent).toBe('S');
    expect(parent.querySelector('div b').textContent).toBe('B');
  });

  it('résout une fonction passée en textContent', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ p: { p: { textContent: () => 'dynamique' } } }, parent);
    expect(parent.querySelector('p').textContent).toBe('dynamique');
  });

  it('crée un élément SVG dans le bon namespace', () => {
    const parent = document.createElement('div');
    new CreateElementDOM({ s: { svg: { typeElement: 'svg', children: [{ rect: {} }] } } }, parent);
    const svg = parent.querySelector('svg');
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });

  it('insère à un index donné (insertBefore)', () => {
    const parent = document.createElement('div');
    parent.appendChild(document.createElement('hr'));
    new CreateElementDOM({ d: { div: { id: 'inserted' } } }, parent, null, 0);
    expect(parent.children[0].id).toBe('inserted');
    expect(parent.children[1].tagName).toBe('HR');
  });

  it('expose les écouteurs object-form dans event[] et removeEvent les retire', () => {
    const parent = document.createElement('div');
    let n = 0;
    const dom = new CreateElementDOM(
      { b: { button: { click: { listener: () => { n++; }, options: false } } } },
      parent,
    );
    expect(dom.event.length).toBe(1);
    parent.querySelector('button').click();
    dom.removeEvent();
    parent.querySelector('button').click();
    expect(n).toBe(1);
  });
});

// ───────────────────────────── Helper/BEM ─────────────────────────────
describe('BEM', () => {
  const b = new BEM('card');
  it('getBlock / getElement / getModifier', () => {
    expect(b.getBlock()).toBe('card');
    expect(b.getElement('title')).toBe('card__title');
    expect(b.getModifier('active')).toBe('card--active');
    expect(b.getModifier('big', 'title')).toBe('card__title--big');
  });
  it('selecteurs CSS', () => {
    expect(b.selector.getBlock()).toBe('.card');
    expect(b.selector.getElement('title')).toBe('.card__title');
  });
  it('renvoie une chaîne vide pour un élément/modifier absent', () => {
    expect(b.getElement(null)).toBe('');
    expect(b.getModifier(null)).toBe('');
  });
});

// ───────────────────────────── Helper/String ─────────────────────────────
describe('getContentVariable', () => {
  it('retourne la valeur telle quelle', () => {
    expect(getContentVariable('texte')).toBe('texte');
    expect(getContentVariable(7)).toBe(7);
  });
  it('exécute une fonction', () => {
    expect(getContentVariable(() => 'exec')).toBe('exec');
  });
});

// ───────────────────────────── Helper/Object ─────────────────────────────
describe('Object helpers', () => {
  it('isObject', () => {
    expect(isObject({})).toBe(true);
    expect(isObject([])).toBe(true);
    expect(isObject(null)).toBe(false);
    expect(isObject(42)).toBe(false);
  });

  it('cloneObject : clone profond indépendant', () => {
    const src = { a: 1, nested: { b: 2 }, arr: [1, 2] };
    const copy = cloneObject(src);
    copy.nested.b = 99;
    copy.arr.push(3);
    expect(src.nested.b).toBe(2);
    expect(src.arr).toEqual([1, 2]);
    expect(copy.nested.b).toBe(99);
  });

  it('cloneObject : conserve la référence des éléments DOM', () => {
    const node = document.createElement('div');
    const copy = cloneObject({ el: node });
    expect(copy.el).toBe(node);
  });

  it('cloneObject : retourne les fonctions telles quelles', () => {
    const fn = () => {};
    expect(cloneObject(fn)).toBe(fn);
  });

  it('isNodeList : false pour tableau et valeurs nulles', () => {
    expect(isNodeList([])).toBe(false);
    expect(isNodeList(null)).toBe(false);
    expect(isNodeList(undefined)).toBe(false);
  });
});

// ───────────────────────────── Helper/Event ─────────────────────────────
describe('Event helpers', () => {
  it('EventFire déclenche un événement sur un élément', () => {
    const el = document.createElement('input');
    const fn = vi.fn();
    el.addEventListener('change', fn);
    EventFire(el, 'change');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('EventFire accepte un tableau d\'éléments', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    const fn = vi.fn();
    a.addEventListener('click', fn);
    b.addEventListener('click', fn);
    EventFire([a, b], 'click');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('EventOn / EventOff ajoutent puis retirent un écouteur', () => {
    const el = document.createElement('button');
    const fn = vi.fn();
    EventOn({ element: el, type: 'click', listener: fn });
    el.click();
    EventOff({ element: el, type: 'click', listener: fn });
    el.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('EventOn applique l\'écouteur à une NodeList', () => {
    const root = document.createElement('div');
    root.appendChild(document.createElement('span'));
    root.appendChild(document.createElement('span'));
    document.body.appendChild(root);
    const list = root.querySelectorAll('span');
    const fn = vi.fn();
    EventOn({ element: list, type: 'click', listener: fn });
    list.forEach(s => s.click());
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('eventIsOnSelector : cible directe, ancêtre, et faux sinon', () => {
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    const inner = document.createElement('span');
    wrap.appendChild(inner);
    expect(eventIsOnSelector({ target: wrap }, '.wrap')).toBe(wrap);
    expect(eventIsOnSelector({ target: inner }, '.wrap')).toBe(wrap);
    expect(eventIsOnSelector({ target: inner }, '.absent')).toBe(false);
    expect(eventIsOnSelector({ target: null }, '.wrap')).toBe(false);
  });
});

// ───────────────────────────── Component + templating ─────────────────────────────
describe('Component : cycle de vie et templating', () => {
  it('appelle les hooks de montage dans l\'ordre', () => {
    const calls = [];
    class C extends Component {
      beforeMount() { calls.push('beforeMount'); }
      afterMount() { calls.push('afterMount'); }
      render() { return [{ div: { textContent: 'x' } }]; }
    }
    new C({}, document.createElement('div'));
    expect(calls).toEqual(['beforeMount', 'afterMount']);
  });

  it('substitue {{var}} au montage', () => {
    class C extends Component {
      render() { return [{ p: { textContent: 'Bonjour {{name}}' } }]; }
    }
    const parent = document.createElement('div');
    new C({ name: 'Damien' }, parent);
    expect(parent.querySelector('p').textContent).toBe('Bonjour Damien');
  });

  it('exécute une variable fonction et gère null → \'\'', () => {
    class C extends Component {
      render() { return [{ p: { textContent: '{{a}}-{{b}}' } }]; }
    }
    const parent = document.createElement('div');
    new C({ a: () => 'fn', b: null }, parent);
    expect(parent.querySelector('p').textContent).toBe('fn-');
  });

  it('met à jour le textContent via setProps + appelle beforeRender/afterRender', () => {
    const calls = [];
    class C extends Component {
      beforeRender() { calls.push('before'); }
      afterRender() { calls.push('after'); }
      render() { return [{ p: { textContent: 'V={{v}}' } }]; }
    }
    const parent = document.createElement('div');
    const c = new C({ v: '1' }, parent);
    expect(parent.querySelector('p').textContent).toBe('V=1');
    c.props = { v: '2' };
    expect(parent.querySelector('p').textContent).toBe('V=2');
    expect(calls).toEqual(['before', 'after']);
  });

  it('props (getter) renvoie une copie superficielle', () => {
    class C extends Component { render() { return [{ div: {} }]; } }
    const c = new C({ x: 1 }, document.createElement('div'));
    const p = c.props;
    p.x = 999;
    expect(c.props.x).toBe(1);
  });
});
