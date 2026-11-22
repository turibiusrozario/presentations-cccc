/* intro.js: the animation on slide 1 (the circles).
 *
 * The slide has five invisible clicks (the empty <span class="fragment"> in index.html).
 * "step" is how far the story is: 1 = blank slide, 2 = after the first click, ... 6 = after the fifth.
 * Clicking back plays the story backwards.
 *
 * To change the story, you will mostly edit the three lists below:
 *   POSE    where each circle is after each step
 *   TIMING  when each circle starts to move, and how long it takes
 *   ARC     circles that fly along a curve instead of a straight line
 * Places are [x, y] on the slide, which is 1280 wide and 720 high (0, 0 is the top left).
 */
window.IntroAnimation = (function () {
	'use strict';

	// A circle with no entry for a step stays where it was in the step before.
	// Outside the slide (x < 0, x > 1280, y > 720) means "waiting off screen".
	const POSE = {
		turibius:  { 1: [640, 860],  2: [640, 380],  5: [430, 380],  6: [350, 380] },
		project1:  { 1: [1400, 175], 2: [1040, 175] },
		project2:  { 1: [1400, 375], 2: [1040, 375] },
		project3:  { 1: [1400, 575], 2: [1040, 575] },
		someone2:  { 1: [-140, 275],  4: [130, 275],   5: [700, 275],   6: [870, 270] },
		someone3:  { 1: [-140, 475], 4: [130, 475],  5: [700, 475],  6: [870, 575] },
		technical: { 1: [-160, 380], 5: [150, 380] },
	};

	// For the move INTO a step: circle -> [wait in ms, travel time in ms]
	const TIMING = {
		2: { turibius: [0, 1500], project1: [100, 1500], project2: [250, 1500], project3: [400, 1500] },
		4: { someone2: [0, 1500], someone3: [200, 1500] },
		5: { turibius: [0, 2200], someone2: [0, 1900], someone3: [150, 1900], technical: [300, 1700] },
		6: { turibius: [0, 1200], someone2: [0, 1200], someone3: [100, 1200] },
	};

	// A curve from the old place to the new one: c1 is where the curve is pulled to near the start,
	// c2 near the end (offsets in pixels). Here: up first, then left, then down.
	const ARC = {
		5: { turibius: { c1: [10, -500], c2: [0, -190] } },
	};

	// Step 3: the projects run at Turibius and bounce back
	const BUMP = { step: 3, duration: 1500, stagger: 180, contact: 0.36 };

	// Step 6: the connections grow after the circles have arrived
	const LINKS = { step: 6, wait: 1100, duration: 600, retract: 350 };

	const DEFAULT_TIME = [0, 1400];
	const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);   // slow, fast, slow
	const mix = (a, b, t) => a + (b - a) * t;

	let slide, nodes, links, step = 1;

	// ------------------------------------------------------------------ where a circle is
	function pose(id, s) {
		const list = POSE[id];
		for (let n = s; n >= 1; n--) if (list[n]) return list[n];
		return list[1];
	}
	const same = (a, b) => a[0] === b[0] && a[1] === b[1];
	const place = (el, p) => { el.style.transform = 'translate(' + p[0] + 'px, ' + p[1] + 'px)'; };
	function where(el) {   // where the circle is right now, even in the middle of a move
		const m = new DOMMatrix(getComputedStyle(el).transform);
		return [m.m41, m.m42];
	}

	// ------------------------------------------------------------------ moving
	function glide(node, from, to, wait, time, arc) {
		const el = node.el;
		const points = [];
		const N = 48;
		for (let i = 0; i <= N; i++) {
			const t = ease(i / N);
			let x, y;
			if (arc) {
				const c1 = [from[0] + arc.c1[0], from[1] + arc.c1[1]];
				const c2 = [to[0] + arc.c2[0], to[1] + arc.c2[1]];
				const u = 1 - t;
				x = u * u * u * from[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * to[0];
				y = u * u * u * from[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * to[1];
			} else {
				x = mix(from[0], to[0], t);
				y = mix(from[1], to[1], t);
			}
			points.push({ transform: 'translate(' + x + 'px, ' + y + 'px)', offset: i / N });
		}
		place(el, to);   // where it ends up; the animation below only decides how it gets there
		el.animate(points, { duration: time, delay: wait, easing: 'linear', fill: 'backwards' });
	}

	// Show the story as it is after `to` clicks. `animate`: play the move, or jump there.
	function show(to, animate) {
		const from = step;
		step = to;
		const forward = to > from;
		const moving = animate && Math.abs(to - from) === 1;
		const leaving = forward ? to : from;   // the timing and curves belong to the later step of the two

		for (const node of nodes) {
			const a = pose(node.id, from);
			const b = pose(node.id, to);
			if (!moving) {
				node.el.getAnimations().forEach(x => x.cancel());
				place(node.el, b);
				continue;
			}
			if (same(a, b)) continue;
			const start = where(node.el);   // from where it is now, if it was still moving
			node.el.getAnimations().forEach(x => x.cancel());
			let [wait, time] = (TIMING[leaving] || {})[node.id] || DEFAULT_TIME;
			if (!forward && from === LINKS.step) wait += LINKS.retract;   // connections go first
			let arc = (ARC[leaving] || {})[node.id];
			if (arc && !forward) arc = { c1: arc.c2, c2: arc.c1 };
			glide(node, start, b, wait, time, arc);
		}

		showLinks(to >= LINKS.step, moving && (to >= LINKS.step) !== (from >= LINKS.step));
		if (moving && forward && to === BUMP.step) bump();
	}

	// ------------------------------------------------------------------ step 3: run at Turibius, bounce back
	function bump() {
		const target = pose('turibius', BUMP.step);
		const r = radius('turibius');
		nodes.filter(n => n.id.startsWith('project')).forEach((node, i) => {
			const p = pose(node.id, BUMP.step);
			const dx = target[0] - p[0], dy = target[1] - p[1];
			const dist = Math.hypot(dx, dy);
			const ux = dx / dist, uy = dy / dist;
			const travel = dist - r - radius(node.id) - 6;   // until they (almost) touch
			const at = k => 'translate(' + ux * travel * k + 'px, ' + uy * travel * k + 'px)';
			const wait = i * BUMP.stagger;
			node.bump.animate([
				{ transform: at(0), offset: 0, easing: 'cubic-bezier(.5, 0, .9, .6)' },              // runs at Turibius
				{ transform: at(1), offset: BUMP.contact, easing: 'cubic-bezier(.2, .6, .4, 1)' },   // touch
				{ transform: at(-0.12), offset: 0.64, easing: 'ease-in-out' },                       // rebounds past its place
				{ transform: at(0.04), offset: 0.82, easing: 'ease-in-out' },
				{ transform: at(0), offset: 1 },
			], { duration: BUMP.duration, delay: wait });
			// Turibius is pushed back a little, at the moment of contact
			const push = 'translate(' + ux * 10 + 'px, ' + uy * 10 + 'px)';
			nodeOf('turibius').bump.animate([
				{ transform: 'translate(0px, 0px)', easing: 'ease-out' },
				{ transform: push, offset: 0.3, easing: 'ease-in-out' },
				{ transform: 'translate(0px, 0px)' },
			], { duration: 450, delay: wait + BUMP.contact * BUMP.duration, composite: 'add' });
		});
	}
	const nodeOf = id => nodes.find(n => n.id === id);
	const radius = id => nodeOf(id).el.querySelector('circle').r.baseVal.value;

	// ------------------------------------------------------------------ step 6: the connections
	function layOutLinks() {
		// Each connection is a line, centred on the middle between its two circles and turned to point at them.
		// It runs from centre to centre; the circles are drawn on top, so only the gap shows.
		for (const link of links) {
			const a = pose(link.a, LINKS.step), b = pose(link.b, LINKS.step);
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
			const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
			link.el.setAttribute('transform', 'translate(' + (a[0] + b[0]) / 2 + ' ' + (a[1] + b[1]) / 2 + ') rotate(' + angle + ')');
			link.line.setAttribute('x1', -length / 2);
			link.line.setAttribute('x2', length / 2);
		}
	}
	function showLinks(visible, animate) {
		const hidden = { transform: 'scaleX(0)', opacity: 0 };
		const shown = { transform: 'scaleX(1)', opacity: 1 };
		for (const link of links) {
			link.line.getAnimations().forEach(x => x.cancel());
			Object.assign(link.line.style, visible ? shown : hidden);
			if (!animate) continue;
			const frames = visible
				? [hidden, { opacity: 1, offset: 0.1 }, shown]   // grows from the middle outwards
				: [shown, hidden];
			link.line.animate(frames, {
				duration: visible ? LINKS.duration : LINKS.retract,
				delay: visible ? LINKS.wait : 0,
				easing: 'ease-in-out',
				fill: 'backwards',
			});
		}
	}

	// ------------------------------------------------------------------ hooking into reveal.js
	function stepNow() {
		return 1 + slide.querySelectorAll('.fragment.visible').length;
	}
	function sync(animate) {
		const to = stepNow();
		if (to !== step) show(to, animate);
	}

	return {
		id: 'intro',
		init(deck) {
			slide = document.getElementById('intro');
			nodes = Array.from(slide.querySelectorAll('.node')).map((el, i) => {
				const bob = el.querySelector('.bob');
				bob.style.animationDelay = -i * 0.9 + 's';   // so they do not all drift in step
				return { id: el.dataset.id, el, bump: el.querySelector('.bump') };
			});
			links = Array.from(slide.querySelectorAll('.link')).map(el => (
				{ el, a: el.dataset.a, b: el.dataset.b, line: el.querySelector('line') }));
			layOutLinks();
			show(1, false);
			step = 1;
			showLinks(false, false);

			const clicked = e => { if (slide.contains(e.fragment)) sync(true); };
			deck.on('fragmentshown', clicked);
			deck.on('fragmenthidden', clicked);
			deck.on('slidechanged', () => sync(false));   // arriving from elsewhere: take the story as it was left
			deck.on('ready', () => sync(false));
		},
	};
})();
