/* landing.js: the module picker.
 *
 * Built-in modules: modules/index.json lists their folder names; each folder has module.json + slides.html.
 * Custom modules ("Create my own slide"): written in the editor, kept in this browser (store.js).
 * Built-in modules with more than one slide have an Edit button: untick the slides to leave out (kept in this browser).
 * "Present" opens present.html?m=<ids in the order shown>, each id followed by ~<its left-out slides> if any.
 */
(function () {
	'use strict';

	const $ = id => document.getElementById(id);
	const list = $('modules'), status = $('status'), presentBtn = $('present');
	const editor = $('editor'), nameInput = $('editor-name'), textArea = $('editor-text');
	const countEl = $('editor-count'), imagesEl = $('editor-images'), fileInput = $('editor-file');
	const saveBtn = $('editor-save');
	const picker = $('slides-dialog'), pickerList = $('slides-list'), pickerCount = $('slides-count'), pickerSave = $('slides-save');
	const MAX_IMAGE = 1400;   // longest side in pixels; keeps what the browser has to remember small

	const stored = CCCStore.load();
	let modules = [];                          // [{ id, title, description, slides, labels, custom }], in the order shown
	let active = new Set(CCCStore.loadActive());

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

	// Slides left out of a module: the saved choice counts only while the module still has as many slides as it had then
	function leftOut(m) {
		const s = stored.skip[m.id];
		return s && s.n === m.slides ? new Set(s.off) : new Set();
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
		const off = leftOut(m).size;
		const meta = el('p', 'meta', off ? (m.slides - off) + ' of ' + m.slides + ' slides' : m.slides + (m.slides === 1 ? ' slide' : ' slides'));
		if (off) meta.classList.add('trimmed');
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
		} else if (m.slides > 1) {
			tools.append(button('Edit', 'Choose the slides of ' + m.title, () => openPicker(m.id)));
		}

		li.append(grip, sw, body, tools);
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
		const next = list.querySelector('[data-id="' + id + '"] .tools button:' + (by < 0 ? 'first-child' : 'nth-child(2)'));
		if (next && !next.disabled) next.focus();
		else list.querySelector('[data-id="' + id + '"] .tools button:not(:disabled)')?.focus();
	}

	// Dragging: the dragged card follows the pointer through the list; the order is read when it is dropped
	let dragged = null;
	list.addEventListener('dragstart', e => {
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
			const off = [...leftOut(m)].sort((a, b) => a - b).map(i => i + 1);
			return m.id + (off.length ? '~' + off.join('.') : '');
		});
		if (picks.length) location.href = 'present.html?m=' + picks.join(',');
	});

	// ------------------------------------------------------------------ the slide picker (built-in modules)
	let picking = null;     // the module whose slides are being chosen

	function openPicker(id) {
		picking = modules.find(m => m.id === id);
		const off = leftOut(picking);
		$('slides-title').textContent = 'Slides in ' + picking.title;
		pickerList.replaceChildren(...picking.labels.map((name, i) => {
			const box = el('input');
			box.type = 'checkbox';
			box.checked = !off.has(i);
			box.addEventListener('change', updatePicker);
			const li = el('li');
			const label = el('label');
			label.append(box, el('span', 'num', String(i + 1)), el('span', 'name', name));
			li.append(label);
			return li;
		}));
		updatePicker();
		picker.showModal();
		pickerList.querySelector('input')?.focus();
	}

	function updatePicker() {
		const boxes = [...pickerList.querySelectorAll('input')];
		const n = boxes.filter(b => b.checked).length;
		pickerCount.classList.toggle('warn', n === 0);
		pickerCount.textContent = n === 0 ? 'Keep at least one slide, or switch the module off on the list.' : n + ' of ' + boxes.length + ' slides';
		pickerSave.disabled = n === 0;
	}

	$('slides-all').addEventListener('click', () => {
		pickerList.querySelectorAll('input').forEach(b => { b.checked = true; });
		updatePicker();
	});
	$('slides-cancel').addEventListener('click', () => picker.close());

	$('slides-form').addEventListener('submit', e => {
		e.preventDefault();
		const off = [...pickerList.querySelectorAll('input')].flatMap((b, i) => (b.checked ? [] : [i]));
		const next = { ...stored, skip: { ...stored.skip } };
		if (off.length) next.skip[picking.id] = { n: picking.slides, off };
		else delete next.skip[picking.id];
		if (!CCCStore.save(next)) {
			pickerCount.classList.add('warn');
			pickerCount.textContent = 'The browser could not keep this (storage is blocked).';
			return;
		}
		Object.assign(stored, next);
		picker.close();
		render();
		list.querySelector('[data-id="' + picking.id + '"] .tools button:last-child')?.focus();
	});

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
