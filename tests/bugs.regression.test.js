/**
 * Tests de RÉGRESSION qui PROUVENT les bugs de la librairie.
 *
 * Sur le code ACTUEL (avant correctifs), ces tests ÉCHOUENT : c'est la preuve
 * empirique que les défauts existent. Une fois les correctifs appliqués, ils
 * doivent tous PASSER. Ils servent donc de filet anti-régression.
 *
 * Chaque `it` référence l'identifiant de finding de l'audit (AUDIT.md).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import CreateElementDOM from '../DOM.js';
import Component from '../BaseApp/Component.js';
import { cloneObject, isNodeList } from '../Helper/Object.js';

function mount(template, states = {}) {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  class Anon extends Component {
    render() {
      return typeof template === 'function' ? template.call(this) : template;
    }
  }
  const instance = new Anon(states, parent);
  return { parent, instance };
}

describe('[event-leak-concat] DOM.js — collecte des écouteurs cassée (concat no-op)', () => {
  it('CreateElementDOM enregistre les écouteurs object-form dans event[]', () => {
    const parent = document.createElement('div');
    const dom = new CreateElementDOM(
      { btn: { button: { click: { listener: () => {}, options: false } } } },
      parent
    );
    // BUG: event[] reste vide car `_this.event.concat(...)` ne mute pas.
    expect(dom.event.length).toBe(1);
  });

  it('removeEvent() retire réellement un écouteur object-form', () => {
    const parent = document.createElement('div');
    let called = 0;
    const dom = new CreateElementDOM(
      { btn: { button: { click: { listener: () => { called++; }, options: false } } } },
      parent
    );
    const btn = parent.querySelector('button');
    btn.click();
    expect(called).toBe(1);

    dom.removeEvent();
    btn.click();
    // BUG: l'écouteur n'a jamais été retiré → called passe à 2.
    expect(called).toBe(1);
  });
});

describe('[event-fn-not-tracked] DOM.js:195 — écouteurs function-form jamais enregistrés', () => {
  it('removeEvent() retire un écouteur passé sous forme de fonction', () => {
    const parent = document.createElement('div');
    let called = 0;
    const dom = new CreateElementDOM(
      { btn: { button: { click: () => { called++; } } } },
      parent
    );
    const btn = parent.querySelector('button');
    btn.click();
    expect(called).toBe(1);

    dom.removeEvent();
    btn.click();
    // BUG: setAttribute('function') n'empile rien dans event[] → non retirable.
    expect(called).toBe(1);
  });
});

describe('[event-children-lost] DOM.js:102 — écouteurs des enfants non remontés', () => {
  it('removeEvent() retire aussi les écouteurs des éléments enfants', () => {
    const parent = document.createElement('div');
    let called = 0;
    const dom = new CreateElementDOM(
      {
        wrap: {
          div: {
            children: [
              { button: { click: { listener: () => { called++; }, options: false } } },
            ],
          },
        },
      },
      parent
    );
    const btn = parent.querySelector('button');
    btn.click();
    expect(called).toBe(1);

    dom.removeEvent();
    btn.click();
    // BUG: children.event n'est jamais concaténé dans le parent.
    expect(called).toBe(1);
  });
});

describe('[no-error-boundary] Component.js — pas de garde autour de render()', () => {
  it('une exception dans render() lors d\'un setProps ne casse pas l\'application', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    class Boom extends Component {
      render() {
        if (this.states.boom) {
          throw new Error('render explose');
        }
        return [{ div: { textContent: 'ok' } }];
      }
    }
    const parent = document.createElement('div');
    const c = new Boom({ boom: false }, parent);

    // BUG: l'exception remonte et casse tout le flux de mise à jour.
    expect(() => { c.props = { boom: true }; }).not.toThrow();
    errSpy.mockRestore();
  });
});

describe('[replace-dollar] DOMModule.setVariable — patterns spéciaux $ dans les valeurs', () => {
  it('une valeur contenant "$&" est insérée littéralement', () => {
    const { parent } = mount([{ p: { textContent: '{{x}}' } }], { x: '$&dollar' });
    // BUG: String.replace interprète $& comme "le motif trouvé" → '{{x}}dollar'.
    expect(parent.querySelector('p').textContent).toBe('$&dollar');
  });
});

describe('[clone-null-crash] Helper/Object.cloneObject — non robuste à null/undefined', () => {
  it('cloneObject(null) ne lève pas d\'exception', () => {
    // BUG: `null.ownerDocument` lève TypeError.
    expect(() => cloneObject(null)).not.toThrow();
  });
  it('cloneObject(undefined) ne lève pas d\'exception', () => {
    expect(() => cloneObject(undefined)).not.toThrow();
  });
});

describe('[isnodelist-null-crash] Helper/Object.isNodeList — non robuste à null/undefined', () => {
  it('isNodeList(null) renvoie false sans lever', () => {
    // BUG: `null.length` lève TypeError.
    expect(() => isNodeList(null)).not.toThrow();
    expect(isNodeList(null)).toBe(false);
  });
  it('isNodeList(undefined) renvoie false sans lever', () => {
    expect(() => isNodeList(undefined)).not.toThrow();
    expect(isNodeList(undefined)).toBe(false);
  });
});

describe('[pkg-main-missing] package.json — point d\'entrée inexistant', () => {
  it('le fichier déclaré dans "main" existe sur le disque', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    // BUG: "main": "index.js" mais index.js n'existe pas.
    expect(existsSync(resolve(pkg.main))).toBe(true);
  });
});
