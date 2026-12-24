<p align="center">
  <img src="frontend/public/scribe-mark.png" alt="Scribe logo" width="140" />
</p>

<h1 align="center">Scribe</h1>

<p align="center"><strong>From ideas to IEEE.</strong></p>

---

Scribe typesets unformatted research drafts into submission-ready **double-column IEEE
documents** (`.docx` + `.pdf`). Paste your title, abstract, sections, figures and
equations into a structured editor, watch a live preview build itself, and
download a fully formatted paper — no LaTeX, no Word wrangling.

> **Philosophy — a typesetter, not a writer.** The formatting engine is fully
> deterministic, with zero AI in the loop anywhere in the pipeline.

---

## 📸 Screenshots

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Scribe landing page — Your draft. Perfectly typeset." width="900" />
  <br /><em>Landing page</em>
</p>

<p align="center">
  <img src="docs/screenshots/editor.png" alt="Scribe editor — structured form on the left, live two-column IEEE preview on the right" width="900" />
  <br /><em>Editor — structured form on the left, live IEEE preview on the right</em>
</p>

---

## ✨ Features

- **Structured editor** — title, authors + affiliations, abstract, keywords,
  numbered sections, and per-section content blocks.
- **Import draft (Smart Paste)** — start a new paper from a draft you already
  have: paste the text, or pick a `.docx`, `.txt` or `.md` file from your
  device. Scribe detects the title, authors and affiliations, abstract,
  keywords, headings, paragraphs, lists, equations, figure and table captions,
  and references, and shows every block in a **review strip** before anything
  is applied. Your words are never rewritten; unsure blocks are flagged for
  review, and one click on **Undo** restores the previous paper. Runs entirely
  in the browser — rule-based, no AI.
- **Click to jump** — click any element in the preview (title, heading,
  paragraph, figure, table, equation, reference) to open and focus it in the
  editor.
- **Rich content blocks** — paragraphs, sub-sections (A. / 1)), figures
  (single- and full-width), LaTeX equations, and bullet/numbered lists.
- **Live preview** — a real two-column IEEE mock-up that updates as you type,
  with **actual uploaded images** and **KaTeX-rendered equations** shown inline
  in document order.
- **Deterministic compile** — the form is serialised to a fully-resolved JSON
  document model and rendered to `.docx` + `.pdf` by the Python engine.
  Downloads are named after the paper title (e.g. `My Paper Title.docx`).
- **Async jobs** — compiles run as background jobs with live progress over SSE.
- **Preflight checks** — figure DPI, page count, and overflow warnings, listed
  in the compile panel after each run.
- **Citations** — type `[CITE n]` inline in any paragraph to insert an IEEE
  bracket citation `[n]` linked to your reference list.
- **Local persistence** — projects auto-save to `localStorage`; nothing leaves
  your machine.
- **Authentication** — sign in with Google or email/password (Auth.js,
  JWT sessions). A 30-minute idle timeout signs inactive sessions out
  automatically; actively writing keeps the session alive.

---

## 🏗 Architecture

Three tiers, REST between them:

```
┌─────────────┐   REST/SSE   ┌──────────────┐   REST    ┌───────────────┐
│  Frontend   │ ───────────► │   Gateway    │ ────────► │    Engine     │
│  Next.js    │ ◄─────────── │  Fastify     │ ◄──────── │   FastAPI     │
│  :3000      │              │  :3001       │           │   :8000       │
└─────────────┘              └──────────────┘           └───────────────┘
   editor +                   orchestration,             deterministic
   live preview               object storage,            docx/pdf render
                              job management              (no AI, no DB)
```

| Tier | Tech | Port | Responsibility |
|------|------|------|----------------|
| **Frontend** | Next.js 14 (App Router), Tailwind, Framer Motion, KaTeX, Auth.js | 3000 | Two-pane editor + live preview; auth; `localStorage` persistence |
| **Gateway** | Node.js, Fastify, TypeScript | 3001 | REST API, image object-storage, async compile jobs (SSE) |
| **Engine** | Python 3.11, FastAPI, docxtpl / python-docx, matplotlib, LibreOffice | 8000 | Purely deterministic `.docx` + `.pdf` generation, preflight |

The **Gateway → Engine** contract is a fully-resolved JSON document model —
the Python side makes **zero** inference decisions. It's defined in
[`shared/schema/`](shared/schema/) as TypeScript types
([`document_model.ts`](shared/schema/document_model.ts)) **and** Pydantic models
([`document_model.py`](shared/schema/document_model.py)), kept in sync by hand.

---

## 🚀 Quick Start

**Prerequisites**

- Node.js 20+
- [pnpm](https://pnpm.io/) 9+
- Python 3.11+
- [uv](https://github.com/astral-sh/uv) (Python package manager)
- **PDF output (optional)** — `.docx` always works with none of the below.
  Either [LibreOffice](https://www.libreoffice.org/) (headless, local, no
  install size you don't want) **or** a free
  [CloudConvert](https://cloudconvert.com/) API key (25 conversions/day,
  uploads your document to their servers) — see
  [`engine/.env.example`](engine/.env.example). If neither is set up, compile
  still produces the `.docx`, just no `.pdf`.

**Install & run**

```bash
# 1. Install everything (JS workspaces + Python venv)
pnpm run install:all

# 2. Copy env template (optional — sane defaults are baked in)
cp .env.example .env

# 3. Start all three services with one command
pnpm dev          # or: make dev
```

Open **[http://localhost:3000](http://localhost:3000)**. When the header shows
two green dots, the gateway and engine are both reachable and you're ready to
type your paper.

> **Windows note:** the dev runner starts the engine via
> [`scripts/dev-engine.ps1`](scripts/dev-engine.ps1). If port 3000 is stuck from
> a previous run:
> ```powershell
> Get-NetTCPConnection -LocalPort 3000 | Select-Object OwningProcess
> Stop-Process -Id <PID> -Force
> ```

---

## 🧑‍💻 Usage

1. **Sign in** — Google OAuth or email/password. Opening the editor while
   signed out redirects to `/login` and returns you afterward.
2. **Start a paper** — click **+ New Paper**. An **Import draft** card
   appears:
   - **Paste text** — paste a draft copied from Word, Google Docs or anywhere.
   - **From device** — choose (or drop) a `.docx`, `.txt` or `.md` file.
   - **Cancel** — skip importing and write straight into the sections.

   After an import, check the review strip (fix any block marked *needs
   review*), choose **Replace** or **Append**, and press **Apply**. You can
   also import later with the **Import draft** button in the top bar.
3. **Fill the form** on the left — title, authors, abstract, keywords.
4. **Add sections**, and inside each section add content blocks: paragraphs,
   sub-sections, figures (click to upload an image), equations
   (`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}` — no `$$` needed), and lists. Type
   `[CITE 1]` inside a paragraph to cite reference #1 — it renders as `[1]`.
5. **Watch the right pane** render a live two-column IEEE preview with your
   real images and typeset equations. Click anything in it to jump to its
   field in the editor.
6. **Click Compile** to generate the `.docx` and `.pdf`. Any preflight warnings
   (low-DPI figures, page count, etc.) are listed above the download buttons.
   Download once the job finishes — the files are named after your paper
   title.

A headless / scriptable path exists too — the engine has a CLI test harness.
See [`examples/`](examples/) for 3 ready-to-run fixtures:

```bash
cd engine
uv run python -m engine.cli ../examples/01-minimal.json
```

**Import tips**

- Word files keep their structure best when the title uses Word's *Title*
  style and headings use *Heading 1–3*. Images and equations made with
  Word's equation editor can't be read from a file — the review screen says
  how many were skipped, so you can add them after applying.
- Equations typed as plain text (e.g. `L(θ) = Σ_(i=1)^N w_i · |P_i − P̂_i|  (1)`)
  are converted to LaTeX and always flagged for review — check them before
  applying.
- PDF and old `.doc` files aren't supported; copy the text and use **Paste
  text**, or save the document as `.docx`.

---

## 🧪 Tests

```bash
pnpm --filter frontend test     # vitest — Smart Paste parser, file reader, helpers
```

The Smart Paste parser is a pure function (`parseDraft(text)`), tested with
real-looking draft fixtures in
[`frontend/src/lib/smartPaste/__fixtures__/`](frontend/src/lib/smartPaste/__fixtures__/),
including a check that no block's text is ever rewritten.

---

## 📂 Project Structure

```
├── frontend/        Next.js editor + live preview
│   └── src/
│       ├── app/                 App Router pages
│       ├── components/          editor/, form/, import/ (Import draft, review strip)
│       ├── hooks/               useFormProject, useCompileJob
│       └── lib/                 api client, formToModel, parsePreview,
│                                smartPaste/ (draft parser + .docx reader)
├── gateway/         Fastify orchestrator
│   └── src/
│       ├── routes/              projects, jobs
│       └── services/            object-storage, engine-client, job runner
├── engine/          FastAPI deterministic renderer
│   └── src/engine/
│       ├── renderer/            docx_builder, pipeline, styles
│       ├── math/                pluggable math backends (v1: matplotlib)
│       ├── preflight/           DPI / page-count / overflow checks
│       └── cli.py               local test harness
├── shared/          JSON document-model schema (TS + Pydantic) + docs
├── docs/            screenshots used in this README
├── examples/        3 ready-to-compile sample papers (see examples/README.md)
├── scripts/         dev-engine runner, schema-check
├── Makefile         make dev / make install
└── package.json     pnpm workspaces + concurrently dev runner
```

---

<p align="center">Copyright (c) 2026 Balaji S. All rights reserved.</p>
