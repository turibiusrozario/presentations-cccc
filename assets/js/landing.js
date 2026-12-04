/* landing.js: the module picker.
 *
 * Built-in modules: modules/index.json lists their folder names; each folder has module.json + slides.html.
 * Custom modules ("Create my own slide"): written in the editor, kept in this browser (store.js).
 * Built-in modules with more than one slide have an Edit button (and Expand all / Collapse all above the list) that opens
 * the module's slides: untick the ones to leave out, move them up and down within the module (kept in this browser).
 * "Present" opens present.html?m=<ids in the order shown>, each id followed by ~<the slides to show, in order> if changed.
 */
(function () {
	'use strict';

	const $ = id => document.getElementById(id);
	const list = $('modules'), status = $('status'), presentBtn = $('present');
	const editor = $('editor'), nameInput = $('editor-name'), textArea = $('editor-text');
	const countEl = $('editor-count'), imagesEl = $('editor-images'), fileInput = $('editor-file');
	const saveBtn = $('editor-save');
	const MAX_IMAGE = 1400;   // longest side in pixels; keeps what the browser has to remember small

	const stored = CCCStore.load();
	let modules = [];                          // [{ id, title, description, slides, labels, custom }], in the order shown
	let active = new Set(CCCStore.loadActive());
	let open = new Set(CCCStore.loadOpen());   // modules whose slides are shown

	init().catch(err => { console.error(err); status.textContent = 'Could not load the modules: ' + err.message; });

	// ------------------------------------------------------------------ loading
	async function init() {
		const ids = await (await fetch('modules/index.json', { cache: 'no-cache' })).json();
		const builtin = await Promise.all(ids.map(async id => {
			const base = 'modules/' + id + '/';
			const info = await (await fetch(base + 'module.json', { cache: 'no-cache' })).json();
			const html = await (await fetch(base + (info.slides || 'slides.html'), { cache: 'no-cache' })).text();
			const t = document.createElement('template');
			t.innerHTML = html;
			const sections = [...t.content.children].filter(e => e.tagName === 'SECTION');
			return { id, title: info.title, description: info.description || '', slides: sections.length, labels: sections.map(slideName) };
		}));
		const custom = stored.custom.map(customInfo);

		// The saved order first; anything new (a module added since, a custom one) goes at the end
		const all = [...builtin, ...custom];
		const byId = new Map(all.map(m => [m.id, m]));
		const order = stored.order.filter(id => byId.has(id));
		for (const m of all) if (!order.includes(m.id)) order.push(m.id);
		modules = order.map(id => byId.get(id));
		active = new Set([...active].filter(id => byId.has(id)));
		open = new Set([...open].filter(id => byId.has(id) && arrangeable(byId.get(id))));

		status.textContent = '';
		render();
	}

	function firstWords(section) {
		const copy = section.cloneNode(true);
		copy.querySelectorAll('aside, cite, svg, style, script').forEach(e => e.remove());
		return copy.textContent;
	}

	// What the Edit dialog calls a slide: data-title on the <section>, else its heading, else its first words
	function slideName(section, i) {
		const named = section.dataset.title
			|| section.querySelector('h1, h2, h3, svg .title')?.textContent
			|| [...section.querySelectorAll('img[alt]')].map(img => img.alt)[0]
			|| firstWords(section);
		const text = named.replace(/\s+/g, ' ').trim();
		return text ? (text.length > 70 ? text.slice(0, 67) + '…' : text) : 'Slide ' + (i + 1);
	}

	// The slides of a built-in module can be arranged when it has more than one
	const arrangeable = m => !m.custom && m.slides > 1;

	// How a module's slides are arranged: `order` has every slide (0-based, in the order to present), `off` the ones left out.
	// A saved arrangement counts only while the module still has as many slides as it had then.
	function layoutOf(m) {
		const s = stored.skip[m.id];
		const fits = s && s.n === m.slides;
		const perm = fits && Array.isArray(s.order) && s.order.length === m.slides
			&& new Set(s.order).size === m.slides && s.order.every(i => Number.isInteger(i) && i >= 0 && i < m.slides);
		return {
			order: perm ? s.order.slice() : Array.from({ length: m.slides }, (_, i) => i),
			off: new Set(fits ? s.off : []),
		};
	}
	const shown = m => { const { order, off } = layoutOf(m); return order.filter(i => !off.has(i)); };
	const reordered = m => layoutOf(m).order.some((v, i) => v !== i);

	function saveLayout(m, order, off) {
		const next = { ...stored, skip: { ...stored.skip } };
		if (!off.size && order.every((v, i) => v === i)) delete next.skip[m.id];
		else next.skip[m.id] = { n: m.slides, off: [...off].sort((a, b) => a - b), order };
		if (!CCCStore.save(next)) return false;
		Object.assign(stored, next);
		return true;
	}

	const customInfo = c => ({
		id: c.id, title: c.title, description: '', slides: CCCMarkdown.count(c.markdown), custom: true,
	});

	// ------------------------------------------------------------------ the list
	function render() {
		list.replaceChildren(...modules.map(card));
		update();
	}

	function card(m, i) {
		const li = document.createElement('li');
		li.className = 'module' + (active.has(m.id) ? ' on' : '');
		li.dataset.id = m.id;
		li.draggable = true;

		const grip = el('span', 'grip', '⠇⠇');
		grip.setAttribute('aria-hidden', 'true');

		const sw = el('label', 'switch');
		const box = el('input');
		box.type = 'checkbox';
		box.checked = active.has(m.id);
		box.setAttribute('role', 'switch');
		box.setAttribute('aria-label', 'Use ' + m.title);
		box.addEventListener('change', () => {
			box.checked ? active.add(m.id) : active.delete(m.id);
			li.classList.toggle('on', box.checked);
			update();
		});
		sw.append(box, el('span', 'track'));

		const body = el('div', 'body');
		body.append(el('h2', '', m.title));
		if (m.description) body.append(el('p', 'desc', m.description));
		const n = arrangeable(m) ? shown(m).length : m.slides;
		const edits = [n < m.slides ? n + ' of ' + m.slides + ' slides' : m.slides + (m.slides === 1 ? ' slide' : ' slides')];
		if (arrangeable(m) && reordered(m)) edits.push('reordered');
		const meta = el('p', 'meta', edits.join(' · '));
		if (edits.length > 1 || n < m.slides) meta.classList.add('trimmed');
		if (m.custom) meta.prepend(el('span', 'tag', 'Custom · '));
		body.append(meta);

		const tools = el('div', 'tools');
		tools.append(
			button('↑', 'Move ' + m.title + ' up', () => move(m.id, -1), i === 0),
			button('↓', 'Move ' + m.title + ' down', () => move(m.id, 1), i === modules.length - 1));
		if (m.custom) {
			tools.append(
				button('Edit', 'Edit ' + m.title, () => openEditor(m.id)),
				Object.assign(button('×', 'Delete ' + m.title, () => remove(m.id)), { className: 'danger' }));
		} else if (arrangeable(m)) {
			const edit = button('Edit', (open.has(m.id) ? 'Close the slides of ' : 'Show the slides of ') + m.title, () => toggleOpen(m.id));
			edit.classList.add('edit');
			edit.setAttribute('aria-expanded', String(open.has(m.id)));
			tools.append(edit);
		}

		li.append(grip, sw, body, tools);
		if (arrangeable(m) && open.has(m.id)) li.append(slidePanel(m));
		return li;
	}

	function el(tag, className, text) {
		const e = document.createElement(tag);
		if (className) e.className = className;
		if (text) e.textContent = text;
		return e;
	}
	function button(text, label, onclick, disabled) {
		const b = el('button', '', text);
		b.type = 'button';
		b.setAttribute('aria-label', label);
		b.title = label;
		b.disabled = !!disabled;
		b.addEventListener('click', onclick);
		return b;
	}

	function update() {
		const n = modules.filter(m => active.has(m.id)).length;
		presentBtn.disabled = n === 0;
		presentBtn.textContent = n ? 'Present (' + n + ')' : 'Present';
		CCCStore.saveActive([...active]);
	}

	function saveOrder() {
		stored.order = modules.map(m => m.id);
		CCCStore.save(stored);
	}

	function move(id, by) {
		const i = modules.findIndex(m => m.id === id), j = i + by;
		if (j < 0 || j >= modules.length) return;
		[modules[i], modules[j]] = [modules[j], modules[i]];
		saveOrder();
		render();
		// keep the keyboard where it was
		const next = list.querySelector('[data-id="' + id + '"] > .tools button:' + (by < 0 ? 'first-child' : 'nth-child(2)'));
		if (next && !next.disabled) next.focus();
		else list.querySelector('[data-id="' + id + '"] > .tools button:not(:disabled)')?.focus();
	}

	// Dragging: the dragged card follows the pointer through the list; the order is read when it is dropped
	let dragged = null, pressedInSlides = false;
	list.addEventListener('mousedown', e => { pressedInSlides = !!e.target.closest('.slides'); });
	list.addEventListener('dragstart', e => {
		if (pressedInSlides) { e.preventDefault(); return; }
		dragged = e.target.closest('.module');
		if (!dragged) return;
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData('text/plain', dragged.dataset.id);
		requestAnimationFrame(() => dragged && dragged.classList.add('dragging'));
	});
	list.addEventListener('dragover', e => {
		if (!dragged) return;
		e.preventDefault();
		const over = e.target.closest('.module');
		if (!over || over === dragged) return;
		const r = over.getBoundingClientRect();
		list.insertBefore(dragged, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
	});
	list.addEventListener('drop', e => e.preventDefault());
	list.addEventListener('dragend', () => {
		if (!dragged) return;
		dragged.classList.remove('dragging');
		dragged = null;
		const byId = new Map(modules.map(m => [m.id, m]));
		modules = [...list.children].map(li => byId.get(li.dataset.id));
		saveOrder();
		render();
	});

	presentBtn.addEventListener('click', () => {
		const picks = modules.filter(m => active.has(m.id)).map(m => {
			const { order, off } = arrangeable(m) ? layoutOf(m) : { order: [], off: new Set() };
			const plain = !off.size && order.every((v, i) => v === i);
			return m.id + (plain ? '' : '~' + shown(m).map(i => i + 1).join('.'));
		});
		if (picks.length) location.href = 'present.html?m=' + picks.join(',');
	});

	// ------------------------------------------------------------------ the slides of a built-in module
	function toggleOpen(id) {
		open.has(id) ? open.delete(id) : open.add(id);
		CCCStore.saveOpen([...open]);
		render();
		list.querySelector('[data-id="' + id + '"] > .tools .edit')?.focus();
	}

	$('expand-all').addEventListener('click', () => setAllOpen(true));
	$('collapse-all').addEventListener('click', () => setAllOpen(false));
	function setAllOpen(on) {
		open = new Set(on ? modules.filter(arrangeable).map(m => m.id) : []);
		CCCStore.saveOpen([...open]);
		render();
	}

	// One row per slide: a tick (shown or left out), its number and name, and up / down within the module
	function slidePanel(m) {
		const { order, off } = layoutOf(m);
		const panel = el('div', 'slides');
		const rows = el('ol');
		rows.setAttribute('aria-label', 'Slides of ' + m.title);
		const note = el('p', 'note');
		note.setAttribute('role', 'status');

		const change = (nextOrder, nextOff, focus) => {
			if (nextOff.size >= m.slides) { note.textContent = 'Keep at least one slide, or switch the module off.'; return false; }
			if (!saveLayout(m, nextOrder, nextOff)) { note.textContent = 'The browser could not keep this (storage is blocked).'; return false; }
			render();
			list.querySelector(focus)?.focus();
			return true;
		};
		const row = '[data-id="' + m.id + '"] .slides li[data-slide="';

		order.forEach((orig, pos) => {
			const li = el('li', off.has(orig) ? 'off' : '');
			li.dataset.slide = orig;
			const box = el('input');
			box.type = 'checkbox';
			box.checked = !off.has(orig);
			box.addEventListener('change', () => {
				const nextOff = new Set(off);
				box.checked ? nextOff.delete(orig) : nextOff.add(orig);
				if (!change(order, nextOff, row + orig + '"] input')) box.checked = !box.checked;
			});
			const label = el('label');
			label.append(box, el('span', 'num', String(pos + 1)), el('span', 'name', m.labels[orig]));

			const swap = by => () => {
				const next = order.slice();
				[next[pos], next[pos + by]] = [next[pos + by], next[pos]];
				const first = pos + by === 0, last = pos + by === m.slides - 1;
				change(next, off, row + orig + '"] button' + (by < 0 ? (first ? ':nth-child(2)' : ':first-child') : (last ? ':first-child' : ':nth-child(2)')));
			};
			const tools = el('div', 'tools');
			tools.append(
				button('↑', 'Move slide ' + m.labels[orig] + ' up', swap(-1), pos === 0),
				button('↓', 'Move slide ' + m.labels[orig] + ' down', swap(1), pos === m.slides - 1));
			li.append(label, tools);
			rows.append(li);
		});

		const reset = button('Reset', 'Restore the original order and show every slide of ' + m.title, () => change(Array.from({ length: m.slides }, (_, i) => i), new Set(), '[data-id="' + m.id + '"] .slides li button'));
		reset.classList.add('reset');
		reset.disabled = !off.size && !reordered(m);
		panel.append(rows, el('div', 'foot tools'), note);
		panel.querySelector('.foot').append(reset);
		return panel;
	}

	// ------------------------------------------------------------------ the editor
	let editing = null;     // the custom module being edited, or null for a new one
	let images = {};        // key -> data URL, for the module being edited
	let names = {};         // key -> file name, for the chips

	$('create').addEventListener('click', () => openEditor(null));

	function openEditor(id) {
		editing = id ? stored.custom.find(c => c.id === id) : null;
		nameInput.value = editing ? editing.title : '';
		nameInput.placeholder = 'Custom ' + (editing ? editing.id.replace('custom-', '') : stored.next);
		textArea.value = editing ? editing.markdown : '';
		images = editing ? { ...editing.images } : {};
		names = editing ? { ...(editing.imageNames || {}) } : {};
		saveBtn.textContent = editing ? 'Save module' : 'Add to module';
		renderImages();
		updateCount();
		editor.showModal();
		textArea.focus();
	}

	function renderImages() {
		imagesEl.replaceChildren(...Object.keys(images).map(key => {
			const li = el('li', '', (names[key] || key) + ' ');
			li.title = 'Written as ![](img:' + key + ')';
			const x = button('×', 'Remove image ' + (names[key] || key), () => {
				delete images[key]; delete names[key];
				textArea.value = textArea.value.split('\n').filter(l => !l.includes('(img:' + key + ')')).join('\n');
				renderImages(); updateCount();
			});
			li.append(x);
			return li;
		}));
	}

	function updateCount() {
		const n = CCCMarkdown.count(textArea.value);
		countEl.classList.remove('warn');
		countEl.textContent = n ? n + (n === 1 ? ' slide' : ' slides') : '';
		saveBtn.disabled = n === 0;
	}
	textArea.addEventListener('input', updateCount);

	$('editor-image').addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', async () => {
		const file = fileInput.files[0];
		fileInput.value = '';
		if (!file) return;
		try {
			const key = 'i' + (Math.max(0, ...Object.keys(images).map(k => parseInt(k.slice(1), 10) || 0)) + 1);
			images[key] = await shrink(file);
			names[key] = file.name;
			const at = textArea.selectionStart, v = textArea.value;
			const before = v.slice(0, at), after = v.slice(textArea.selectionEnd);
			const line = '![' + file.name.replace(/\.[^.]+$/, '').replace(/[\[\]]/g, '') + '](img:' + key + ')';
			textArea.value = before + (before && !before.endsWith('\n') ? '\n' : '') + line + '\n' + after;
			renderImages(); updateCount();
		} catch (err) {
			countEl.classList.add('warn');
			countEl.textContent = 'Could not read that image: ' + err.message;
		}
	});

	// Scales a picture down (it is stored in the browser) and returns a data URL
	function shrink(file) {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = () => reject(new Error('unreadable file'));
			reader.onload = () => {
				if (file.type === 'image/svg+xml') return resolve(reader.result);
				const img = new Image();
				img.onerror = () => reject(new Error('not a picture the browser can open'));
				img.onload = () => {
					const k = Math.min(1, MAX_IMAGE / Math.max(img.width, img.height));
					const c = document.createElement('canvas');
					c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
					const g = c.getContext('2d');
					const png = file.type === 'image/png';
					if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
					g.drawImage(img, 0, 0, c.width, c.height);
					resolve(png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85));
				};
				img.src = reader.result;
			};
			reader.readAsDataURL(file);
		});
	}

	$('editor-cancel').addEventListener('click', () => editor.close());

	$('editor-form').addEventListener('submit', e => {
		e.preventDefault();
		const markdown = textArea.value;
		if (!CCCMarkdown.count(markdown)) return;
		// Only keep the pictures the text still uses
		const used = {}, usedNames = {};
		for (const key of Object.keys(images)) if (markdown.includes('(img:' + key + ')')) { used[key] = images[key]; usedNames[key] = names[key]; }

		const next = { ...stored, custom: stored.custom.map(c => ({ ...c })) };
		let item;
		if (editing) {
			item = next.custom.find(c => c.id === editing.id);
			item.title = nameInput.value.trim() || 'Custom ' + item.id.replace('custom-', '');
			Object.assign(item, { markdown, images: used, imageNames: usedNames });
		} else {
			item = { id: 'custom-' + next.next, title: nameInput.value.trim() || 'Custom ' + next.next, markdown, images: used, imageNames: usedNames };
			next.custom.push(item);
			next.next += 1;
			next.order = [...modules.map(m => m.id), item.id];
		}
		if (!CCCStore.save(next)) {
			countEl.classList.add('warn');
			countEl.textContent = 'The browser has no room to keep this (try smaller or fewer images), or storage is blocked.';
			return;
		}
		Object.assign(stored, next);

		const info = customInfo(item);
		if (editing) modules = modules.map(m => (m.id === item.id ? info : m));
		else { modules.push(info); active.add(item.id); }
		editor.close();
		render();
		list.querySelector('[data-id="' + item.id + '"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	});

	function remove(id) {
		const c = stored.custom.find(x => x.id === id);
		if (!c || !confirm('Delete "' + c.title + '"? This cannot be undone.')) return;
		stored.custom = stored.custom.filter(x => x.id !== id);
		modules = modules.filter(m => m.id !== id);
		active.delete(id);
		saveOrder();
		render();
	}
})();
