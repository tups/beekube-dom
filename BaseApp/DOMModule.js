import CreateElementDOM from '../DOM.js';
import {cloneObject} from '../Helper/Object.js';
import {getContentVariable} from "../Helper/String.js";
import {Difference} from "js-struct-compare";
import Component from "./Component.js";

/**
 * Permet de générer du DOM HTML à partir d'une template JSON
 * Les événements sont pris également en compte et appliquer
 * Le paramètre parent indique dans quel élement du DOM, il sera insérer
 *
 * Les Variables sont une simple JSON (nom, valeur), exemple : {"name": "Damien"}
 *
 * Voici un exemple de template :
 * [{
        'p': {
            'textContent': 'Bonjour {{name}}'
        },
    }, {
        'div': {
            'children': [
                {
                    "label": {
                        "textContent": "Nom"
                    },
                    "input": {
                        "type": "text",
                        "value": "{{name}}",
                        "change": {
                            'listener': this.onChange,
                            'useCapture': false
                        },
                        "keyup": this.onChange
                    }
                }
            ]
        }
        }]
 */
function DOMModule(parentNode, template, variables) {

  let parentNodeOption = Object.assign({
    parentNode: null,
    index: null
  }, parentNode);

  this.template = template;
  this.parentNode = parentNodeOption.parentNode;
  this.nodeIndex = parentNodeOption.index;
  this.variables = variables;
  this.DOMElement = null;
  this.elements = [];

  this.getTemplateVariables();
  this.render();
}

DOMModule.prototype.getTemplateVariables = function () {
  this._variableRender = getVariableInJSONTemplate(this.template);
};

const regexVariable = /\{\{(.*?)\}\}/gm;

function getVariableInJSONTemplate(json) {
  var JSONVariable = {};

  for (let dataKey in json) {
    if (json.hasOwnProperty(dataKey)) {
      let jsonData = json[dataKey];
      switch (typeof jsonData) {
        case 'object':
          JSONVariable[dataKey] = getVariableInJSONTemplate(jsonData);
          break;
        case 'function':
          JSONVariable[dataKey] = jsonData;
          break;
        case 'string':
          let m;
          while ((m = regexVariable.exec(jsonData)) !== null) {
            // This is necessary to avoid infinite loops with zero-width matches
            if (m.index === regexVariable.lastIndex) {
              regexVariable.lastIndex++;
            }

            if (!JSONVariable.hasOwnProperty(dataKey)) {
              JSONVariable[dataKey] = [];
            }

            JSONVariable[dataKey].push(m[1]);
          }

          break;
        default:
          break;
      }
    }
  }

  return JSONVariable;
}


function getAssignKeyTemplate(json, setKey = true) {
  var template = {};

  for (let dataKey in json) {
    if (json.hasOwnProperty(dataKey)) {
      let jsonData = json[dataKey];
      switch (typeof jsonData) {
        case 'object':
          if (setKey) {
            for (let elementType in jsonData) {
              let element = jsonData[elementType];
              const newKey = element.hasOwnProperty('key') ? element.key : `${elementType}-${dataKey}`;
              template[newKey] = {};
              template[newKey][elementType] = element;
              template[newKey] = getAssignKeyTemplate(template[newKey], false);
            }
          } else {
            switch (dataKey) {
              case 'class':
                template[dataKey] = jsonData;
                break;
              default:
                template[dataKey] = getAssignKeyTemplate(jsonData, dataKey === 'children');
                break;
            }

          }

          break;
        default:
          template[dataKey] = jsonData;
          break;
      }
    }
  }

  return template;
}

function assignVariableTemplate(context) {
  return recursiveAssignVariables(context.template, context._variableRender, context, context.DOMElement, null);
}


function recursiveAssignVariables(templateCurrent, templateRenderCurrent, context, DOMElementCurrent, elementParent = null) {

  let newTemplateArray = {};
  let DOMElement = DOMElementCurrent === null ? null : cloneObject(DOMElementCurrent);
  let template = cloneObject(templateCurrent);
  let templateRender = cloneObject(templateRenderCurrent);

  // On boucle sur la template JSON
  for (let elementIndex in templateRender) {
    if (templateRender.hasOwnProperty(elementIndex) && template.hasOwnProperty(elementIndex)) {
      // let newTemplate = JSON.parse(JSON.stringify(template[elementIndex]));

      let newTemplate = cloneObject(template[elementIndex]);
      newTemplateArray[elementIndex] = newTemplate;

      // Dans le cas d'un composant, on transmet le parent, et les propriétés

      if (typeof newTemplate === "function") {
        let element = null;
        if (elementParent === null) {
          if (DOMElement !== null) {
            element = DOMElement.DOM[elementIndex];
          } else {
            element = null;
          }
        } else {
          element = elementParent[elementIndex];
        }
        setVariableOnComponent(
          element,
          context
        )
      }

      // On boucle sur les élements DOM
      for (let elementName in templateRender[elementIndex]) {
        if (templateRender[elementIndex].hasOwnProperty(elementName)) {
          // On cherche l'element du DOM existant dans la page
          // Dans le cas contraire on met null sur element
          let element = null;
          if (elementParent === null) {
            if (DOMElement !== null) {
              element = DOMElement.DOM[elementIndex][elementName];
            } else {
              element = null;
            }
          } else {
            switch (true) {
              case elementParent[elementIndex] === undefined:
                // Désynchronisation template / mapping DOM : on n'écrase pas le DOM,
                // setVariable retombera en mode string. À investiguer si ce warn apparaît.
                console.warn('DOMModule: élément "' + elementIndex + '" absent du mapping DOM', elementParent);
                element = null;
                break;
              case elementName === "Component":
                element = elementParent[elementIndex];
                break;
              default:
                element = elementParent[elementIndex][elementName];
                break;
            }
          }


          let JSONElement = templateRender[elementIndex][elementName];
          let JSONElementTemplate = newTemplateArray[elementIndex][elementName];

          // On boucle sur les attributs de l'élément du DOM
          for (let attributeRender in JSONElement) {
            if (JSONElement.hasOwnProperty(attributeRender)) {
              let variableNames = JSONElement[attributeRender];
              let attributeTemplate = JSONElementTemplate[attributeRender];
              switch (attributeRender) {
                // On boucle sur les enfants pour créer aussi les variables
                case 'children':
                  newTemplateArray[elementIndex][elementName][attributeRender] = recursiveAssignVariables(
                    attributeTemplate,
                    variableNames,
                    context,
                    !!element && element.hasOwnProperty('DOM') ? element : null,
                    !element ? null : element.children,
                  );
                  break;
                default:
                  newTemplateArray[elementIndex][elementName][attributeRender] = setVariable(
                    element && element.hasOwnProperty('DOM') ? element.DOM : element,
                    attributeRender,
                    attributeTemplate,
                    variableNames,
                    context);
                  break;
              }
            }
          }
        }
      }
    }
  }

  return newTemplateArray;
}

const SET_VARIABLE_STRING = 1;
const SET_VARIABLE_DOM = 2;

/**
 * Transmettre les propriétés au Composent enfant
 * @param _component
 * @param _context
 */
function setVariableOnComponent(_component, _context) {
  // passe maintenant par autre part

}

/**
 * Changement proprement les variables
 * Si le DOM existe, seulement changer la valeur nécessaire pour éviter de reconstruire le DOM
 * @param element
 * @param attributeName
 * @param attributeValue
 * @param variablesName
 * @param context
 * @returns {*}
 */
function setVariable(element, attributeName, attributeValue, variablesName, context) {
  let type = element === null ? SET_VARIABLE_STRING : SET_VARIABLE_DOM;
  let value = attributeValue;

  if (!Array.isArray(variablesName)) {
    if(typeof attributeValue === "function" && attributeName === "function") {
      setVariableOnComponent(
        attributeValue,
        element
      )
    }
    return attributeValue;
  };

  variablesName.forEach(function (nameVariable) {
    if (context.variables.hasOwnProperty(nameVariable)) {
      let variableValue = '';
      // On vérifie si la valeur est une function
      // Si oui, on l'execute
      switch (typeof context.variables[nameVariable]) {
        case 'function':
          variableValue = context.variables[nameVariable]();
          break;
        default:
          variableValue = context.variables[nameVariable];
          break;
      }

      // Sécurité pour les valeurs null, car le remplace parse le null en string
      variableValue = variableValue === null ? '' : variableValue;

      // split/join : remplace TOUTES les occurrences et n'interprète PAS les motifs
      // spéciaux de String.replace ($&, $1, ...) qui pourraient être présents dans la valeur.
      value = value.split('{{' + nameVariable + '}}').join(String(variableValue));
    }
  });
  if (type === SET_VARIABLE_DOM) {
    switch (attributeName) {
      case 'textContent':
        element.textContent = getContentVariable(value);
        break;
      case 'value':
        element.value = getContentVariable(value);
        break;
      case 'function':
        break;
      default:
        // Note : `value`/`checked` ont leurs cas dédiés plus haut. L'ancienne condition
        // `typeof element.hasAttribute(...) === 'string'` était toujours fausse (branche morte).
        element.setAttribute(attributeName, value);
        break;
    }
  }

  return value;
}


function getFirstLevelDOMElements(render) {
  if (!render || !render.DOMElement || !render.DOMElement.DOM) {
    return [];
  }
  const firstLevelKeys = Object.keys(render.DOMElement.DOM);

  return firstLevelKeys.map(key => {
    const element = render.DOMElement.DOM[key];
    if (!element || typeof element !== 'object') {
      return null;
    }
    // Composant de premier niveau : on expose son premier nœud DOM si disponible.
    if (element instanceof Component) {
      const els = element.DOMModule && element.DOMModule.elements;
      return els && els.length ? els[0] : null;
    }
    const tagName = Object.keys(element)[0];
    const tagNode = tagName ? element[tagName] : null;
    return tagNode && tagNode.DOM ? tagNode.DOM : null;
  }).filter(Boolean);
}


/**
 * Rendu de la template
 * @param context
 * @param templateCompare {'compare': Difference[], template: {}}
 */
DOMModule.prototype.render = function (context = null, templateCompare = null) {
  context = context === null ? this : context;
  if (templateCompare !== null) {
    if (templateCompare.hasOwnProperty('compare') && templateCompare.hasOwnProperty('template')) {
      context = updateTemplate(context, templateCompare.compare, templateCompare.template);
      this.getTemplateVariables(); // Mise à jour des données sur les variables
    }
  }

  let templateWithVariables = assignVariableTemplate(context);
  if (context.DOMElement === null) {
    context.DOMElement = new CreateElementDOM(templateWithVariables, context.parentNode, null, context.nodeIndex);
  }

  // Passe de réconciliation keyée : un pur réordonnancement d'une liste keyée n'émet
  // aucune Difference (js-struct-compare est insensible à l'ordre des clés). Cette passe
  // additive réaligne donc l'ordre du DOM sur l'ordre VOULU du template, uniquement via
  // insertBefore sur des nœuds existants (préserve l'état natif), de façon idempotente.
  // L'ordre voulu vient du template fourni au render (templateCompare.template) car, faute
  // de Difference, context.template n'est PAS mis à jour lors d'un réordre.
  if (context.DOMElement && context.DOMElement.DOM) {
    const desiredTemplate = (templateCompare && templateCompare.template)
      ? templateCompare.template
      : context.template;
    reconcileKeyedOrder(desiredTemplate, context.DOMElement.DOM);
  }

  // Toujours rafraîchir la liste des nœuds racine : auparavant figée au premier rendu,
  // elle devenait périmée après chaque mise à jour (cause de crashs dans afterRender/afterMount).
  context.elements = getFirstLevelDOMElements(context);
};

/**
 * Réconciliation keyée : réordonne le DOM pour coller à l'ordre des clés du template.
 * Parcourt récursivement les groupes d'enfants keyés et n'émet que des insertBefore sur
 * des nœuds existants. Ne crée ni ne supprime rien (le diff s'en charge déjà). Idempotente.
 * @param templateGroup objet keyé { cle: { tag: {...children} } | { Component: {...} } }
 * @param domGroup map DOM keyée correspondante (context.DOMElement.DOM)
 */
function reconcileKeyedOrder(templateGroup, domGroup) {
  if (!templateGroup || !domGroup || typeof templateGroup !== 'object') {
    return;
  }
  // 1. Réordonner les frères de CE groupe selon l'ordre du template
  reorderKeyedGroup(templateGroup, domGroup);
  // 2. Descendre récursivement dans les sous-groupes 'children'
  for (const key in templateGroup) {
    if (!templateGroup.hasOwnProperty(key)) continue;
    const childTemplate = getTemplateChildren(templateGroup[key]);
    const childDom = getDomChildren(domGroup[key]);
    if (childTemplate && childDom) {
      reconcileKeyedOrder(childTemplate, childDom);
    }
  }
}

/** Récupère le sous-objet keyé `children` d'une entrée de template (forme élément). */
function getTemplateChildren(templateEntry) {
  if (!templateEntry || typeof templateEntry !== 'object') return null;
  for (const tag in templateEntry) {
    if (!templateEntry.hasOwnProperty(tag)) continue;
    const node = templateEntry[tag];
    if (node && typeof node === 'object' && node.children && typeof node.children === 'object') {
      return node.children;
    }
  }
  return null;
}

/** Récupère la sous-map DOM `children` d'une entrée de la map DOM (forme élément). */
function getDomChildren(domEntry) {
  if (!domEntry || typeof domEntry !== 'object' || domEntry instanceof Component) {
    return null;
  }
  const tag = Object.keys(domEntry)[0];
  const node = tag ? domEntry[tag] : null;
  return node && node.children && typeof node.children === 'object' ? node.children : null;
}

/**
 * Résout une entrée de la map DOM en son/ses nœud(s) DOM réel(s).
 * Gère les 3 formes : Component (multi-racines), élément { tag: { DOM } }, et le
 * wrapper CreateElementDOM (créé lors d'un ajout via le diff).
 * @returns {Element[]|null}
 */
function resolveKeyNodes(domEntry) {
  if (domEntry == null || typeof domEntry !== 'object') return null;

  if (domEntry instanceof Component) {
    const els = domEntry.DOMModule && domEntry.DOMModule.elements;
    return els && els.length ? els.filter(Boolean) : null;
  }

  if (domEntry instanceof CreateElementDOM) {
    let nodes = [];
    for (const k in domEntry.DOM) {
      const sub = resolveKeyNodes(domEntry.DOM[k]);
      if (sub) nodes = nodes.concat(sub);
    }
    return nodes.length ? nodes : null;
  }

  const tag = Object.keys(domEntry)[0];
  const node = tag ? domEntry[tag] : null;
  return node && node.DOM ? [node.DOM] : null;
}

/**
 * Réordonne les nœuds d'un groupe keyé pour coller à l'ordre des clés du template.
 * N'émet que des insertBefore, et MINIMISE le nombre de déplacements via la plus longue
 * sous-suite croissante (LIS) : les nœuds déjà dans le bon ordre relatif ne bougent pas.
 * Idempotent (DOM déjà ordonné ⇒ 0 déplacement).
 */
function reorderKeyedGroup(templateGroup, domGroup) {
  // L'ordre voulu est l'ordre d'énumération des clés du template (= ordre d'insertion).
  // LIMITATION : pour des clés ENTIÈRES ("0","1",…) JS énumère en ordre numérique croissant,
  // pas en ordre d'insertion → l'ordre voulu serait faux. Utiliser des clés `key` explicites
  // NON numériques (ex. "Item"+uid), comme le fait l'usage réel. Voir RESEARCH-keyed-reconciliation.md.
  const desired = [];
  const blocks = {};
  for (const key in templateGroup) {
    if (!templateGroup.hasOwnProperty(key)) continue;
    if (domGroup[key] == null) continue;
    const nodes = resolveKeyNodes(domGroup[key]);
    if (nodes && nodes.length) {
      desired.push(key);
      blocks[key] = nodes;
    }
  }
  if (desired.length < 2) return;

  const parent = blocks[desired[0]][0].parentNode;
  if (!parent) return;

  // Ne garder que les blocs dont le premier nœud est bien un enfant direct du parent commun.
  const keys = desired.filter(k => blocks[k][0].parentNode === parent);
  if (keys.length < 2) return;

  // Ordre DOM courant : position de chaque clé (par son premier nœud) parmi les enfants du parent.
  const posByKey = new Map();
  const firstNodeToKey = new Map();
  for (const k of keys) firstNodeToKey.set(blocks[k][0], k);
  let idx = 0;
  for (let n = parent.firstChild; n; n = n.nextSibling) {
    const k = firstNodeToKey.get(n);
    if (k !== undefined) posByKey.set(k, idx++);
  }

  // seq[i] = position DOM courante de la i-ème clé VOULUE (permutation de 0..n-1).
  const seq = keys.map(k => posByKey.get(k));

  // LIS sur seq : indices (dans `keys`) des blocs déjà en ordre relatif → on ne les déplace PAS.
  const keepIdx = longestIncreasingSubsequenceIndices(seq);
  let j = keepIdx.length - 1;

  // Parcours arrière : l'ancre est le premier nœud du bloc suivant (déjà placé).
  for (let i = keys.length - 1; i >= 0; i--) {
    const anchor = (i + 1 < keys.length) ? blocks[keys[i + 1]][0] : null;
    if (j >= 0 && i === keepIdx[j]) {
      j--; // dans la LIS : reste en place
      continue;
    }
    const block = blocks[keys[i]];
    // Itération AVANT : avec une ancre fixe, insérer dans l'ordre préserve l'ordre interne
    // du bloc (cas des composants multi-racines).
    for (let b = 0; b < block.length; b++) {
      const node = block[b];
      if (node.parentNode !== parent) continue;
      parent.insertBefore(node, anchor);
    }
  }
}

/**
 * Indices de la plus longue sous-suite strictement croissante de `arr` (O(n log n)).
 * `arr` est une permutation d'entiers distincts. Renvoie les indices (dans `arr`), croissants.
 */
function longestIncreasingSubsequenceIndices(arr) {
  const n = arr.length;
  const predecessor = new Array(n).fill(-1);
  const tails = []; // tails[k] = index dans arr du plus petit "tail" d'une sous-suite de longueur k+1
  for (let i = 0; i < n; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[tails[mid]] < arr[i]) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (lo > 0) predecessor[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const result = [];
  let k = tails.length ? tails[tails.length - 1] : -1;
  while (k >= 0) {
    result.push(k);
    k = predecessor[k];
  }
  result.reverse();
  return result;
}


function filterDeleted(value) {
  return value.get_type() === Difference.TYPE_DELETED;
}

function filterOther(value) {
  return value.get_type() !== Difference.TYPE_DELETED;
}

/**
 *
 * @param context
 * @param differenceList Difference[]
 * @param template object
 */
function updateTemplate(context, differenceList, template) {

  let deleted = differenceList.filter(filterDeleted);
  let others = differenceList.filter(filterOther);

  let list = [...deleted, ...others];

  for (let diff in list) {
    if (list.hasOwnProperty(diff) && list[diff] instanceof Difference) {
      context = editTemplate(context, list[diff], template);
    }
  }

  return context;
}

/**
 *
 * @param context
 * @param diff
 * @param template
 */
function editTemplate(context, diff, template) {
  return updateValue(context, diff.get_path(), diff.get_right_value(), diff.get_left_value(), diff.get_type(), template);
}

const TYPE_NODELIST = 1;
const TYPE_ELEMENT = 2;
const TYPE_ATTRIBUTE = 3;
const TYPE_ATTRIBUTE_LIST = 4;
const TYPE_COMPONENT = 5;

/**
 *
 * @param type
 * @param key
 * @returns {number}
 */
function incrementType(type, key) {
  switch (type) {
    case TYPE_NODELIST:
      if (key === 'Component') {
        return TYPE_COMPONENT;
      } else {
        return TYPE_ELEMENT
      }
    case TYPE_ELEMENT:
      if (key === 'Component') {
        return TYPE_COMPONENT;
      } else {
        return TYPE_ATTRIBUTE
      }
    case TYPE_ATTRIBUTE:
      if (key === 'children') {
        return TYPE_NODELIST;
      }

      if (key === 'class') {
        return TYPE_ATTRIBUTE_LIST;
      }

      return TYPE_ATTRIBUTE;

    case TYPE_ATTRIBUTE_LIST:
      return TYPE_ATTRIBUTE_LIST;
    case TYPE_COMPONENT:
      return TYPE_COMPONENT;
  }
  return TYPE_NODELIST;
}

function deleteChildElement(name, element) {

  switch (true) {
    // Composant
    case element instanceof Component:
      element.destroy();
      break;
    // Create DOM Element
    case element instanceof CreateElementDOM:
      if (element.hasOwnProperty('DOM')) {
        for (const indexChild in element.DOM) {
          const child = element.DOM[indexChild];
          if (child instanceof Component) {
            child.destroy();
          } else {
            for (let elementName in child) {
              if (child.hasOwnProperty(elementName) && child[elementName].hasOwnProperty('DOM')) {
                child[elementName].DOM.remove();
              }
            }
          }
        }
      }
      break;

    // DOM
    case !element.hasOwnProperty('DOM'):
      for (let elementName in element) {
        if (element.hasOwnProperty(elementName)) {
          if (element[elementName].hasOwnProperty('DOM') && element[elementName].DOM instanceof Element) {
            element[elementName].DOM.remove();
          }
        }
      }
      break;
    // String
    case typeof name === "string":
      if (element.DOM.hasOwnProperty(name)) {
        deleteChildElement(name, element.DOM[name]);
      } else {
        element.DOM.remove();
      }


      break;
    default:
      element['children'][name].DOM.remove();
      break;
  }

}

/**
 * Normalise une valeur de classe (string "a b", tableau ["a","b"], undefined/null)
 * en une liste de jetons exploitable par classList. Évite `undefined.split`/`array.split`.
 * @param v
 * @returns {string[]}
 */
function toClassTokens(v) {
  if (Array.isArray(v)) {
    return v.filter(Boolean);
  }
  if (typeof v === 'string') {
    return v.split(' ').filter(Boolean);
  }
  return [];
}

function updateValueInDOM(oldValue, value, typeDiff, name, typeIndex, element, parentElement, lastPathCurrentRight) {
  let elementDOM = !!element && element.hasOwnProperty('DOM') ? element.DOM : parentElement;

  let thisElement;
  switch (true) {
    case !!element && element.hasOwnProperty(name):
      thisElement = element[name];
      break;
    case !!element && elementDOM.hasOwnProperty(name):
      thisElement = elementDOM[name];
      break;
    default:
      thisElement = element;
      break;
  }


  const REMOVE_OLD = typeDiff === Difference.TYPE_DELETED || typeDiff === Difference.TYPE_CHANGED;
  const ADD_NEW = typeDiff === Difference.TYPE_ADDED || typeDiff === Difference.TYPE_CHANGED;

  switch (typeIndex) {
    case TYPE_NODELIST:
      if (REMOVE_OLD) {

        for (const indexChild in element[name]) {
          const child = element[name][indexChild];
          // Suppression Ancienne éléments
          if (child instanceof CreateElementDOM) {
            child.destroy();
          } else if (child.hasOwnProperty('DOM')) {
            child.DOM.remove();
          } else {
            // Format map {tag: {DOM, children}} (sémantique du render initial)
            deleteChildElement(indexChild, child);
          }
        }
        element[name] = [];

      }

      // Création du nouvelle élément
      // On stocke la map keyée (.DOM) pour rester cohérent avec le render initial
      // (cf. CreateElementDOM : thisDOM[typeElementKey]['children'] = children.DOM)
      if (ADD_NEW) {
        element[name] = new CreateElementDOM(value, elementDOM).DOM;
      }

      break;

    case TYPE_ELEMENT:
      // Suppression de l'ancien élément

      if (REMOVE_OLD) {
        // Suppression Ancienne éléments
        deleteChildElement(name, thisElement);
        delete element[name];
      }

      // Création du nouvelle élément
      if (ADD_NEW) {
        let DOMJSON = {};
        DOMJSON[name] = value;
        const newElement = new CreateElementDOM(DOMJSON, elementDOM);
        element[name] = newElement.DOM[name];
      }

      break;
    case TYPE_COMPONENT:

      if(name === 'states') {
        if(element.hasOwnProperty('DOM')) {
          elementDOM.setProps(value);
        } else {
          element.setProps(value);
        }

      } else {
        if (REMOVE_OLD) {
          deleteChildElement(name, thisElement);
          delete element[name];
        }
        // Création du nouvelle élément
        if (ADD_NEW) {
          let component = null;

          if (lastPathCurrentRight.hasOwnProperty(name)) {
            component = lastPathCurrentRight[name];
          }
          let DOMJSON = {};
          DOMJSON[name] = component;
          element[name] = new CreateElementDOM(DOMJSON, elementDOM, null, name);
        }
      }


      break;
    case TYPE_ATTRIBUTE:
      switch (name) {
        case 'children':
          break;
        default:
          switch (name) {
            case 'class': {
              const removeTokens = toClassTokens(oldValue);
              const addTokens = toClassTokens(value);
              if (REMOVE_OLD && removeTokens.length) {
                elementDOM.classList.remove(...removeTokens);
              }
              if (ADD_NEW && addTokens.length) {
                elementDOM.classList.add(...addTokens);
              }
              break;
            }
            case 'textContent':
              if (REMOVE_OLD) {
                elementDOM.textContent = '';
              }
              if (ADD_NEW) {
                elementDOM.textContent = value;
              }
              break;
            case 'innerHTML':
              if (REMOVE_OLD) {
                elementDOM.innerHTML = '';
              }
              if (ADD_NEW) {
                elementDOM.innerHTML = value;
              }
              break;
            default:
              if (REMOVE_OLD) {
                elementDOM.removeAttribute(name);
              }
              if (ADD_NEW) {
                elementDOM.setAttribute(name, value);
              }
              break;
          }
          break;
      }
      break;
    case TYPE_ATTRIBUTE_LIST:
      switch (name) {
        case 'class': {
          const removeTokens = toClassTokens(oldValue);
          const addTokens = toClassTokens(value);
          if (REMOVE_OLD && removeTokens.length) {
            elementDOM.classList.remove(...removeTokens);
          }
          if (ADD_NEW && addTokens.length) {
            elementDOM.classList.add(...addTokens);
          }
          break;
        }
        default:
          break;
      }
      break;
  }

  return element;
}


function recursiveUpdateValuePath(contextTemplate, template, currentDOM, paths, right_value, left_value, typeIndex, typeDiff, parentElement = null, lastKey = null) {

  let last = paths.length === 1;
  const currentPath = paths.slice();
  const keypath = currentPath.shift();

  switch (true) {
    case keypath === 'class':
    case typeIndex === TYPE_COMPONENT && contextTemplate.hasOwnProperty('states'):
      last = true;
      break;
  }
  let DOM = cloneObject(currentDOM);

  let currentContextTemplate = cloneObject(contextTemplate);
  let currentTemplate = cloneObject(template);
  const currentParentElement = DOM.hasOwnProperty('DOM') ? DOM.DOM : parentElement;


  const keyTypeElement = currentTemplate[keypath] !== "undefined" && typeof currentTemplate[keypath] === "object" && currentTemplate[keypath].hasOwnProperty('Component') ? 'Component' : keypath;
  typeIndex = incrementType(typeIndex, keyTypeElement);


  // L'élement n'existe pas encore dans la template
  if (currentContextTemplate[keypath] === undefined && currentTemplate[keypath] === undefined) {
    if (typeDiff === Difference.TYPE_DELETED) {
      return {
        DOM,
        'contextTemplate': currentContextTemplate,
        'template': currentTemplate
      };
    } else {
      right_value = keypath === 'children' ? getAssignKeyTemplate([right_value], true) : right_value;
      DOM = updateValueInDOM(left_value, right_value, typeDiff, keypath, typeIndex, DOM, parentElement, currentTemplate, lastKey);
      currentTemplate[keypath] = right_value;
    }
  } else {


    if (last) {

      switch (true) {
        case keypath === 'states':
          DOM = updateValueInDOM(currentContextTemplate[keypath], currentTemplate[keypath], typeDiff, keypath, typeIndex, DOM, parentElement, currentTemplate, lastKey);
          currentContextTemplate[keypath] = currentTemplate[keypath];
          break;
        case typeDiff === Difference.TYPE_DELETED:
          DOM = updateValueInDOM(left_value, right_value, typeDiff, keypath, typeIndex, DOM, parentElement, currentTemplate, lastKey);
          switch (keypath) {
            case 'class':
              const keyclass = currentPath.shift();
              if (currentContextTemplate.hasOwnProperty(keypath)) {
                if (typeof currentContextTemplate[keypath] === 'string') {
                  currentContextTemplate[keypath] = currentContextTemplate[keypath].replace(left_value, '');
                }
                if (Array.isArray(currentContextTemplate[keypath])) {
                  currentContextTemplate[keypath].hasOwnProperty(keyclass) ? delete currentContextTemplate[keypath][keyclass] : '';
                }
              }

              break;
            default:
              delete currentContextTemplate[keypath];
              break;
          }
          break;
        default:
          DOM = updateValueInDOM(left_value, right_value, typeDiff, keypath, typeIndex, DOM, parentElement, currentTemplate, lastKey);
          currentContextTemplate[keypath] = right_value;
          break;
      }


    } else {

      switch (true) {
        case DOM.hasOwnProperty(keypath):
          currentDOM = DOM[keypath];
          break;
        case keypath === "Component" && currentDOM.hasOwnProperty('DOM'):
          //currentDOM = currentParentElement;
          for(const componentKey in currentDOM.DOM) {
            currentDOM = currentDOM.DOM[componentKey];
          }

          break;
      }

      const dataChild = recursiveUpdateValuePath(currentContextTemplate[keypath], currentTemplate[keypath], currentDOM, currentPath, right_value, left_value, typeIndex, typeDiff, currentParentElement, keypath);
      DOM[keypath] = dataChild.DOM;
      currentContextTemplate[keypath] = dataChild.contextTemplate;
      currentTemplate[keypath] = dataChild.template;

    }

  }

  return {
    DOM,
    'contextTemplate': currentContextTemplate,
    'template': currentTemplate
  }

}

function updateValue(context, paths, right_value, left_value, typeDiff, template) {

  const data = recursiveUpdateValuePath(context.template, template, context.DOMElement.DOM, paths, right_value, left_value, TYPE_NODELIST, typeDiff, context.parentNode);

  context.template = data.contextTemplate;
  context.DOMElement.DOM = data.DOM;

  return context;
}

/**
 *
 * @param DOM
 */
function deleteRecursiveDOM(DOM) {
  for (const index in DOM) {
    const element = DOM[index];
    if (element === null || typeof element !== 'object') {
      continue;
    }

    // Composant enfant : on délègue à son propre cycle de destruction
    // (qui retire ses écouteurs et détruit ses propres enfants).
    if (element instanceof Component) {
      element.destroy();
      continue;
    }

    for (let name in element) {
      const node = element[name];
      if (node === null || typeof node !== 'object') {
        continue;
      }
      if (node instanceof Component) {
        node.destroy();
        continue;
      }
      // Descente récursive pour détruire d'éventuels composants imbriqués
      // avant de retirer le nœud parent.
      if (node.children) {
        deleteRecursiveDOM(node.children);
      }
      if (node.hasOwnProperty('DOM') && node.DOM && typeof node.DOM.remove === 'function') {
        node.DOM.remove();
      }
    }
  }
}

DOMModule.prototype.deleteDOM = function () {
  if (this.DOMElement.DOM !== null) {
    this.DOMElement.removeEvent();
    deleteRecursiveDOM(this.DOMElement.DOM);
  }
};

export default DOMModule;
export {getAssignKeyTemplate};
