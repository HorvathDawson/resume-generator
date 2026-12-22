# Resume Builder: notes for AI assistants

- The whole app state is one `ResumeDocument` (`src/model/types.ts`). Saved JSON files, browser autosave and undo history all use it. Bump `SCHEMA_VERSION` and extend `normalize.ts`/`migrate.ts` when the shape changes.
- Anything loaded from outside goes through `parseResumeJson` (`src/model/io.ts`) so the renderer never sees malformed data.
- `src/resume/` renders the resume and is shared by the preview, printing and HTML export. Styles live in `resume.css`, driven by CSS variables from the theme; keep them scoped under `.rg-doc`.
- Pages are Letter or A4 (`doc.paper`, sizes in `src/model/paper.ts`). Content that doesn't fit is reported by `usePageOverflow` and can be moved by `autofit.ts`.
- `src/export/pdf/` writes the PDF: real text in embedded fonts over one picture per page of what's behind it (tints, icons, footers). Never put the words themselves in the picture; hiring software can't read them. Avoid CSS `content` text in `resume.css` for the same reason (bullets are handled in `text.ts`).
- Fonts are served from `public/fonts/`, so the preview and the PDF use the same files.
- Run `npm test`, `npm run lint` and `npm run build` before committing.
