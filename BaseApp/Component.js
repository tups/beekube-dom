import DOMModule, {getAssignKeyTemplate} from './DOMModule.js';
import {cloneObject} from "../Helper/Object.js";
import compare from "js-struct-compare";


/**
 * A node in the DOM tree.
 *
 * @external Node
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/Node Node}
 */

/**
 * Composent, permet de générer un template à partir d'un JSON qu'il faut retourner dans la fonction "render"
 *
 */
class Component {
    DOMModule = null;
    states = {};

    /**
     * @param {object} states état initial du composant
     * @param {external:Node} element nœud parent dans lequel monter le composant
     * @param {number|null} index position d'insertion (null = append)
     */
    constructor(states, element, index = null) {

        this.states = Object.assign(this.states, states);
        this.renderTemplate = getAssignKeyTemplate(this.render());

        this.beforeMount();

        this.DOMModule = new DOMModule({
            parentNode: element,
            index: index
        }, this.renderTemplate, this.states);

        this.afterMount();
    }

    getProp(variable, index) {
        let prop = function () {
            return (typeof index !== "undefined" ? this.props[variable][index] : this.props[variable]);
        };
        return prop.bind(this);
    }

    /**
     *
     * @param value Object
     */
    set props(value) {
        let cloneStatesModule = cloneObject(this.states);
        Object.assign(cloneStatesModule, value);

        for (let nameProps in cloneStatesModule) {
            if (cloneStatesModule.hasOwnProperty(nameProps)) {
                this.DOMModule.variables[nameProps] = cloneStatesModule[nameProps];
            }
        }

        try {
            this.beforeRender();

            let thisRender = getAssignKeyTemplate(this.render());
            let templateCompare = compare(this.renderTemplate, thisRender);

            this.DOMModule.render(null, {'compare': templateCompare, 'template': thisRender});

            // On ne mémorise le nouveau template de référence qu'APRÈS une mise à jour
            // réussie : si render() lève, on évite de désynchroniser template et DOM.
            this.renderTemplate = thisRender;

            this.afterRender();
        } catch (error) {
            // Garde de fiabilité : une exception dans render()/diff ne doit pas
            // casser l'ensemble de l'application. Le DOM est conservé en l'état.
            console.error('[beekube-dom] Échec de la mise à jour du composant ; DOM conservé en l\'état.', error);
        }
    }

    get props() {
        return Object.assign({}, this.states);
    }

    render() {
        return [];
    }

    beforeRender() {

    }

    afterRender() {

    }

    beforeMount() {

    }

    afterMount() {

    }

    beforeDestroy() {

    }

    destroy() {

        this.beforeDestroy();

        // Remove All DOM
        if (!!this.DOMModule) {
            this.DOMModule.deleteDOM();
            // On libère la référence au module (le `delete this` précédent était un no-op).
            this.DOMModule = null;
        }
    }

    setProps(states) {
        this.props = states;
    }

}

export default Component;
