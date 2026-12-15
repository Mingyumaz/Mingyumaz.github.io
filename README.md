# mingyumaz.github.io

Source of <https://mingyumaz.github.io/>.

| Part | Where | Built by |
| ---- | ----- | -------- |
| Personal pages: home, publications, projects | `_pages/`, `_projects/`, `_bibliography/papers.bib`, `_data/`, `_config.yml` | Jekyll with the [al-folio](https://github.com/alshedivat/al-folio) starter |
| P4sim project site, `/p4sim/` | `source/p4sim/` | Copied as it is. See [docs/p4sim-site.md](docs/p4sim-site.md). |
| Two book pages, `/Hong-Lou-Meng/`, `/Wu-Shi-Shi-Tou-Ji/` | `source/` | Copied as they are. |

## Common changes

- New paper: add the BibTeX entry to `_bibliography/papers.bib`. `selected = {true}` shows it on the home page.
- Text of the home page: `_pages/about.md`. Photo: put it in `assets/img/` and set `profile.image`.
- Links (e-mail, Google Scholar, ORCID): `_data/socials.yml`.
- New project card: a file in `_projects/`.

## Build

```bash
docker run --rm -v "$PWD":/srv/jekyll -w /srv/jekyll --entrypoint bash amirpourmand/al-folio:latest \
  -c "bundle check || bundle install; bash bin/build.sh"
python3 -m http.server 8417 --directory _site
```

Pushes to `main` are published by `.github/workflows/pages.yml`. Pull requests are built and checked, not published.

The theme files are from al-folio (MIT, see `LICENSE-al-folio`).
