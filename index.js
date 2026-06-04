/**
 * Point d'entrée public de beekube-dom.
 *
 * Permet `import { Component, BEM, EventFire } from 'beekube-dom'`.
 * Les sous-chemins historiques restent disponibles
 * (ex. `import Component from 'beekube-dom/BaseApp/Component'`).
 */
export { default as Component } from './BaseApp/Component.js';
export { default as DOMModule, getAssignKeyTemplate } from './BaseApp/DOMModule.js';
export { default as CreateElementDOM } from './DOM.js';
export { default as BEM } from './Helper/BEM.js';
export {
  default as HelperEvent,
  EventOn,
  EventOff,
  EventFire,
  eventIsOnSelector,
  defaultEventOptions,
} from './Helper/Event.js';
export { cloneObject, isObject, isNodeList } from './Helper/Object.js';
export { getContentVariable } from './Helper/String.js';
