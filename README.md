# presentations.crosscampusclimatecoalition.org

Static site (GitHub Pages). Pick modules, drag them into order, present. Slides are reveal.js 0.19.0 (in `vendor/`).

- `index.html` + `assets/js/landing.js`: the module list and the "Create my own slide" editor
- `present.html` + `assets/js/present.js`: builds one deck from `?m=id1,id2,...`
- `assets/css/`: `site.css` (list page), `deck.css` (palette + deck styles), `templates.css` (slide templates)
- `modules/<id>/`: one module each

## Add a module

1. Make `modules/<id>/` with:
   - `slides.html`: one `<section>` per slide (flat, no nested sections)
   - `module.json`: `{ "title": "...", "description": "..." }`
2. Add `"<id>"` to `modules/index.json` (its order there is the default order on the page).

Files named in `slides.html` are relative to the module's folder (`<img src="photo.jpg">`).
For an animation, add to `module.json`: `"styles": ["x.css"]`, `"scripts": ["x.js"]`, `"plugins": ["GlobalName"]`
(a reveal.js plugin that `x.js` puts on `window`; see `modules/story-of-ml/`).

`modules/_parked/` holds finished modules that are not listed. To use one, move its folder up into `modules/` and add it to `index.json`.

## Run locally

    python3 -m http.server 8000

then open http://localhost:8000/ (opening the files directly does not work: pages fetch the modules).

## Deploy

GitHub Pages, "Deploy from a branch", `main`, `/ (root)`. `CNAME` holds the domain; `.nojekyll` turns Jekyll off.
