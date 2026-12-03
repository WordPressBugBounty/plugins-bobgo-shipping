/**
 * Sanitize HTML before insertion via innerHTML.
 *
 * Defence in depth for markup the plugin builds itself: the tracking widget's
 * rendered Mustache templates, and the rate descriptions at checkout. Only the
 * tags and attributes in ALLOWED_ATTRIBUTES survive:
 *   - An element that is not allowed is replaced by its children, which are
 *     sanitized in turn, so its text is kept and its markup is not.
 *   - Comments and every other node that is not an element or text are removed.
 *   - href and src keep only http, https, mailto and tel URLs, site-relative
 *     paths and fragments.
 *   - style is kept, minus any declaration whose value fetches a remote
 *     resource (see sanitizeStyleAttribute).
 *
 * @param {string} html - The HTML string to sanitize.
 * @return {string} Sanitized HTML safe for innerHTML.
 */

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Every tag and attribute the plugin's own markup uses: the templates in
// app/templates/shipping-template.php, plus p and ul from the rate descriptions
// built by WooCommerce::format_description_output(). A tag or attribute either
// one starts using has to be added here, or it is stripped on render. Keyed by
// namespace, so an allowed name parsed into SVG or MathML is not let through.
const ALLOWED_ATTRIBUTES = {
	[ HTML_NAMESPACE ]: {
		a: [ 'class', 'href', 'target' ],
		br: [],
		div: [ 'class', 'style' ],
		img: [ 'alt', 'src', 'style', 'title' ],
		li: [],
		ol: [ 'class' ],
		p: [ 'class' ],
		span: [ 'class', 'direction-lat', 'direction-lng', 'id' ],
		strong: [],
		ul: [ 'class' ],
	},
	[ SVG_NAMESPACE ]: {
		path: [ 'd', 'fill' ],
		svg: [
			'aria-hidden',
			'class',
			'data-icon',
			'data-prefix',
			'focusable',
			'role',
			'viewBox',
			'xmlns',
		],
	},
};

const URL_ATTRIBUTES = [ 'href', 'src' ];

const SAFE_URL_RE = /^(?:(?:https?|mailto|tel):|[/#?])/i;

// Values that make the browser request something. url() covers
// background-image / cursor / list-style-image / filter; image-set() can name a
// resource without url(). Both are normalised by CSSOM serialisation, so this
// runs against the parsed value rather than the raw attribute text.
const RESOURCE_VALUE_RE = /url\s*\(|image-set\s*\(/i;

function isSafeUrl( value ) {
	if ( typeof value !== 'string' ) {
		return false;
	}
	const trimmed = value.trim();
	if ( trimmed === '' ) {
		return false;
	}
	return SAFE_URL_RE.test( trimmed );
}

/**
 * Drop the unsafe declarations from an element's style attribute, keeping the
 * rest. The tracking API supplies inline styles for the milestone icons, so the
 * attribute cannot simply be deleted — but its declarations only ever reach the
 * page through CSSOM, which cannot inject markup or execute script. The browser
 * has already discarded anything it considers invalid (legacy expression() and
 * behavior vectors among them) by the time we read el.style, leaving
 * resource-fetching values as the one thing worth removing here.
 *
 * @param {Element} el - Element whose style attribute should be filtered.
 */
function sanitizeStyleAttribute( el ) {
	const unsafeProps = [];

	for ( let i = 0; i < el.style.length; i++ ) {
		const prop = el.style.item( i );
		if ( RESOURCE_VALUE_RE.test( el.style.getPropertyValue( prop ) ) ) {
			unsafeProps.push( prop );
		}
	}

	unsafeProps.forEach( ( prop ) => el.style.removeProperty( prop ) );

	if ( el.style.length === 0 ) {
		el.removeAttribute( 'style' );
	}
}

/**
 * The attributes an element may keep, or null when the element is not allowed.
 *
 * @param {Element} el - Element to look up.
 * @return {string[]|null} Allowed attribute names.
 */
function getAllowedAttributes( el ) {
	const allowedTags = ALLOWED_ATTRIBUTES[ el.namespaceURI ];
	const isAllowed =
		allowedTags &&
		Object.prototype.hasOwnProperty.call( allowedTags, el.localName );
	return isAllowed ? allowedTags[ el.localName ] : null;
}

/**
 * Remove every attribute not on the element's allow-list, and the unsafe values
 * of the ones that are.
 *
 * @param {Element}  el                - Element to filter.
 * @param {string[]} allowedAttributes - Attribute names the element may keep.
 */
function sanitizeAttributes( el, allowedAttributes ) {
	// Snapshot attribute names: removeAttribute mutates the live list.
	const names = Array.from( el.attributes, ( attr ) => attr.name );

	names.forEach( ( name ) => {
		if ( ! allowedAttributes.includes( name ) ) {
			el.removeAttribute( name );
			return;
		}

		if ( name === 'style' ) {
			sanitizeStyleAttribute( el );
			return;
		}

		if (
			URL_ATTRIBUTES.includes( name ) &&
			! isSafeUrl( el.getAttribute( name ) )
		) {
			el.removeAttribute( name );
		}
	} );
}

/**
 * Sanitize a node's children in place, deepest first, so an element that is
 * unwrapped hands up children that have already been filtered.
 *
 * @param {Node} parent - Node whose children should be sanitized.
 */
function sanitizeChildren( parent ) {
	Array.from( parent.childNodes ).forEach( ( node ) => {
		if ( node.nodeType === Node.TEXT_NODE ) {
			return;
		}

		if ( node.nodeType !== Node.ELEMENT_NODE ) {
			node.remove();
			return;
		}

		sanitizeChildren( node );

		const allowedAttributes = getAllowedAttributes( node );
		if ( ! allowedAttributes ) {
			node.replaceWith( ...node.childNodes );
			return;
		}

		sanitizeAttributes( node, allowedAttributes );
	} );
}

export default function sanitizeHtml( html ) {
	if ( ! html || typeof html !== 'string' ) {
		return '';
	}

	// Parsed in a document with no window, so nothing in the markup loads or
	// runs before it has been sanitized.
	const inertDocument = document.implementation.createHTMLDocument( '' );
	const temp = inertDocument.createElement( 'div' );
	temp.innerHTML = html;

	sanitizeChildren( temp );

	return temp.innerHTML;
}
