# UniApply

**UniApply is an offline-first AI-assisted Windows desktop application for university selection, applicant profile evaluation, application planning, document archiving, and admission decision tracking.**

UniApply is designed to help students manage the full university application journey in one structured workspace. It is not only a school search tool. It is a complete application planning system that connects school research, applicant background organization, application timelines, essay and document management, and final admission results.

The project is especially useful for international applicants who need to compare many universities, manage long application cycles, work across Chinese and English materials, and keep sensitive application information organized locally.

![UniApply screenshot](https://github.com/user-attachments/assets/0548fba8-5dae-4411-b40f-7472d4702ad2)

![UniApply screenshot](https://github.com/user-attachments/assets/6c053488-fe30-4684-97f7-2b9d8c1d0d39)

## Live Demo

Try UniApply in your browser (no download needed):
**https://wzyraymond.github.io/UniApply/**

The web demo runs fully in the browser; data you enter stays in your
browser storage. For the full desktop experience, use the Windows build below.

## Download

Windows build: see the [latest release](https://github.com/wzyraymond/UniApply/releases/latest)
(`UniApply-v1.02.zip`). Extract the zip and run the UniApply executable.
The build is not code-signed yet, so Windows SmartScreen may show a warning.

## Run from source

Requires Node.js 24+.

```bash
npm ci
npm test          # unit tests for scoring / matching / formatting
npm run dev       # Vite dev server + Electron
npm run build     # production build + Windows installer (electron-builder)
```

## Data and limitations

- Bundled dataset: 526 universities with rankings, tuition, climate, and
  major information, assembled from public sources (including QS and
  U.S. News rankings) by the scripts in `scripts/`. Data may be outdated
  or incomplete; always verify deadlines and requirements on official
  university websites.
- Matching and overall scores are heuristic planning aids, not admission
  predictions.
- All applicant data stays on the local machine. The optional AI features
  use a bring-your-own-key model: requests go directly from the app to the
  provider endpoint the user configures.
- Windows only for now; the installer is unsigned.


---

## Problem

University applications are often fragmented, stressful, and difficult to manage.

Students usually handle the process across many disconnected tools:

- school lists in spreadsheets
- deadlines in calendars
- essays in separate folders
- notes in documents or chat history
- school research in browser tabs
- screenshots saved locally
- admission results recorded manually

This creates several problems:

- important information becomes scattered
- deadlines are harder to track
- school comparison becomes unclear
- essay and document versions can be confused
- students may forget application tasks
- final decisions may be made without a complete overview

For international applicants, the process can be even more complicated because they often need to read school information in English while organizing personal planning notes in Chinese.

UniApply solves this by bringing the full application process into one local desktop workspace.

---

## Solution

UniApply provides a structured application command center for students.

Instead of forcing users to switch between spreadsheets, folders, websites, calendars, and note-taking apps, UniApply organizes the major stages of the university application process in one place:

- school exploration and comparison
- applicant profile evaluation
- application list and deadline tracking
- essay and document archiving
- admission result management
- bilingual Chinese / English interface switching

The goal is to help students move from scattered information to clear planning, from disconnected files to one organized workspace, and from uncertainty to more confident application decisions.

---

## Core Features

### 1. School Atlas

The School Atlas is the starting point of the application workflow.

It helps students explore universities visually on a map instead of only reading a list of school names. Location is an important part of school selection because it affects climate, safety, cost of living, internship access, local industries, and future career environment.

Main functions include:

- visual university map
- school search
- country filtering
- climate filtering
- score-based filtering
- school ranking and fit information
- university comparison
- favorites management
- adding schools into the application workflow

The School Atlas turns early school research into an actionable application list.

---

### 2. Applicant Profile

The Applicant Profile section focuses on the student.

A strong application plan depends not only on school rankings, but also on how well the applicant’s background fits different universities. This section helps students organize their personal academic and extracurricular profile.

Supported profile areas include:

- GPA and academic background
- standardized test scores
- course rigor
- activities
- awards
- research experience
- internships
- summer programs
- applicant strengths and weaknesses

This section helps students understand their own competitiveness more clearly and creates the foundation for deeper AI-assisted school matching and profile analysis.

---

### 3. Application Calendar

The Application Calendar helps students manage the execution stage of the application process.

University applications are highly time-sensitive. Different schools may use different rounds such as Early Action, Early Decision, Regular Decision, rolling admission, or custom deadlines. When students apply to many schools at the same time, manually tracking all dates becomes risky.

Main functions include:

- application list management
- application round tracking
- deadline organization
- submission status tracking
- calendar view
- task and progress overview
- local editing of application records

This makes UniApply different from a normal university search website. It helps students manage the actual application timeline, not just the research stage.

---

### 4. Docs Vault

The Docs Vault section is designed for application materials and document organization.

Application documents are often difficult to manage because different schools may require different essays, transcripts, recommendation materials, forms, and submission notes. Students may also have multiple essay versions, which can easily become confusing.

Main functions include:

- essay organization
- file upload records
- submission notes
- local application archive
- application material tracking
- document version management support

Docs Vault helps students keep important materials connected to the application workflow instead of leaving files scattered across different folders.

---

### 5. Decision Wrap

The Decision Wrap section manages the final stage of the application process.

Applications do not end after submission. Students still need to record acceptances, waitlists, rejections, scholarships, and final decisions.

Main functions include:

- admission result entry
- acceptance / waitlist / rejection tracking
- scholarship recording
- final decision overview
- application season summary
- result visualization and review

This creates a complete application loop: school research, profile evaluation, planning, document preparation, submission tracking, and final admission decisions all stay in the same workspace.

---

### 6. Bilingual Interface

UniApply supports Chinese and English interface switching.

This is important for international applicants because the application process is often bilingual. A student may research universities in English, organize personal planning in Chinese, and discuss application decisions with family in Chinese.

Bilingual support makes UniApply more practical for real international application workflows.

---

### 7. Offline-First Desktop Experience

UniApply is built as a Windows desktop application with a local-first workflow.

University application information can include sensitive personal data, such as grades, essays, school choices, application status, and admission results. A local-first desktop design gives users a more private, stable, and focused environment.

---

## Why UniApply

UniApply is built around a real user need: students need more than a list of universities.

They need a system that helps them:

- understand their own profile
- explore suitable schools
- compare options clearly
- manage application timelines
- organize essays and documents
- track admission results
- make final decisions with better information

UniApply combines these steps into one application instead of treating them as separate tasks.

---

## Target Users

UniApply is designed for:

- high school students applying to universities
- international applicants
- students applying to multiple countries or regions
- parents helping organize the application process
- independent education consultants
- school counselors
- education organizations managing multiple applicants

---

## Version

Current public release:

```text
v1.02
```

Main updates in v1.02:

- Chinese / English interface switching
- Improved public release packaging
- Updated project metadata
- GitHub-ready documentation
- Local Windows release package
- Copyright and license documentation

---

## Tech Stack

UniApply is built with:

- Electron
- React
- TypeScript
- Vite
- Node.js

Electron is used for desktop packaging. React powers the user interface. TypeScript improves code reliability and maintainability. Vite provides the frontend build system. Node.js supports development and packaging workflows.

---

## Repository Contents

This repository contains the publishable project source and runtime assets needed for review and local development.

Included:

- Application source code under `src`
- Electron shell under `electron`
- Packaged web assets under `dist`
- University data and utility scripts
- Build and packaging configuration
- License, changelog, and release notes

Not included:

- `node_modules`
- Local tool caches
- Unpacked release directories
- Installer binaries
- Local temporary files

---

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

Build a Windows installer or packaged release:

```bash
npm run build
```

---

## Data

The application uses local university and ranking data under:

```text
src/data/modular
src/data/universities.json
data/ranking_sources
```

These datasets are included for application functionality, project review, and local development.

Data may require independent verification before being used for real admissions decisions. UniApply is designed as a planning and organization tool, not as an official admissions authority.

---

## Privacy Model

UniApply is designed with a local-first workflow.

The application is intended to help users keep application planning information on their own machine. This is important because application records may include personal academic information, essays, school choices, and admission outcomes.

Future versions may support optional cloud synchronization, but the core product direction remains focused on user control and structured application planning.

---

## AI-Assisted Direction

UniApply is designed as an AI-assisted planning product.

The current product structure prepares the workflow for deeper AI features, including:

- Applicant profile analysis
- School fit explanation
- Personalized school recommendations
- Deadline planning assistance
- Essay planning support
- Application strategy summaries
- Final result review and reflection

The long-term goal is to make UniApply a complete digital assistant for university applicants.

---

## Roadmap

Planned future improvements include:

- Deeper AI school matching
- Personalized recommendation explanations
- Improved applicant competitiveness analysis
- Essay planning and version tracking
- Automatic deadline reminders
- Counselor collaboration tools
- Optional cloud sync
- Richer result visualization
- Multi-platform packaging
- Expanded university datasets

---

## Commercial Potential

UniApply targets a high-pressure, information-heavy, and long-term process.

Potential users include individual applicants, parents, education consultants, school counselors, and admissions advising organizations. The product can grow into a personal planning tool or a professional platform for managing multiple applicants.

Possible future business features include:

- Premium AI matching reports
- Counselor dashboards
- Applicant progress tracking
- Document workflow management
- Application strategy reports
- Institution-level advising tools

---

## Project Status

UniApply is currently released as a Windows desktop application.

The project is under active development and continues to focus on improving university application planning, data organization, bilingual accessibility, and practical workflow support.

---

## License

This repository is public for portfolio review, project demonstration, and evaluation only.

Copyright © 2026 Raymond Wan. All rights reserved.

The code, datasets, UI design, product concept, documentation, and bundled assets may not be copied, modified, redistributed, sublicensed, sold, republished, or submitted as another person’s project without explicit written permission from the copyright holder.

See the full terms in `LICENSE`.

---

## Disclaimer

UniApply is an independent planning and organization tool. It is not affiliated with any university, admissions office, ranking provider, or official education authority.

University information, rankings, deadlines, and admissions requirements may change. Users should verify important application details through official university websites before making final decisions.

---

## Copyright

Copyright (c) 2026 Raymond Wan. All rights reserved.
