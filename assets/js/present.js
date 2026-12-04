/* present.js: builds one reveal.js deck from the modules named in the address, e.g.
 *
 *     present.html?m=introduction,story-of-tr,custom-1
 *     present.html?m=introduction~3.1,story-of-tr      (only slides 3 then 1 of introduction)
 *
 * Each module is a folder in modules/ (see README.md): module.json + slides.html (+ its own images, css, js).
 * A custom module ("custom-N") is read from this browser's storage instead.
 * The page is loaded fresh every time, so every animation starts from the beginning.
 */
(function () {
	'use strict';

	const SETTINGS = {
		width: 1280,          // slide size in pixels: 16:9, like most projectors
		height: 720,
		hash: true,           // the address remembers the slide, so reloading keeps your place
		slideNumber: 'c/t',   // "current / total" in the corner
		controls: true,
		progress: true,
		transition: 'slide',
		center: false,        // vertical centring is done in templates.css instead,
		display: 'flex',      // which needs this
	};

	const ID = /^[A-Za-z0-9_-]+$/;
	// Module files are always fetched fresh: a local server (python3 -m http.server) sends no cache headers,
	// so browsers guess, and an edited module could otherwise run with yesterday's css or js (even after Ctrl+F5).
	const FRESH = { cache: 'no-cache' };
	const VERSION = '?v=' + Date.now();
	const ABSOLUTE = /^([a-z][a-z0-9+.-]*:|\/|#)/i;

	const params = new URLSearchParams(location.search);
	// "id" (all its slides) or "id~3.1" (just those slides of it, 1-based, in that order)
	const picks = (params.get('m') || '').split(',').filter(Boolean).map(token => {
		const [id, list] = token.split('~');
		return { id, only: list == null ? null : [...new Set(list.split('.').filter(Boolean).map(Number))] };
	});

	async function start() {
		if (!picks.length) throw new Error('no modules chosen');
		const store = CCCStore.load();
		// A module with no slides brings nothing, not even its scripts
		const modules = (await Promise.all(picks.map(p => load(p.id, store, p.only)))).filter(m => m.sections.length);
		if (!modules.length) throw new Error('no slides left to show');

		const slides = document.querySelector('.reveal .slides');
		for (const m of modules) slides.append(...m.sections);

		// Styles and scripts that modules bring along (animations), each once, in order
		await Promise.all([...new Set(modules.flatMap(m => m.styles))].map(addStyle));
		for (const src of new Set(modules.flatMap(m => m.scripts))) await addScript(src);
		const plugins = modules.flatMap(m => m.plugins).map(name => {
			if (!window[name]) throw new Error('plugin ' + name + ' did not load');
			return window[name];
		});

		applyTemplates(slides);
		await Reveal.initialize(Object.assign({}, SETTINGS, {
			plugins: [RevealNotes, RevealZoom, RevealSearch, ...plugins],
		}));
		document.querySelector('.reveal').classList.add('ready');
	}

	// All the slides, or the ones numbered in `only`, in that order
	const pick = (all, only) => (only ? only.map(n => all[n - 1]).filter(Boolean) : all);

	async function load(id, store, only) {
		if (!ID.test(id)) throw new Error('bad module name: ' + id);

		const custom = store.custom.find(c => c.id === id);
		if (custom) {
			const t = document.createElement('template');
			t.innerHTML = CCCMarkdown.render(custom.markdown, custom.images);
			return { sections: pick([...t.content.children], only), styles: [], scripts: [], plugins: [] };
		}

		const base = 'modules/' + id + '/';
		const info = await getJSON(base + 'module.json');
		const html = await getText(base + (info.slides || 'slides.html'));
		const t = document.createElement('template');
		t.innerHTML = html;
		// Files named in a module are relative to its folder
		t.content.querySelectorAll('[src], [href], [poster]').forEach(el => {
			for (const attr of ['src', 'href', 'poster']) {
				const v = el.getAttribute(attr);
				if (v && !ABSOLUTE.test(v)) el.setAttribute(attr, base + v);
			}
		});
		return {
			sections: pick([...t.content.children].filter(el => el.tagName === 'SECTION'), only),
			styles: (info.styles || []).map(f => base + f),
			scripts: (info.scripts || []).map(f => base + f),
			plugins: info.plugins || [],
		};
	}

	// The templates that need more than CSS (the rest are in templates.css)
	function applyTemplates(slides) {
		// class="steps": each child appears on the next click
		slides.querySelectorAll('.steps > :not(br, aside, cite)').forEach(el => el.classList.add('fragment'));
		// <section class="statement">: the text grows to fill the width
		slides.querySelectorAll('section.statement > :is(p, h1, h2, h3, h4)').forEach(el => el.classList.add('r-fit-text'));
		// <section class="figure">: the image fills the height that is left
		slides.querySelectorAll('section.figure > :is(img, video, iframe)').forEach(el => el.classList.add('r-stretch'));
	}

	const getText = async url => {
		const r = await fetch(url, FRESH);
		if (!r.ok) throw new Error('could not load ' + url + ' (' + r.status + ')');
		return r.text();
	};
	const getJSON = async url => JSON.parse(await getText(url));
	const addStyle = href => new Promise((ok, fail) => {
		const el = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: href + VERSION });
		el.onload = ok; el.onerror = () => fail(new Error('could not load ' + href));
		document.head.append(el);
	});
	const addScript = src => new Promise((ok, fail) => {
		const el = Object.assign(document.createElement('script'), { src: src + VERSION, async: false });
		el.onload = ok; el.onerror = () => fail(new Error('could not load ' + src));
		document.head.append(el);
	});

	function showError(err) {
		console.error(err);
		const box = document.createElement('div');
		box.className = 'error';
		box.append('This presentation could not start: ' + err.message + '. ');
		const back = document.createElement('a');
		back.href = './'; back.textContent = 'Back to the modules';
		box.append(back);
		document.body.append(box);
	}

	start().catch(showError);
})();
