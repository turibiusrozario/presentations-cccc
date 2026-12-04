# presentations.crosscampusclimatecoalition.org

Static site (GitHub Pages). Pick modules, drag them into order, present. Slides are reveal.js 0.19.0 (in `vendor/`).

- `index.html` + `assets/js/landing.js`: the module list, the slide list (Edit, Expand all on built-in modules) and the "Create my own slide" editor (`assets/js/markdown.js`: `# title`, lists, `*bold*`, `_italic_`, `~~strike~~`, `` `code` ``)
- `present.html` + `assets/js/present.js`: builds one deck from `?m=id1,id2,...`
- `assets/css/`: `site.css` (list page), `deck.css` (palette + deck styles), `templates.css` (slide templates)
- `modules/<id>/`: one module each

## Add a module

1. Make `modules/<id>/` with:
   - `slides.html`: one `<section>` per slide (flat, no nested sections)
   - `module.json`: `{ "title": "...", "description": "..." }`
2. Add `"<id>"` to `modules/index.json` (its order there is the default order on the page).

Files named in `slides.html` are relative to the module's folder (`<img src="photo.jpg">`).

Titles: give a slide's title `class="slide-title"` (`<h2 class="slide-title">`) and it is pinned top-left, the same in every module (size and corner: the `--title-*` variables in `assets/css/templates.css`; a title drawn in SVG can use them too, see `boston-map-aldrich/social.css`). A slide that is only a title is a cover and stays centered (`<section class="title">`).

Slide names: put `data-title="..."` on a `<section>` to name it in the list page's slide list. Modules with more than one slide have an Edit button (and Expand all / Collapse all above the list) to leave slides out and move them up or down within the module; the choice is kept in the browser and shows in the URL as `?m=id~3.1` (only those slides, in that order). Without `data-title`, the slide's heading or first words are used.
For an animation, add to `module.json`: `"styles": ["x.css"]`, `"scripts": ["x.js"]`, `"plugins": ["GlobalName"]`
(a reveal.js plugin that `x.js` puts on `window`; see `modules/story-of-ml/`).

`modules/_parked/` holds finished modules that are not listed. To use one, move its folder up into `modules/` and add it to `index.json`.

## Run locally

    python3 -m http.server 8000

then open http://localhost:8000/ (opening the files directly does not work: pages fetch the modules).

## Deploy

GitHub Pages, "Deploy from a branch", `main`, `/ (root)`. `CNAME` holds the domain; `.nojekyll` turns Jekyll off.
