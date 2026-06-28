# UniApply

UniApply is an offline-first Windows desktop application for university selection, applicant profile evaluation, application planning, local document archiving, and admission decision tracking.

The app is designed for students who want one local workspace for:

- exploring universities by country, city, ranking, climate, cost, safety, employment, internship access, and academic fit
- evaluating applicant background and school match levels
- managing application rounds, deadlines, essays, submissions, and decision outcomes
- keeping application records locally on the user's machine
- switching between Chinese and English interface modes

## Version

Current public package: `v1.02`

## Tech Stack

- Electron
- React
- TypeScript
- Vite

## Repository Contents

This repository contains the publishable project source and runtime assets needed for review and local development.

Included:

- application source under `src`
- Electron shell under `electron`
- packaged web assets under `dist`
- data files and utility scripts
- build and packaging configuration

Not included:

- `node_modules`
- local tool caches
- unpacked release directories
- installer binaries
- local temporary files

## Quick Start

Install dependencies:

```bash
npm install
```

Run the desktop app in development mode:

```bash
npm run dev
```

Build a local unpacked Windows app:

```bash
npm run build:dir
```

Build a Windows installer:

```bash
npm run build
```

## Data

The application uses local university and ranking data under:

- `src/data/modular`
- `src/data/universities.json`
- `data/ranking_sources`

These datasets are included for application functionality and review. Data may require independent verification before real admissions decisions.

## License

This repository is public for portfolio review, project demonstration, and evaluation only.

All rights are reserved. The code, datasets, UI design, product concept, and bundled assets may not be copied, modified, redistributed, sublicensed, sold, republished, or submitted as another person's project without explicit written permission from the copyright holder.

See `LICENSE` for the full terms.

## Copyright

Copyright (c) 2026 Raymond Wan. All rights reserved.
