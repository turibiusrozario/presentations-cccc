/* store.js: what the browser remembers (the site is static: nothing leaves this browser).
 *
 *   localStorage    custom modules, the order of the list, and the slides left out of built-in modules: kept between visits
 *   sessionStorage  which modules are switched on, and which are expanded: kept while this tab is open (coming back from a
 *                   presentation), but every new visit starts with everything off
 * Every access is wrapped: storage can be blocked (private windows) and the page still works.
 */
const CCCStore = (function () {
	'use strict';
	const KEY = 'ccc.v1', ACTIVE = 'ccc.active.v1', OPEN = 'ccc.open.v1';

	const read = (area, key, fallback) => {
		try { const v = JSON.parse(window[area].getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
	};
	const write = (area, key, value) => {
		try { window[area].setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
	};

	// skip: how a built-in module's slides were arranged, { <module id>: { n: its slide count then, off: [0-based numbers left out], order: [all 0-based numbers, in the order to present] } }
	// (an entry without `order` is the older format: left out only, in the module's own order)
	const empty = () => ({ custom: [], order: [], next: 1, skip: {} });
	const load = () => Object.assign(empty(), read('localStorage', KEY, {}));

	return {
		load,
		save: data => write('localStorage', KEY, data),    // false if the browser refused (full, or blocked)
		loadActive: () => read('sessionStorage', ACTIVE, []),
		saveActive: ids => write('sessionStorage', ACTIVE, ids),
		loadOpen: () => read('sessionStorage', OPEN, []),
		saveOpen: ids => write('sessionStorage', OPEN, ids),
	};
})();
