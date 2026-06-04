import Component from "../BaseApp/Component.js";

function isObject(obj) {
    let type = typeof obj;
    return type === 'object' && !!obj;
}

// Détecte un élément DOM sans référencer un global `window` non garanti (SSR / tests Node).
function isDomElement(o) {
    if (o === null || typeof o !== 'object') return false;
    if (typeof Element !== 'undefined' && o instanceof Element) return true;
    const doc = o.ownerDocument;
    if (doc && doc.defaultView && o instanceof doc.defaultView.Element) return true;
    return false;
}

function cloneObject(src) {
    // Fonctions : retournées telles quelles
    if (typeof src === "function") return src;

    // null / primitives : rien à cloner.
    // Garde indispensable : sans elle, `null.ownerDocument` lève TypeError, ce qui
    // fait planter tout cycle de diff de liste (chemins ADDED/DELETED asymétriques).
    if (src === null || typeof src !== "object") return src;

    // Éléments DOM et composants : on conserve la référence (pas de clone profond)
    if (isDomElement(src)) return src;
    if (src instanceof Component) return src;

    let target = Array.isArray(src) ? [] : {};

    for (let prop in src) {
        if (src.hasOwnProperty(prop)) {
            // if the value is a nested object, recursively copy all it's properties
            if (isObject(src[prop])) {
                target[prop] = cloneObject(src[prop]);
            } else {
                target[prop] = src[prop];
            }
        }
    }

    return target;
}

function isNodeList(el) {
    return el != null
      && typeof el.length == 'number'
      && typeof el.item == 'function'
      && typeof el.nextNode == 'function'
      && typeof el.reset == 'function';
}


export {cloneObject, isObject, isNodeList};
