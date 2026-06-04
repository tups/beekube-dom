import Component from "beekube-dom/BaseApp/Component";
import {IDGenerator} from "../../helper/Helper";
import Sortable from "../Sortable";
import {EventFire, eventIsOnSelector} from "beekube-dom/Helper/Event";
import BEM from "beekube-dom/Helper/BEM";
import {slideDown, slideUp} from "../../helper/AnimationUI";
import {IconInput} from "./IconInput";
import {HrefInput} from "./HrefInput";


const BEMItem = new BEM('link-item');

class Link extends Component {
    constructor(states, element) {
        
        states = Object.assign(
          {
              'label': '',
              'icon': '',
              'href': '',
              'target': '',
              'className': '',
              'rel': '',
              'name': 'links',
              'open': false,
              'removeLink': () => {
              },
              'duplicateLink': () => {
              },
              'id': '',
              'uid': null,
              'showIcon': true,
              'showLabel': true,
              'showActions': true,
          },
          states
        );
        
        if (states.id == null) {
            states.id = '';
        }

        if (states.uid == null) {
            const generator = new IDGenerator(6);
            states.uid = generator.generate();
        }
        
        if (states.className === '') {
            states.className = 'link-item-' + states.uid;
        }
        
        super(states, element);
        
        
    }
    
    onChange(key, event) {
        const states = this.props;
        
        switch (key) {
            case 'label':
                states.label = event.target.value;
                
                this.handleChange('label', event.target.value);
                
                break;
        }
        
        
    }
    
    onClick(event) {
        
        const states = this.props;
        
        const item = eventIsOnSelector(event, BEMItem.selector.getBlock());
        // Open / Close
        if (eventIsOnSelector(event, BEMItem.selector.getElement('item')) && !eventIsOnSelector(event, BEMItem.selector.getElement('actions'))) {
            states.open = !states.open;
            const content = item.querySelector(BEMItem.selector.getElement('content'));
            
            if (states.open) {
                slideDown(content)
            } else {
                slideUp(content)
            }
        }
        
        this.props = states;
        
    }
    
    onRemove(event) {
        this.props.removeLink();
        this.destroy()
    }
    
    onDuplicate(event) {
        this.props.duplicateLink(this.props);
    }
    
    handleChange(key, value) {
        const states = {
            ...this.props,
            [key]: value
        };
        
        this.props.onUpdate({
            [key]: value
        });
        
        this.props = states;
    }
    
    
    afterMount() {
        if (this.props.open) {
            // reporter au prochain treat
            setTimeout(() => {
                const element = this.DOMModule.elements?.length > 0 ? this.DOMModule.elements[0] : null;
                const content = element.querySelector(BEMItem.selector.getElement('content'));
                slideDown(content);
            }, 1)
        }
    }
    
    render() {

        let icon = [];
        if (this.props.showIcon && this.props.icon !== '') {

            if (this.props.icon.startsWith('fa')) {
                icon = [{
                    'i': {
                        key: 'icon-font',
                        'class': [...this.props.icon.split(' ')]
                    }
                }];
            } else {
                icon = [{
                    'img': {
                        key: 'icon-svg',
                        'src': this.props.icon
                    }
                }];
            }
        }

        const iconLabel = {
            'span': {
                'class': BEMItem.getElement('icon'),
                'children': icon
            }
        }

        const label = {
            'label': {
                'class': BEMItem.getElement('label'),
                'children': [
                    iconLabel,
                    {
                        'span': {
                            'textContent': this.props.label
                        }
                    }
                ]
            }
        }

        const tabChildren = [label];

        if (this.props.showActions) {
            tabChildren.push({
                'div': {
                    'class': BEMItem.getElement('actions'),
                    'children': [
                        {
                            'button': {
                                'type': 'button',
                                'class': [
                                    BEMItem.getElement('action'),
                                    BEMItem.getElement('edit'),
                                    'button',
                                    'button--small'
                                ],
                                'click': this.onDuplicate.bind(this),
                                'children': [
                                    {
                                        'i': {
                                            'class': 'cmse cmse-copy'
                                        }
                                    }
                                ]
                            }
                        },
                        {
                            'button': {
                                'type': 'button',
                                'class': [
                                    BEMItem.getElement('action'),
                                    BEMItem.getElement('remove'),
                                    'button',
                                    'button--small'
                                ],
                                'click': this.onRemove.bind(this),
                                'children': [
                                    {
                                        'i': {
                                            'class': 'cmse cmse-trash'
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                }
            });
        }

        const tabProps = {
            'class': BEMItem.getElement('item'),
            'children': tabChildren,
        };
        if (this.props.showActions) {
            tabProps['click'] = this.onClick.bind(this);
        }

        const tab = { 'div': tabProps };

        const classContent = [BEMItem.getElement('content')];
        if (this.props.showActions) {
            classContent.push('slide-hidden');
        }

        const contentChildren = [];

        if (this.props.showLabel) {
            contentChildren.push({
                'div': {
                    'class': BEMItem.getElement('field'),
                    'children': [
                        {
                            'label': {
                                'for': 'label-' + this.props.uid,
                                'textContent': 'Texte'
                            }
                        },
                        {
                            'input': {
                                'type': 'text',
                                'id': 'label-' + this.props.uid,
                                'change': this.onChange.bind(this, 'label'),
                                'keyup': this.onChange.bind(this, 'label'),
                                'value': this.props.label
                            }
                        },
                    ]
                }
            });
        }

        if (this.props.showIcon) {
            contentChildren.push({
                'Component': {
                    key: 'Icon' + this.props.uid,
                    id: 'Icon' + this.props.uid,
                    function: IconInput.bind(null, {
                        ...this.props,
                        id: this.props.uid,
                        handleChange: this.handleChange.bind(this)
                    }),
                }
            });
        }

        contentChildren.push({
            'Component': {
                key: 'Href' + this.props.uid,
                id: 'Href' + this.props.uid,
                function: HrefInput.bind(null, {
                    ...this.props,
                    id: this.props.uid,
                    handleChange: this.handleChange.bind(this)
                }),
            }
        });

        const content = {
            'div': {
                'class': classContent,
                'children': contentChildren,
            }
        }


        return [{
            "div": {
                'class': BEMItem.getBlock(),
                'data-id': this.props.uid,
                'children': [
                    tab,
                    content
                ]
            }
        }];
    }
}

class Links extends Component {
    constructor(states, element) {
        
        
        states = Object.assign(
          {
              'name': 'links',
              'links': [],
              'element': element,
              'default': {
                  'label': 'Élément #1',
                  'icon': '',
                  'href': '',
                  'target': '',
                  'rel': '',
                  'id': '',
                  'className': '',
              }
          },
          states
        );
        
        if (!Array.isArray(states.links)) {
            states.links = [];
        }

        states.links = states.links.map(link => Object.assign({}, link));
        
        // Créer des identifiants uniques pour pouvoir ordonner plutard
        const generator = new IDGenerator(6);
        for (let i = 0; i < states.links.length; i++) {
            if (states.links[i].uid == null) {
                states.links[i].uid = generator.generate();
            }
            if (states.links[i].id == null) {
                states.links[i].id = '';
            }
        }
        
        super(states, element);
        
        const optionData = {
            context: document,
            ignoreFrom: '.link-item__content',
            id: {
                selector: null,
                dataset: 'id'
            },
        };
        
        this.sortable =  new Sortable('.links-input__links .link-item', {
            ...optionData,
            'onUpdate': this.onChangeOrder.bind(this)
        });
    }
    
    beforeDestroy() {
        this.sortable.destroy();
    }
    
    onChangeOrder(orders) {
        
        
        if (Array.isArray(orders)) {
            const states = this.props;
            const orderedLinks = [];
            
            orders.forEach(orderId => {
                const link = states.links.find(link => link.uid === orderId);
                if (link) {
                    orderedLinks.push(link);
                }
            });
            
            // Mettre à jour les liens dans l'ordre spécifié
            states.links = orderedLinks;
            
            this.props = states;
        }
        
        
    }
    
    handleLinkUpdate(index, updatedProps) {
        const states = this.props;
        states.links[index] = {
            ...states.links[index],
            ...updatedProps
        };
        
        this.props = states;
    }
    
    
    addLink() {
        
        const states = this.props;
        const link = Object.assign({}, states.default);
        
        link.open = true;
        
        const generator = new IDGenerator(6);
        link.uid = generator.generate();
        
        link.className = 'link-item-' + link.uid;
        
        this.states.links.push(link);
        
        this.props = states;
    }
    
    removeLink(index) {
        const states = this.props;
        this.states.links.splice(index, 1);
        this.props = states;
    }
    
    duplicateLink(index, props) {
        
        const states = this.props;
        const cloneProps = Object.assign({}, props);
        
        delete cloneProps.uid;
        
        const generator = new IDGenerator(6);
        cloneProps.id = '';
        cloneProps.uid = generator.generate();
        cloneProps.className = 'link-item-' + cloneProps.uid;
        cloneProps.removeLink = this.removeLink.bind(this, this.props.links.length);
        cloneProps.duplicateLink = this.duplicateLink.bind(this, this.props.links.length);
        
        states.links.push(cloneProps);
        
        this.props = states;
    }
    
    afterRender() {
        const element = this.DOMModule.elements?.length > 0 ? this.DOMModule.elements[0] : null;
        if (element !== null) {
            const input = element.querySelector(BEMItem.selector.getElement('value'));
            EventFire(input, 'change');
        }
    }
    
    render() {
        
        const links = [];
        const block = [];
        
        const BEMLinks = new BEM('links-input');
        const linksValue = [];
        if (this.props.links.length > 0) {
            
            for (let i = 0; i < this.props.links.length; i++) {
                const link = this.props.links[i];
                link.name = this.props.name;
                link.removeLink = this.removeLink.bind(this, i);
                link.duplicateLink = this.duplicateLink.bind(this, i);
                link.onUpdate = this.handleLinkUpdate.bind(this, i);
                links.push({
                    'Component': {
                        key: 'Link' + link.uid,
                        id: 'Link' + link.uid,
                        function: Link.bind(null, link),
                    }
                });
                
                linksValue.push({
                    label: link.label,
                    icon: link.icon,
                    href: link.href,
                    target: link.target,
                    rel: link.rel,
                    id: link.id,
                    className: link.className
                });
            }
            
            const linksDOM = {
                'div': {
                    'class': BEMLinks.getElement('links'),
                    'children': links
                }
            };
            
            block.push(linksDOM);
        }
        
        
        block.push({
            'input': {
                'type': 'hidden',
                'class': BEMItem.getElement('value'),
                'name': this.props.name,
                'value': JSON.stringify(linksValue),
            }
        });
        
        block.push({
            'button': {
                'type': 'button',
                'class': [
                    BEMLinks.getElement('action'),
                    BEMLinks.getElement('add'),
                    'button',
                ],
                'click': this.addLink.bind(this),
                'children': [
                    {
                        'i': {
                            'class': 'cmse cmse-plus'
                        }
                    },
                    {
                        'span': {
                            'textContent': 'Ajouter un lien'
                        }
                    }
                ]
            }
        });
        
        
        return [{
            'div': {
                'class': BEMLinks.getBlock(),
                'children': block
            }
        }];
        
    }
}

class SingleLink extends Component {
    constructor(states, element) {
        states = Object.assign({
            name: 'link',
            value: {},
            showIcon: true,
            showLabel: true,
        }, states);
        super(states, element);
    }

    handleLinkUpdate(updatedProps) {
        const states = this.props;
        states.value = { ...states.value, ...updatedProps };
        this.props = states;
    }

    render() {
        const value = this.props.value || {};
        const id = value.id || 'single';

        const linkProps = {
            label: value.label || '',
            icon: value.icon || '',
            href: value.href || '',
            target: value.target || '',
            rel: value.rel || '',
            className: value.className || '',
            id: id,
            name: this.props.name,
            open: true,
            showIcon: this.props.showIcon,
            showLabel: this.props.showLabel,
            showActions: false,
            removeLink: () => {},
            duplicateLink: () => {},
            onUpdate: this.handleLinkUpdate.bind(this),
        };

        return [{
            'div': {
                'class': 'single-link-input',
                'children': [
                    {
                        'Component': {
                            key: 'SingleLinkItem' + id,
                            id: 'SingleLinkItem' + id,
                            function: Link.bind(null, linkProps),
                        }
                    },
                    {
                        'input': {
                            'type': 'hidden',
                            'class': BEMItem.getElement('value'),
                            'name': this.props.name,
                            'value': JSON.stringify({
                                label: linkProps.label,
                                icon: linkProps.icon,
                                href: linkProps.href,
                                target: linkProps.target,
                                rel: linkProps.rel,
                                className: linkProps.className,
                            }),
                        }
                    }
                ]
            }
        }];
    }

    afterRender() {
        const element = this.DOMModule.elements?.length > 0 ? this.DOMModule.elements[0] : null;
        if (element !== null) {
            const input = element.querySelector('.' + BEMItem.getElement('value'));
            EventFire(input, 'change');
        }
    }
}

export {Link, Links, SingleLink};
