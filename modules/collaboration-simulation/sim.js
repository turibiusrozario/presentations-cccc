/* sim.js: the facilitator tools of the Collaboration Simulation (a reveal.js plugin, window.CollabSim).
 *
 * On every <section class="sim">: a header ("Collaboration Simulation" + data-pill) and the progress bar
 * (data-stage is the highlighted stage). In the slides, sim.js fills:
 *   data-sim-status        2024: one tile per table; click = DONE
 *   data-sim-elapsed       2024: elapsed time, hidden until T
 *   data-sim-inputs="a b"  one row per table, one box per field (labels in data-labels, "|" between).
 *                          The fields in PROJECT_FIELDS take letters ("B, c D"), the others a number.
 *   data-sim-room          2025 rules: the room map, with 3 or 4 tables
 *   data-sim-timer="180"   a countdown of that many seconds (Space = start/pause, R = reset)
 *   data-sim-chart         results: all tables added up, for 2024 and the end of 2025
 *   data-sim-value="x"     a number on the takeaways: unused, solo, full
 * data-opposition on a slide lets O open the Opposition overlay there.
 *
 * Everything lives in this page only (nothing is stored): reloading the page clears the numbers.
 * The gear (bottom left, only on these slides) sets 3 or 4 tables and lists the shortcuts.
 */
window.CollabSim = (function () {
	'use strict';

	const STAGES = [
		['y2024', '2024'], ['debrief1', 'Debrief'], ['h1', '2025 · 1st half'],
		['meeting', 'Meeting'], ['h2', '2025 · 2nd half'], ['debrief2', 'Debrief'],
	];
	const YEAR_2025 = ['h1', 'meeting', 'h2'];
	// The Opposition cards; the wording is the printed card's
	const STRIKES = [
		{ type: 'p', name: 'Burnout', card: 'Progress', img: 'burnout.svg' },
		{ type: 'f', name: 'Budget Cut', card: 'Funding', img: 'budget-cut.svg' },
		{ type: 'm', name: 'Regulatory Uncertainty', card: 'Mass Support', img: 'regulatory-uncertainty.svg' },
	];
	const strikeEffect = s => 'Remove half (round down) of the ' + s.card + ' cards on one unfinished project. Finished projects are safe.';
	const CARDS = (document.currentScript ? document.currentScript.src : '').replace(/[^/]*$/, '') + 'cards/';
	const PROJECTS = 'ABCD';
	const PROJECT_FIELDS = ['p2024', 'pFinal'];   // entered as the letters of the finished projects
	const PER_TABLE = { solo: 2, full: 4, cards: 18, unused: 12 };   // what one table can finish alone, all 4 projects, cards dealt
	const MAX_TABLES = 4;
	const LATE_2024 = 90;   // seconds: the elapsed time on the 2024 slide turns amber here
	const SHORTCUTS = [
		['Space', 'Timer slides: start / pause'],
		['R', 'Timer slides: reset. 2024 slide: restart the elapsed time'],
		['O', 'Slides 2025 · 1st half to 2nd half: Opposition overlay'],
		['Esc', 'Close the overlay (or leave a number box)'],
		['T', '2024 slide: show / hide the elapsed time'],
		['Enter', 'In a box: next box'],
		['A–D', 'Project boxes: the letters of the finished projects, e.g. "B, C, D"'],
		['Click', '2024 slide: mark a table DONE (click again to undo)'],
	];

	const state = {
		tables: 3,
		done: Array(MAX_TABLES).fill(false),
		values: {},                            // field -> per table: a number, or for projects the letters ("BCD"); null = empty
		struck: Array(MAX_TABLES).fill(null),  // Opposition: the strike each table got
	};
	const value = (field, i) => (state.values[field] || [])[i] ?? null;
	// How many projects a table finished ("BCD" -> 3)
	const count = (field, i) => { const v = value(field, i); return v == null ? null : PROJECT_FIELDS.includes(field) ? v.length : v; };
	// "b, C d" -> "BCD"; anything that isn't A-D makes the box red and is left out
	function parseProjects(text) {
		const letters = text.toUpperCase().replace(/[\s,;\/.&+-]+/g, '');
		const good = [...new Set(letters)].filter(c => PROJECTS.includes(c)).sort().join('');
		return { good, bad: [...letters].some(c => !PROJECTS.includes(c)) };
	}

	let deck, sections = [], timers = [], overlay, gear, panel;
	let elapsedStart = null, elapsedShown = false;

	// ---------------------------------------------------------------- small helpers
	const el = (tag, attrs = {}, ...children) => {
		const e = document.createElement(tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (k === 'class') e.className = v;
			else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
			else e.setAttribute(k, v);
		}
		e.append(...children);
		return e;
	};
	const SVG = 'http://www.w3.org/2000/svg';
	const svg = (tag, attrs = {}, text) => {
		const e = document.createElementNS(SVG, tag);
		for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
		if (text != null) e.textContent = text;
		return e;
	};
	const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
	const tableList = () => Array.from({ length: state.tables }, (_, i) => i);
	// A button in a slide keeps the focus after a click, and reveal.js ignores keys while it does
	const clicked = fn => e => { fn(e); e.currentTarget.blur(); };

	// ---------------------------------------------------------------- header + progress bar
	function addHeader(section) {
		const header = el('header', { class: 'sim-header' },
			el('span', {}, 'Collaboration Simulation'),
			el('span', { class: 'pill' }, section.dataset.pill || ''));
		const at = STAGES.findIndex(([id]) => id === section.dataset.stage);
		const bar = el('ol', { class: 'sim-progress', 'aria-label': 'Where we are' });
		STAGES.forEach(([id, label], i) => {
			if (i) bar.append(el('li', { class: 'sep', 'aria-hidden': 'true' }, '▸'));
			const cls = [i === at ? 'now' : at > i ? 'past' : '', YEAR_2025.includes(id) ? 'y2025' : ''].join(' ').trim();
			bar.append(el('li', cls ? { class: cls } : {}, label));
		});
		section.prepend(header, bar);
	}

	// ---------------------------------------------------------------- 2024: status tiles + elapsed time
	function drawStatus(box) {
		box.replaceChildren(...tableList().map(i => el('button', {
			type: 'button', class: state.done[i] ? 'done' : '',
			onclick: clicked(() => { state.done[i] = !state.done[i]; refresh(); }),
		}, 'Table ' + (i + 1), el('span', {}, state.done[i] ? '✓ DONE' : 'playing'))));
	}

	function drawElapsed() {
		for (const box of document.querySelectorAll('[data-sim-elapsed]')) {
			box.hidden = !elapsedShown;
			const s = elapsedStart == null ? 0 : (performance.now() - elapsedStart) / 1000;
			box.textContent = clock(s);
			box.classList.toggle('late', s >= LATE_2024);
		}
	}

	// ---------------------------------------------------------------- number boxes
	function drawInputs(box) {
		const fields = box.dataset.simInputs.split(/\s+/);
		const labels = (box.dataset.labels || '').split('|');
		const set = (field, i, v) => {
			(state.values[field] ||= Array(MAX_TABLES).fill(null))[i] = v;
			refreshNumbers();
		};
		const input = (field, i) => {
			const label = 'Table ' + (i + 1) + ': ' + (labels[fields.indexOf(field)] || field);
			if (!PROJECT_FIELDS.includes(field)) return el('input', {
				type: 'number', min: '0', max: '99', inputmode: 'numeric', 'aria-label': label,
				value: value(field, i) ?? '',
				oninput: e => {
					const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value));
					set(field, i, Number.isFinite(v) ? v : null);
				},
			});
			const show = v => v ? v.split('').join(', ') : '';
			return el('input', {
				type: 'text', class: 'letters', autocomplete: 'off', spellcheck: 'false', placeholder: 'B, C',
				'aria-label': label + ' (letters A to D)', value: show(value(field, i)),
				oninput: e => {
					const { good, bad } = parseProjects(e.target.value);
					e.target.classList.toggle('bad', bad);
					set(field, i, e.target.value.trim() === '' ? null : good);
				},
				onblur: e => { if (!e.target.classList.contains('bad')) e.target.value = show(value(field, i)); },
			});
		};
		box.style.gridTemplateColumns = 'auto ' + fields.map(f => PROJECT_FIELDS.includes(f) ? 'minmax(170px, 1.4fr)' : 'minmax(90px, 1fr)').join(' ');
		const cells = [el('span'), ...fields.map((_, k) => el('span', { class: 'head' }, labels[k] || ''))];
		for (const i of tableList()) cells.push(el('span', { class: 'table' }, 'Table ' + (i + 1)), ...fields.map(f => input(f, i)));
		box.replaceChildren(...cells);
	}

	// ---------------------------------------------------------------- 2025 rules: the room map
	function drawRoom(box) {
		const spots = state.tables === 4
			? [[80, 80], [220, 80], [80, 220], [220, 220]]
			: [[80, 80], [220, 80], [150, 225]];
		const s = svg('svg', { viewBox: '0 0 420 330', role: 'img',
			'aria-label': 'Room with ' + state.tables + ' tables, a roamer walking between them, and staff with External cards' });
		s.append(svg('rect', { class: 'walls', x: 8, y: 8, width: 290, height: 300, rx: 16 }));
		// The roamer's walk: table 1 -> 2 -> 3 (dashed), the roamer on the way
		const [a, b, c] = spots;
		s.append(svg('path', { class: 'walk', d: `M ${a[0] + 44} ${a[1]} L ${b[0] - 44} ${b[1]}` }));
		s.append(svg('path', { class: 'walk', d: `M ${b[0] - 18} ${b[1] + 42} L ${c[0] + 20} ${c[1] - 40}` }));
		spots.forEach(([x, y], i) => {
			s.append(svg('circle', { class: 'table', cx: x, cy: y, r: 42 }));
			s.append(svg('text', { class: 'table-num', x, y }, i + 1));
		});
		s.append(svg('text', { class: 'emoji', x: 150, y: 60 }, '🚶'));
		// Staff outside the room, an External card above a mat column
		s.append(svg('text', { class: 'emoji', x: 360, y: 40 }, '👼'));
		s.append(svg('text', { class: 'label', x: 360, y: 82 }, 'Staff'));
		s.append(svg('path', { class: 'ask', d: 'M 360 92 L 360 124' }));
		s.append(svg('rect', { class: 'ext', x: 322, y: 130, width: 76, height: 52, rx: 8 }));
		s.append(svg('text', { class: 'label', x: 360, y: 164, fill: '#fff' }, 'Ext'));
		s.append(svg('rect', { class: 'column', x: 322, y: 190, width: 76, height: 118, rx: 8 }));
		s.append(svg('text', { class: 'ext-label', x: 360, y: 236 }, '×2 for'));
		s.append(svg('text', { class: 'ext-label', x: 360, y: 262 }, 'new'));
		s.append(svg('text', { class: 'ext-label', x: 360, y: 288 }, 'cards'));
		box.replaceChildren(s);
	}

	// ---------------------------------------------------------------- timers
	let audio;
	function unlockAudio() {
		try {
			audio ||= new (window.AudioContext || window.webkitAudioContext)();
			if (audio.state === 'suspended') audio.resume();
		} catch (e) { audio = null; }
	}
	function chime() {
		if (!audio) return;
		const now = audio.currentTime;
		[[880, 0], [1320, 0.2], [1760, 0.4]].forEach(([freq, delay]) => {
			const osc = audio.createOscillator(), gain = audio.createGain();
			osc.frequency.value = freq;
			gain.gain.setValueAtTime(0.0001, now + delay);
			gain.gain.exponentialRampToValueAtTime(0.35, now + delay + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 1.2);
			osc.connect(gain).connect(audio.destination);
			osc.start(now + delay);
			osc.stop(now + delay + 1.3);
		});
	}

	function makeTimer(box) {
		const total = Number(box.dataset.simTimer) * 1000;
		const t = { box, section: box.closest('section'), total, left: total, endAt: 0, running: false, up: false };
		t.digits = el('span', { class: 'digits' });
		t.state = el('span', { class: 'state' });
		box.replaceChildren(t.digits, t.state);
		box.setAttribute('role', 'timer');
		drawTimer(t);
		return t;
	}
	function drawTimer(t) {
		if (t.running) t.left = Math.max(0, t.endAt - performance.now());
		if (t.running && t.left === 0) { t.running = false; t.up = true; chime(); }
		const s = Math.ceil(t.left / 1000);
		t.digits.textContent = t.up ? "TIME'S UP" : clock(s);
		t.state.textContent = t.running || t.up ? '' : t.left === t.total ? '' : 'PAUSED';
		t.box.classList.toggle('up', t.up);
		t.box.classList.toggle('crit', !t.up && s <= 30);
		t.box.classList.toggle('warn', !t.up && s > 30 && s <= 60);
	}
	function toggleTimer(t) {
		if (t.up) return;
		unlockAudio();
		if (t.running) { t.left = Math.max(0, t.endAt - performance.now()); t.running = false; }
		else {
			for (const other of timers) if (other.running) toggleTimer(other);   // one clock at a time
			t.endAt = performance.now() + t.left; t.running = true;
		}
		drawTimer(t);
	}
	function resetTimer(t) {
		Object.assign(t, { left: t.total, running: false, up: false });
		drawTimer(t);
	}
	const timerOn = section => timers.find(t => t.section === section);

	// ---------------------------------------------------------------- results chart
	function total(field) {
		const vals = tableList().map(i => count(field, i)).filter(v => v != null);
		return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
	}
	function drawChart(box) {
		const W = 640, H = 420, L = 40, R = 150, T = 30, B = 80;
		const full = PER_TABLE.full * state.tables, solo = PER_TABLE.solo * state.tables;
		const y = v => T + (H - T - B) * (1 - v / full);
		const bars = [['p2024', '2024'], ['pFinal', 'End of 2025']];
		const step = (W - L - R) / bars.length, bw = 120;
		const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Projects finished by all tables together' });
		for (let v = 0; v <= full; v += state.tables) s.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
		// The two reference lines go behind the bars; the numbers on the bars go on top
		s.append(svg('line', { class: 'ref', x1: L, x2: W - R + 8, y1: y(solo), y2: y(solo) }));
		s.append(svg('line', { class: 'ref full', x1: L, x2: W - R + 8, y1: y(full), y2: y(full) }));
		const labels = [];
		bars.forEach(([field, label], k) => {
			const cx = L + step * (k + 0.5), v = total(field);
			if (v != null && v > 0) {
				const top = y(Math.min(v, full)), r = 4, x0 = cx - bw / 2;
				// rounded at the data end only, square on the baseline
				s.append(svg('path', {
					class: 'bar' + (field === 'pFinal' ? '' : ' early'),
					d: `M ${x0} ${y(0)} V ${top + r} Q ${x0} ${top} ${x0 + r} ${top} H ${x0 + bw - r} Q ${x0 + bw} ${top} ${x0 + bw} ${top + r} V ${y(0)} Z`,
				}));
			}
			labels.push(svg('text', { class: 'value', x: cx, y: (v == null ? y(0) : y(Math.min(v, full))) - 10 }, v == null ? '–' : v));
			s.append(svg('text', { class: 'x', x: cx, y: H - B + 32 }, label));
			const per = tableList().map(i => value(field, i));
			if (per.some(p => p != null)) s.append(svg('text', { class: 'split', x: cx, y: H - B + 58 }, per.map(p => p || '–').join(' · ')));
		});
		s.append(svg('line', { class: 'axis', x1: L, x2: W - R, y1: y(0), y2: y(0) }), ...labels);
		s.append(svg('text', { class: 'ref-label', x: W - R + 14, y: y(solo) - 4 }, 'Alone: max ' + solo));
		s.append(svg('text', { class: 'ref-label', x: W - R + 14, y: y(solo) + 22 }, '(2 per table)'));
		s.append(svg('text', { class: 'ref-label full', x: W - R + 14, y: y(full) + 8 }, 'All ' + full + ' projects'));
		box.replaceChildren(s);
	}

	// ---------------------------------------------------------------- takeaway numbers
	function drawValues() {
		const left = tableList().map(i => value('c2024', i)).filter(v => v != null);
		const numbers = {
			unused: left.length ? Math.round(left.reduce((a, b) => a + b, 0) / left.length) : PER_TABLE.unused,
			solo: PER_TABLE.solo * state.tables,
			full: PER_TABLE.full * state.tables,
		};
		for (const span of document.querySelectorAll('[data-sim-value]')) span.textContent = numbers[span.dataset.simValue];
	}

	// ---------------------------------------------------------------- the Opposition
	let pick = { table: null, strike: null };
	function buildOverlay() {
		overlay = el('div', { class: 'sim-opp', hidden: '', role: 'dialog', 'aria-label': 'The Opposition' });
		document.body.append(overlay);
	}
	function drawOverlay() {
		const done = pick.table != null && pick.strike != null;
		if (done) {
			const s = STRIKES[pick.strike];
			overlay.replaceChildren(el('div', { class: 'strike' },
				el('img', { src: CARDS + s.img, alt: 'Opposition card: ' + s.name }),
				el('div', {},
					el('h1', {}, '😈 OPPOSITION STRIKES'),
					el('h2', {}, 'Table ' + (pick.table + 1) + ': ' + s.name + ' ', el('span', { class: 'badge ' + s.type }, s.type.toUpperCase())),
					el('p', {}, strikeEffect(s)),
					el('button', { type: 'button', class: 'undo', onclick: clicked(undoStrike) }, 'Undo this strike')),
			));
			return;
		}
		const tables = el('div', { class: 'row' }, ...tableList().map(i => el('button', {
			type: 'button', class: pick.table === i ? 'chosen' : '',
			...(state.struck[i] != null ? { disabled: '', title: 'Already struck' } : {}),
			onclick: clicked(() => choose('table', i)),
		}, 'Table ' + (i + 1))));
		const cards = el('div', { class: 'row' }, ...STRIKES.map((s, k) => el('button', {
			type: 'button', class: pick.strike === k ? 'chosen' : '',
			onclick: clicked(() => choose('strike', k)),
		}, el('span', { class: 'badge ' + s.type }, s.type.toUpperCase()), '😈 ' + s.name)));
		const free = tableList().some(i => state.struck[i] == null);
		overlay.replaceChildren(
			el('h2', {}, '😈 The Opposition'),
			free ? tables : el('p', { class: 'hint' }, 'Every table has been struck.'),
			free ? cards : '',
			el('p', { class: 'hint' }, 'Pick a table and a card. Esc closes; the timer keeps running.'));
	}
	function choose(what, i) {
		pick[what] = pick[what] === i ? null : i;
		if (pick.table != null && pick.strike != null) state.struck[pick.table] = pick.strike;
		drawOverlay();
	}
	function undoStrike() {
		state.struck[pick.table] = null;
		pick = { table: null, strike: null };
		drawOverlay();
	}
	function openOverlay() {
		pick = { table: null, strike: null };
		drawOverlay();
		overlay.hidden = false;
	}
	const closeOverlay = () => { overlay.hidden = true; };

	// ---------------------------------------------------------------- settings (the gear)
	function buildSettings() {
		gear = el('button', { type: 'button', class: 'sim-gear', title: 'Simulation settings and shortcuts',
			'aria-expanded': 'false', onclick: clicked(() => toggleSettings()) }, '⚙');
		panel = el('div', { class: 'sim-settings', hidden: '' });
		document.body.append(gear, panel);
		document.addEventListener('pointerdown', e => {
			if (!panel.hidden && !panel.contains(e.target) && e.target !== gear) toggleSettings(false);
		});
	}
	function drawSettings() {
		const seg = el('div', { class: 'seg' }, ...[3, 4].map(n => el('button', {
			type: 'button', 'aria-pressed': String(state.tables === n),
			onclick: clicked(() => { state.tables = n; refresh(); drawSettings(); }),
		}, n + ' tables')));
		const keys = el('dl', {}, ...SHORTCUTS.flatMap(([k, what]) => [el('dt', {}, el('kbd', {}, k)), el('dd', {}, what)]));
		const clear = el('button', { type: 'button', class: 'clear', onclick: clicked(() => {
			if (!confirm('Clear every number, DONE tile, strike and timer?')) return;
			state.done.fill(false); state.values = {}; state.struck.fill(null);
			timers.forEach(resetTimer); elapsedStart = null;
			document.querySelectorAll('[data-sim-inputs]').forEach(drawInputs);
			refresh();
		}) }, 'Clear all simulation data');
		panel.replaceChildren(el('h4', {}, 'Tables in the room'), seg, el('h4', {}, 'Shortcuts (simulation slides only)'), keys, clear);
	}
	function toggleSettings(open = panel.hidden) {
		if (open) drawSettings();
		panel.hidden = !open;
		gear.setAttribute('aria-expanded', String(open));
	}

	// ---------------------------------------------------------------- drawing everything that depends on the numbers
	function refreshNumbers() {
		document.querySelectorAll('[data-sim-chart]').forEach(drawChart);
		drawValues();
	}
	function refresh() {
		document.querySelectorAll('[data-sim-status]').forEach(drawStatus);
		document.querySelectorAll('[data-sim-room]').forEach(drawRoom);
		// Number boxes: redraw only when the table count changed, so typing never loses the focus
		document.querySelectorAll('[data-sim-inputs]').forEach(box => {
			if (box.childElementCount !== expectedCells(box)) drawInputs(box);
		});
		refreshNumbers();
		drawElapsed();
		if (!overlay.hidden) drawOverlay();
	}
	function expectedCells(box) {
		const n = box.dataset.simInputs.split(/\s+/).length;
		return (n + 1) * (state.tables + 1);
	}

	// ---------------------------------------------------------------- keys
	function onKey(e) {
		const slide = deck.getCurrentSlide();
		if (!slide || !slide.classList.contains('sim') || e.ctrlKey || e.metaKey || e.altKey) return;
		const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };

		if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) {
			if (e.key === 'Escape') { e.target.blur(); stop(); }
			if (e.key === 'Enter') {
				const boxes = [...slide.querySelectorAll('[data-sim-inputs] input')];
				const next = boxes[boxes.indexOf(e.target) + 1];
				next ? next.focus() : e.target.blur();
				stop();
			}
			return;
		}
		const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

		if (!overlay.hidden) {
			if (key === 'Escape' || key === 'o') { closeOverlay(); stop(); return; }
			if (key !== ' ' && key !== 'r') { stop(); return; }   // no slide changes under the overlay
		}
		if (!panel.hidden && key === 'Escape') { toggleSettings(false); stop(); return; }

		const timer = timerOn(slide);
		if (timer && key === ' ' && !e.shiftKey) { toggleTimer(timer); stop(); return; }
		if (timer && key === 'r') { resetTimer(timer); stop(); return; }
		if (slide.hasAttribute('data-opposition') && key === 'o') { openOverlay(); stop(); return; }
		if (slide.querySelector('[data-sim-elapsed]')) {
			if (key === 't') { elapsedShown = !elapsedShown; drawElapsed(); stop(); return; }
			if (key === 'r') { elapsedStart = performance.now(); drawElapsed(); stop(); return; }
		}
	}

	// ---------------------------------------------------------------- slide changes
	function onSlide() {
		const slide = deck.getCurrentSlide();
		const on = !!slide && slide.classList.contains('sim');
		document.body.classList.toggle('sim-on', on);
		if (!on && panel) toggleSettings(false);
		if (!slide || !slide.hasAttribute('data-opposition')) closeOverlay();
		if (slide && slide.querySelector('[data-sim-elapsed]') && elapsedStart == null) elapsedStart = performance.now();
		// A running timer keeps going while you look back, but stops once you move past its slide
		const here = deck.getIndices(slide).h;
		for (const t of timers) if (t.running && deck.getIndices(t.section).h < here) toggleTimer(t);
	}

	return {
		id: 'CollabSim',
		init(reveal) {
			deck = reveal;
			sections = [...deck.getRevealElement().querySelectorAll('section.sim')];
			sections.forEach(addHeader);
			timers = [...deck.getRevealElement().querySelectorAll('[data-sim-timer]')].map(makeTimer);
			buildOverlay();
			buildSettings();
			document.querySelectorAll('[data-sim-inputs]').forEach(drawInputs);
			refresh();

			window.addEventListener('keydown', onKey, true);   // before reveal.js, which listens on document
			deck.on('ready', onSlide);
			deck.on('slidechanged', onSlide);
			setInterval(() => { timers.forEach(t => t.running && drawTimer(t)); if (elapsedShown) drawElapsed(); }, 100);
		},
	};
})();
