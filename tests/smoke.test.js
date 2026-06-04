import { describe, it, expect } from 'vitest';
import CreateElementDOM from '../DOM.js';
import Component from '../BaseApp/Component.js';
import DOMModule from '../BaseApp/DOMModule.js';
import BEM from '../Helper/BEM.js';
import { cloneObject, isObject, isNodeList } from '../Helper/Object.js';
import { getContentVariable } from '../Helper/String.js';
import * as entry from '../index.js';

describe('smoke : chargement des modules sous jsdom', () => {
  it('charge tous les modules de la librairie', () => {
    expect(typeof CreateElementDOM).toBe('function');
    expect(typeof Component).toBe('function');
    expect(typeof DOMModule).toBe('function');
    expect(typeof BEM).toBe('function');
    expect(typeof cloneObject).toBe('function');
    expect(typeof isObject).toBe('function');
    expect(typeof isNodeList).toBe('function');
    expect(typeof getContentVariable).toBe('function');
  });

  it('le point d\'entrée public (index.js) réexporte l\'API', () => {
    expect(typeof entry.Component).toBe('function');
    expect(typeof entry.DOMModule).toBe('function');
    expect(typeof entry.CreateElementDOM).toBe('function');
    expect(typeof entry.BEM).toBe('function');
    expect(typeof entry.getAssignKeyTemplate).toBe('function');
    expect(typeof entry.EventFire).toBe('function');
    expect(typeof entry.eventIsOnSelector).toBe('function');
    expect(typeof entry.cloneObject).toBe('function');
    expect(typeof entry.getContentVariable).toBe('function');
    expect(entry.Component).toBe(Component);
  });

  it('jsdom fournit document/window', () => {
    expect(typeof document).toBe('object');
    expect(typeof window).toBe('object');
    const el = document.createElement('div');
    expect(el.tagName).toBe('DIV');
  });
});
