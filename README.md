# BioLitSynth

Federated open-science literature search, citation export, and cross-disciplinary research synthesis across **EuropePMC** and **arXiv**.

## Features
- **Federated Search (`GET /api/search`)**: Queries EuropePMC (REST JSON) and arXiv (Atom XML) in parallel, normalizes metadata into a unified schema, and deduplicates by DOI or normalized title.
- **Instant Citation Export (`GET /api/cite`)**: Generates clean **BibTeX**, **APA**, and **RIS** citations from any DOI, arXiv ID, or title query.
- **Curated Science Briefings (`GET /api/briefings`)**: Evidence-backed syntheses on *Biotech × Climate Tech* and *Computational Biology & Materials AI*, citing verified EuropePMC and arXiv papers.
- **Interactive Web App (`docs/`)**: Static GitHub Pages frontend connected to the live Cloudflare Worker API.

## Development & Testing
Zero external runtime dependencies (Node.js 22+):
```bash
npm test
npm run build
```
