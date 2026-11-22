/* network.js: the animation on slide 2 (Me and everyone around me).
 *
 * "step" is how far the story is. Step 1 plays by itself when the slide appears;
 * each of the five clicks (the empty <span class="fragment"> in index.html) is the next step:
 *   1  circles drop in from the top and line up; "Me" rises from the bottom
 *   2  "Me" goes to the centre, the big circles surround it
 *   3  the three small circles come in close to "Me"
 *   4  "Information" and "Empowerment" appear; the small circles (and "Me") are highlighted
 *   5  "Me" and the small circles grow to the size of the others; the words fade out
 *   6  all of them spread out into a network, with links between neighbours and cross ties
 * Clicking back plays the story backwards.
 *
 * To change the story, you will mostly edit the lists below:
 *   POSE    where each circle is after each step
 *   SIZE    how big each circle is after each step
 *   TIMING  when each circle starts to move, and how long it takes
 *   LINKS   which circles are linked at the end
 * Places are [x, y] on the slide, which is 1280 wide and 720 high (0, 0 is the top left).
 */
window.NetworkAnimation = (function () {
	'use strict';

	const CENTRE = [640, 322];
	const RING = 225;    // distance from the centre to the big circles
	const INNER = 80;    // ... to the small circles when they arrive next to "Me" (they are tiny then)
	const GROWN = 140;   // ... to the small circles once they have grown (so that nothing overlaps)
	const FAR = 800;     // ... when they are waiting outside the slide

	// A place is either spot(x, y), or ring(angle, distance from the centre).
	// The angle is in degrees, clockwise from the top: 0 = top, 90 = right, 180 = bottom, 270 = left.
	// Between two ring places a circle travels along the ring; otherwise in a straight line.
	const spot = (x, y) => ({ x, y });
	const ring = (a, r = RING) => ({ a, r });

	// A circle with no entry for a step stays where it was in the step before.
	// Step 0 is "waiting outside the slide". Step 6 is the final network.
	const POSE = {
		policy:     { 0: spot(240, -120),  1: spot(240, 100),  2: ring(288), 6: spot(210, 140) },
		energy:     { 0: spot(440, -120),  1: spot(440, 100),  2: ring(216), 6: spot(260, 560) },
		home:       { 0: spot(640, -120),  1: spot(640, 100),  2: ring(0),   6: spot(900, 105) },
		retirees:   { 0: spot(840, -120),  1: spot(840, 100),  2: ring(144), 6: spot(920, 520) },
		etc:        { 0: spot(1040, -120), 1: spot(1040, 100), 2: ring(72),  6: spot(1090, 300) },
		me:         { 0: spot(640, 820),   1: spot(640, 560),  2: spot(...CENTRE) },
		highschool: { 0: ring(180, FAR),   3: ring(180, INNER), 5: ring(180, GROWN), 6: spot(600, 552) },
		undergrads: { 0: ring(252, FAR),   3: ring(252, INNER), 5: ring(252, GROWN), 6: spot(330, 350) },
		youths:     { 0: ring(324, FAR),   3: ring(324, INNER), 5: ring(324, GROWN), 6: spot(520, 90) },
	};

	// 1 = full size (the big circles). "Me" and the small circles start small and grow in step 5.
	const SMALL = 0.39;        // half of what they used to be
	const SMALL_TEXT = 8;      // the words in the small circles, in pixels (the words in a big circle are 18)
	const SIZE = {
		me:         { 0: SMALL, 5: 1 },
		highschool: { 0: SMALL, 5: 1 },
		undergrads: { 0: SMALL, 5: 1 },
		youths:     { 0: SMALL, 5: 1 },
	};

	// For the move INTO a step: circle -> [wait in ms, travel time in ms]
	const TIMING = {
		1: { policy: [0, 1500], energy: [120, 1500], home: [240, 1500], retirees: [360, 1500], etc: [480, 1500], me: [0, 1700] },
		2: { me: [0, 1600], policy: [0, 1700], energy: [100, 1700], home: [200, 1700], retirees: [300, 1700], etc: [400, 1700] },
		3: { highschool: [0, 1800], undergrads: [250, 1800], youths: [500, 1800] },
		5: { highschool: [0, 1000], undergrads: [0, 1000], youths: [0, 1000] },
		6: { home: [0, 1800], etc: [80, 1800], retirees: [160, 1800], highschool: [240, 1800],
		     energy: [320, 1800], undergrads: [400, 1800], policy: [480, 1800], youths: [560, 1800] },   // "me" stays
	};
	const SIZE_TIMING = { 5: [0, 1000] };   // for the growing: step -> [wait, time]

	// The links at the end: pairs of circles. Neighbours, plus a few cross ties.
	const LINK_LIST = [
		['me', 'youths'], ['me', 'undergrads'], ['me', 'highschool'], ['me', 'home'], ['me', 'retirees'], ['me', 'etc'],
		['undergrads', 'policy'], ['undergrads', 'energy'], ['policy', 'youths'], ['youths', 'home'],
		['home', 'etc'], ['etc', 'retirees'], ['retirees', 'highschool'], ['highschool', 'energy'],
		['undergrads', 'highschool'], ['youths', 'undergrads'],
	];
	const LINKS = { step: 6, wait: 1400, each: 80, duration: 600, retract: 350 };

	const FIRST_STEP_DELAY = 600;   // ms after the slide appears, before step 1 starts
	const DEFAULT_TIME = [0, 1400];
	const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // slow, fast, slow
	const mix = (a, b, t) => a + (b - a) * t;

	let slide, svg, nodes, links, step = 0, entered = false;

	// ------------------------------------------------------------------ where a circle is
	function lookup(table, id, s, fallback) {
		const list = table[id];
		if (!list) return fallback;
		for (let n = s; n >= 0; n--) if (list[n] !== undefined) return list[n];
		return fallback;
	}
	const pose = (id, s) => lookup(POSE, id, s);
	const size = (id, s) => lookup(SIZE, id, s, 1);
	function toXY(p) {
		if (p.a === undefined) return [p.x, p.y];
		const rad = p.a * Math.PI / 180;
		return [CENTRE[0] + p.r * Math.sin(rad), CENTRE[1] - p.r * Math.cos(rad)];
	}
	const place = (el, p) => { const [x, y] = toXY(p); el.style.transform = 'translate(' + x + 'px, ' + y + 'px)'; };
	function where(el) {   // where the circle is right now, even in the middle of a move
		const m = new DOMMatrix(getComputedStyle(el).transform);
		return spot(m.m41, m.m42);
	}
	function between(a, b, t) {
		if (a.a !== undefined && b.a !== undefined) return toXY(ring(mix(a.a, b.a, t), mix(a.r, b.r, t)));
		const p = toXY(a), q = toXY(b);
		return [mix(p[0], q[0], t), mix(p[1], q[1], t)];
	}
	const samePlace = (a, b) => toXY(a).every((v, i) => Math.abs(v - toXY(b)[i]) < 0.5);

	// ------------------------------------------------------------------ moving
	function glide(el, from, to, wait, time) {
		const points = [];
		const N = 48;
		for (let i = 0; i <= N; i++) {
			const [x, y] = between(from, to, ease(i / N));
			points.push({ transform: 'translate(' + x + 'px, ' + y + 'px)', offset: i / N });
		}
		place(el, to);   // where it ends up; the animation below only decides how it gets there
		el.animate(points, { duration: time, delay: wait, easing: 'linear', fill: 'backwards' });
	}
	// The words in a small circle are not made as small as the circle (they would be unreadable):
	// they are scaled up a little against it, back to 1 once the circle is full size.
	const labelScale = s => Math.max(1, SMALL_TEXT / (18 * s));
	function resize(node, s) {
		node.size.style.transform = 'scale(' + s + ')';
		node.label.style.transform = 'scale(' + labelScale(s) + ')';
	}
	function grow(node, from, to, wait, time) {
		const options = { duration: time, delay: wait, easing: 'ease-in-out', fill: 'backwards' };
		resize(node, to);
		node.size.animate([{ transform: 'scale(' + from + ')' }, { transform: 'scale(' + to + ')' }], options);
		node.label.animate([{ transform: 'scale(' + labelScale(from) + ')' }, { transform: 'scale(' + labelScale(to) + ')' }], options);
	}
	const currentScale = el => new DOMMatrix(getComputedStyle(el).transform).a;

	// Show the story as it is after `to` steps. `animate`: play the move, or jump there.
	function show(to, animate) {
		const from = step;
		step = to;
		const forward = to > from;
		const moving = animate && Math.abs(to - from) === 1;
		const leaving = forward ? to : from;   // the timing belongs to the later step of the two

		for (const node of nodes) {
			const a = pose(node.id, from), b = pose(node.id, to);
			const sa = size(node.id, from), sb = size(node.id, to);
			if (!moving) {
				node.el.getAnimations().forEach(x => x.cancel());
				node.size.getAnimations().forEach(x => x.cancel());
				node.label.getAnimations().forEach(x => x.cancel());
				place(node.el, b);
				resize(node, sb);
				continue;
			}
			if (!samePlace(a, b)) {
				const start = node.el.getAnimations().length ? where(node.el) : a;   // from where it is now, if still moving
				node.el.getAnimations().forEach(x => x.cancel());
				let [wait, time] = (TIMING[leaving] || {})[node.id] || DEFAULT_TIME;
				if (!forward && from === LINKS.step) wait += LINKS.retract;   // links go first
				glide(node.el, start, b, wait, time);
			}
			if (sa !== sb) {
				const start = currentScale(node.size);
				node.size.getAnimations().forEach(x => x.cancel());
				node.label.getAnimations().forEach(x => x.cancel());
				const [wait, time] = SIZE_TIMING[leaving] || DEFAULT_TIME;
				grow(node, start, sb, wait, time);
			}
		}

		showLinks(to >= LINKS.step, moving && (to >= LINKS.step) !== (from >= LINKS.step));
		svg.classList.toggle('has-text', to === 4);  // the words top right (fade in and out: network.css)
		svg.classList.toggle('has-halo', to === 4);  // the glow round the small circles
	}

	// ------------------------------------------------------------------ step 6: the links
	function makeLinks() {
		const group = svg.querySelector('.links');
		return LINK_LIST.map(([id, other]) => {
			const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
			const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
			el.classList.add('link');
			el.appendChild(line);
			group.appendChild(el);
			// A line centred on the middle between its two circles and turned to point at them.
			// It runs from centre to centre; the circles are drawn on top, so only the gap shows.
			const a = toXY(pose(id, LINKS.step)), b = toXY(pose(other, LINKS.step));
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
			const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
			el.setAttribute('transform', 'translate(' + (a[0] + b[0]) / 2 + ' ' + (a[1] + b[1]) / 2 + ') rotate(' + angle + ')');
			line.setAttribute('x1', -length / 2);
			line.setAttribute('x2', length / 2);
			return { line };
		});
	}
	function showLinks(visible, animate) {
		const hidden = { transform: 'scaleX(0)', opacity: 0 };
		const shown = { transform: 'scaleX(1)', opacity: 1 };
		links.forEach((link, i) => {
			link.line.getAnimations().forEach(x => x.cancel());
			Object.assign(link.line.style, visible ? shown : hidden);
			if (!animate) return;
			const frames = visible
				? [hidden, { opacity: 1, offset: 0.1 }, shown]   // grows from the middle outwards
				: [shown, hidden];
			link.line.animate(frames, {
				duration: visible ? LINKS.duration : LINKS.retract,
				delay: visible ? LINKS.wait + i * LINKS.each : 0,
				easing: 'ease-in-out',
				fill: 'backwards',
			});
		});
	}

	// ------------------------------------------------------------------ hooking into reveal.js
	const stepNow = () => 1 + slide.querySelectorAll('.fragment.visible').length;
	function sync(animate) {
		if (!entered) return;
		const to = stepNow();
		if (to !== step) show(to, animate);
	}
	function enter() {
		if (entered) { sync(false); return; }   // been here before: take the story as it was left
		entered = true;
		setTimeout(() => show(stepNow(), true), FIRST_STEP_DELAY);
	}

	return {
		id: 'network',
		init(deck) {
			slide = document.getElementById('network');
			svg = slide.querySelector('svg');
			nodes = Array.from(svg.querySelectorAll('.node')).map((el, i) => {
				el.querySelector('.bob').style.animationDelay = -i * 0.8 + 's';   // so they do not all drift in step
				return { id: el.dataset.id, el, size: el.querySelector('.size'), label: el.querySelector('text') };
			});
			links = makeLinks();
			show(0, false);
			showLinks(false, false);

			const clicked = e => { if (slide.contains(e.fragment)) sync(true); };
			deck.on('fragmentshown', clicked);
			deck.on('fragmenthidden', clicked);
			deck.on('slidechanged', e => { if (e.currentSlide === slide) enter(); });
			deck.on('ready', () => { if (deck.getCurrentSlide() === slide) enter(); });
		},
	};
})();
