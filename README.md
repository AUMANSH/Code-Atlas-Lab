# Code Atlas

A local-first release companion for an engineering code graph. A reviewer can pick an upcoming change, see which modules import it, and compare the resulting map with an earlier Git revision before reviewing the release.

- **Open existing graphs:** Accepts Graphify-style JSON with nodes, source paths, and relation labels. Imported files stay local to the browser. The original Graphify repository and private workspace are not part of this package.
- **Reproduce a real scan:** A dependency-free Python CLI maps static imports and top-level symbols from committed Python files. It caches parse results by Git object ID in SQLite, preserves previous revisions, and writes JSON atomically. It never imports or executes analyzed project code.
- **See what changed:** The site shows added, changed and removed graph nodes, their local neighborhoods, and changed documentation paths. Static imports do not prove runtime behavior.

## Live site

[Open Code Atlas](https://aumansh.github.io/Code-Atlas-Lab/) and select **Load real Click example**. Compare the documented removal of deprecations against its first parent. Both examples were generated from [Pallets Click](https://github.com/pallets/click), not hand-seeded or generated Python. The tested scope is Click’s `src` tree: **17 modules, 60 import edges**. Scanning the new revision reused **13 of 17** parsed modules. This is a reproducible demonstration, not a million-node or business-savings benchmark.

- [Demo revision](https://github.com/pallets/click/commit/656c391b60c93f2cb052967f7e9c66a8d678900d)
- [Baseline revision](https://github.com/pallets/click/commit/4f776f287abe8ccccad8085ecfd8e1dbf33466f0)

The two bundled JSON graphs list analyzed symbols, paths, hashes, and relationships from the public Click repo, not its raw source files. The upstream Click license is in `CLICK-LICENSE.txt`.

## Run it locally

Requires Python 3.10+ and Git; Node is only needed for the browser logic tests.

```bash
python atlas.py /path/to/local/checkout --prefix src --out .atlas
python -m http.server 8000
python -m unittest -v
node --test graph.test.mjs
```

Open localhost:8000 and select **Open graph JSON**. To compare revisions, run the scanner against an earlier commit with `--rev <sha>`, then open its version file as the baseline. Use `--prefix ""` for a flat Python repository. Scans exclude symlinks, oversized sources, and non-Python files. The browser accepts scoped exports of up to 35 MB, 100,000 nodes and 350,000 edges; the graph display shows a subset around the selected node. Keep the snapshot directory separate from anything you publish if you scan internal code.

## What is and is not included

This is a standalone release companion, not a replacement for [Graphify](https://github.com/Graphify-Labs/graphify). It does not bundle the enterprise workspace, synthetic corpus, private graphs, slide deck, credentials or company configuration. It does not configure MinIO, shared search history, or send documentation pull requests. The older Graphify export can be explored locally without exposing anyone else’s data.

Project by Aumansh Vijayendra Gupta.
