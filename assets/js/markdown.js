/* markdown.js: turns the text of "Create my own slide" into reveal.js <section>s.
 *
 *   # Title            starts a slide (each # starts the next one; # is optional for the first)
 *   - item / 1. item   bullet / numbered list
 *   ![alt](img:ID)     an image from the editor (ID is its key in `images`); a web or relative path also works
 *   anything else      a paragraph
 * Inside any text:  *bold*  (or **bold**)   _italic_   ~~strikethrough~~   `code`   \* \_ \~ \` for the plain character.
 *   A mark opens at the start of a word and closes at the end of one, so snake_case and 2 * 3 * 4 are left alone.
 *
 * Layout of one slide:
 *   title only                    title slide, centred (every other title is pinned top-left)
 *   title + image                 title, image centred under it
 *   list + image                  image on the left, text on the right (the title, if any, above both)
 *   title and/or list, no image   plain slide
 *   image only                    the image fills the slide
 * One image per slide: the first one wins.
 */
const CCCMarkdown = (function () {
	'use strict';

	const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	// A mark opens before a non-space and closes after one, and sits at the edge of a word (so snake_case is left alone)
	const BOLD2 = /(^|[^*\p{L}\p{N}])\*\*([^\s*](?:[^*]*?[^\s*])?)\*\*(?![*\p{L}\p{N}])/gu;
	const BOLD = /(^|[^*\p{L}\p{N}])\*([^\s*](?:[^*]*?[^\s*])?)\*(?![*\p{L}\p{N}])/gu;
	const ITALIC = /(^|[^_\p{L}\p{N}])_([^\s_](?:[^_]*?[^\s_])?)_(?![_\p{L}\p{N}])/gu;
	const STRIKE = /(^|[^~\p{L}\p{N}])~~([^\s~](?:[^~]*?[^\s~])?)~~(?![~\p{L}\p{N}])/gu;
	const inline = s => {
		const kept = [];   // code and escaped characters are set aside, so no mark inside them is read
		const keep = html => '\u0001' + (kept.push(html) - 1) + '\u0002';
		return esc(s)
			.replace(/`([^`]+)`/g, (_, code) => keep('<code>' + code + '</code>'))
			.replace(/\\([\\*_~`])/g, (_, c) => keep(c))
			.replace(BOLD2, '$1<b>$2</b>')
			.replace(BOLD, '$1<b>$2</b>')
			.replace(ITALIC, '$1<i>$2</i>')
			.replace(STRIKE, '$1<s>$2</s>')
			.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[i]);
	};

	function parse(markdown) {
		const slides = [];
		let slide = null, list = null;
		const open = () => slide || (slide = { title: null, blocks: [], image: null });
		const close = () => { if (slide) slides.push(slide); slide = null; list = null; };

		for (const raw of String(markdown).replace(/\r/g, '').split('\n')) {
			const line = raw.trim();
			let m;
			if (!line) { list = null; continue; }
			if ((m = line.match(/^#+\s*(.*)$/))) {
				close();
				open().title = m[1];
			} else if ((m = line.match(/^[-*]\s+(.*)$/))) {
				if (!list || list.type !== 'ul') { list = { type: 'ul', items: [] }; open().blocks.push(list); }
				list.items.push(m[1]);
			} else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) {
				if (!list || list.type !== 'ol') { list = { type: 'ol', items: [] }; open().blocks.push(list); }
				list.items.push(m[1]);
			} else if ((m = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) {
				if (!open().image) slide.image = { alt: m[1], src: m[2] };
				list = null;
			} else {
				open().blocks.push({ type: 'p', text: line });
				list = null;
			}
		}
		close();
		return slides;
	}

	function source(src, images) {
		if (src.startsWith('img:')) return (images || {})[src.slice(4)] || null;
		return /^(https?:\/\/|data:image\/|[\w./-]+$)/.test(src) && !src.includes('..') ? src : null;
	}

	function blockHTML(b) {
		if (b.type === 'p') return `<p>${inline(b.text)}</p>`;
		return `<${b.type}>${b.items.map(i => `<li>${inline(i)}</li>`).join('')}</${b.type}>`;
	}

	function slideHTML(s, images) {
		const src = s.image && source(s.image.src, images);
		const img = src ? `<img src="${esc(src)}" alt="${esc(s.image.alt)}">` : '';
		const hasList = s.blocks.some(b => b.type !== 'p');
		const text = s.blocks.map(blockHTML).join('');
		const heading = tag => (s.title ? `<${tag} class="slide-title">${inline(s.title)}</${tag}>` : '');

		if (img && hasList) return `<section class="split custom">${heading('h2')}${img}<div>${text}</div></section>`;
		if (img && !text) return `<section class="figure custom">${heading('h2')}${img}</section>`;
		if (img) return `<section class="custom">${heading('h2')}${img}${text}</section>`;
		if (s.title && !text) return `<section class="title custom"><h1>${inline(s.title)}</h1></section>`;
		return `<section class="custom">${heading('h2')}${text}</section>`;
	}

	return {
		parse,
		render: (markdown, images) => parse(markdown).map(s => slideHTML(s, images)).join('\n'),
		count: markdown => parse(markdown).length,
	};
})();
