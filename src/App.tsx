import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, CircleHelp, FileCode, FileDown, FileJson, FilePlus, FolderOpen, Pencil, Printer, Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import type { ResumeDocument } from './model/types';
import { blankDocument, itemCount } from './model/defaults';
import { findSection, joinParts, locatePlacement, sectionParts, splitPlacement } from './model/edit';
import { ImportError, clearSharedLink, downloadFile, fetchResume, fileStem, sharedLinkFromUrl } from './model/io';
import type { Library } from './library/library';
import { findById, parseAnyFile, serializeResumeFile, sortedPaths, fileNameOf } from './library/library';
import { bootLibrary, useLibrary } from './library/useLibrary';
import { pickFolder } from './library/storage';
import { CopyDialog, LibraryPanel } from './editor/LibraryPanel';
import { normalizeDocument } from './model/normalize';
import { arrangeLayout } from './model/templates';
import { fitPages, measurePages } from './model/autofit';
import { gatherPages } from './model/fit';
import { PAPERS, localPaper, pageRule, paperSize } from './model/paper';
import sample from './data/sample.json';
import { useHistory } from './hooks/useHistory';
import type { Updater } from './hooks/useHistory';
import { useMedia } from './hooks/useMedia';
import { usePageOverflow } from './hooks/usePageOverflow';
import { ResumeView } from './resume/ResumeView';
import { LookPanel } from './editor/LookPanel';
import type { LookExtra } from './editor/LookPanel';
import { WritePanel } from './editor/WritePanel';
import type { Focus } from './editor/WritePanel';
import { ResumeSwitcher } from './editor/ResumeSwitcher';
import { itemToOpen, sectionItems, sectionName } from './editor/sectionInfo';
import { Preview } from './editor/Preview';
import { Menu, MenuItem } from './editor/Menu';
import { Dialog } from './editor/Dialog';
import { Segmented } from './editor/fields';
import { Tour } from './editor/Tour';
import { tourSeen, useTour } from './editor/useTour';
import type { View } from './editor/useTour';
import './App.css';

const sampleDocument = () => normalizeDocument({ ...sample, paper: localPaper() });
const VIEWS: { id: View; label: string }[] = [
  { id: 'write', label: 'Write' },
  { id: 'look', label: 'Look' },
];
const PHONE_VIEWS = [...VIEWS, { id: 'page' as View, label: 'See page' }];
const NOTHING: Focus = { section: null, item: null };
const HOME_LABEL = __HOME_URL__.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Each round of fitting fills one more page, so this is also the longest resume it can spread out. */
const FIT_ROUNDS = 60;

const PRINT_TIP_KEY = 'resume-generator:hide-print-tip';
type PendingOpen =
  | { kind: 'resume'; doc: ResumeDocument; migrated: boolean; fileName: string }
  | { kind: 'library'; lib: Library; skipped: string[]; fileName: string };

export interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
  undoable: boolean;
  action?: ToastAction;
}

export default function App() {
  const [boot] = useState(() => bootLibrary(sampleDocument));
  const { doc, update, replace, reset, undo, redo, canUndo, canRedo } = useHistory(() => boot.lib.files[boot.active]);
  const phone = useMedia('(max-width: 900px)');
  // A phone shows one of these at a time; a computer shows the page beside the other two.
  const [view, setView] = useState<View>('write');
  const [focus, setFocus] = useState<Focus>(NOTHING);
  const [extra, setExtra] = useState<LookExtra | null>(null);
  const [managing, setManaging] = useState(false);
  const [copying, setCopying] = useState(false);
  const [pending, setPending] = useState<PendingOpen | null>(null);
  const [printTip, setPrintTip] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const printRoot = useRef<HTMLDivElement>(null);
  const overflow = usePageOverflow(printRoot, doc);
  // Rounds of "fix overflow" left to run; each round re-measures the result of the last.
  const [fitRounds, setFitRounds] = useState(0);
  /** The undo step those rounds belong to, so undo takes the fitting back along with the change that needed it. */
  const fitKey = useRef('');
  // A resume opened from a link (?resume=...), and whether it is shown without the editor.
  const [shared] = useState(() => sharedLinkFromUrl(window.location.search));
  const [loadingShared, setLoadingShared] = useState(!!shared);
  const [viewOnly, setViewOnly] = useState(!!shared?.view);
  // The walkthrough runs on the first visit, and again from the help button.
  const [touring, setTouring] = useState(() => !shared?.view && !tourSeen());

  const notify = useCallback((message: string, undoable = false, action?: ToastAction) => {
    setToast({ id: Date.now(), message, undoable, action, tone: 'info' });
  }, []);
  const showError = useCallback((message: string) => {
    setToast({ id: Date.now(), message, undoable: false, tone: 'error' });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' || toast.action ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // The library of resumes, kept in this browser or in a folder. A resume opened
  // just to view isn't part of it until the visitor chooses to edit it.
  const library = useLibrary({ boot, doc, resetDoc: reset, enabled: !viewOnly && !loadingShared, notify, showError });
  const { addAndOpen, open: openResume } = library;

  /** Open a resume that's already in the library unchanged, or add it as a new one. */
  const openOrAdd = useCallback(
    (resume: ResumeDocument) => {
      const existing = findById(library.lib, resume.id);
      if (existing && serializeResumeFile(library.lib.files[existing]) === serializeResumeFile(resume)) openResume(existing);
      else addAndOpen(resume);
    },
    [library.lib, openResume, addAndOpen],
  );

  useEffect(() => {
    if (!shared) return;
    let cancelled = false;
    fetchResume(shared.url)
      .then((parsed) => {
        if (cancelled) return;
        if (shared.view) {
          replace(parsed.doc);
          return;
        }
        clearSharedLink();
        openOrAdd(parsed.doc);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clearSharedLink();
        setViewOnly(false);
        showError(err instanceof ImportError ? err.message : "Couldn't open the linked resume.");
      })
      .finally(() => !cancelled && setLoadingShared(false));
    return () => {
      cancelled = true;
    };
    // Runs once for the link the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  // Name the browser tab after the resume being viewed.
  useEffect(() => {
    if (!viewOnly || loadingShared) return;
    const previous = document.title;
    document.title = doc.profile.name ? `${doc.profile.name} – Resume` : doc.title;
    return () => {
      document.title = previous;
    };
  }, [viewOnly, loadingShared, doc.profile.name, doc.title]);

  /** Edit a resume opened from a link: it joins the library as its own resume. */
  const startEditing = () => {
    clearSharedLink();
    openOrAdd(doc);
    setViewOnly(false);
    if (!tourSeen()) setTouring(true);
  };

  const { steps: tourSteps, endTour } = useTour({ library, sample: sampleDocument, update, replace, setView, setFocus, setExtra, setTouring, notify, phone });

  // ---- Fitting pages ---------------------------------------------------------

  useEffect(() => {
    if (!fitRounds) return;
    const frame = requestAnimationFrame(() => {
      const root = printRoot.current;
      const draft = structuredClone(doc);
      const changed = !!root && fitPages(draft, measurePages(root));
      if (changed) update(() => draft, fitKey.current);
      setFitRounds(changed ? fitRounds - 1 : 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [fitRounds, doc, update]);

  const autoFit = useCallback(() => {
    fitKey.current = `fit-${Date.now()}`;
    setFitRounds(FIT_ROUNDS);
  }, []);

  /** Make a change that moves things about, then move whatever no longer fits to the next page. */
  const reflow = useCallback(
    (fn: Updater) => {
      autoFit();
      update(fn, fitKey.current);
    },
    [autoFit, update],
  );

  // ---- Copying a design --------------------------------------------------------

  /** The other resumes, named by file too when titles repeat. */
  const otherResumes = sortedPaths(library.lib)
    .filter((p) => p !== library.activePath)
    .map((p) => {
      const title = library.lib.files[p].title;
      const repeated = Object.values(library.lib.files).filter((d) => d.title === title).length > 1;
      return { path: p, title: repeated ? `${title} (${fileNameOf(p)})` : title };
    });

  /** Give this resume another resume's look: its template's layout, theme and page footers. */
  const copyDesign = (path: string) => {
    const source = library.lib.files[path];
    if (!source) return;
    reflow((d) => {
      // Lay the content out with the other resume's template, then take its exact look.
      const next = arrangeLayout(d, source.theme.template);
      next.theme = structuredClone(source.theme);
      next.pages.forEach((page, i) => {
        page.footer = source.pages[Math.min(i, source.pages.length - 1)]?.footer ?? page.footer;
      });
      return next;
    });
    notify(`Matched the design of “${source.title}”.`, true);
  };

  // ---- Files ---------------------------------------------------------------

  const saveJson = useCallback(() => {
    downloadFile(`${fileStem(doc)}.resume.json`, serializeResumeFile(doc), 'application/json');
    notify('Saved this resume to your downloads. To edit it later, click the resume’s name, then Open a file.');
  }, [doc, notify]);

  const readFile = (file: File) => {
    file
      .text()
      .then((text) => {
        const opened = parseAnyFile(text);
        setPending(opened.kind === 'resume' ? { ...opened, fileName: file.name } : { ...opened, fileName: file.name });
      })
      .catch((err: unknown) => {
        showError(err instanceof ImportError ? err.message : "That file couldn't be read.");
      });
  };

  const confirmOpen = () => {
    if (!pending) return;
    setPending(null);
    setFocus(NOTHING);
    setManaging(false);
    if (pending.kind === 'resume') {
      openOrAdd(pending.doc);
      notify(`Opened ${pending.fileName}.`);
    } else {
      const added = library.importLibrary(pending.lib);
      notify(added ? `Added ${added} ${added === 1 ? 'resume' : 'resumes'} from ${pending.fileName}.` : `You already have every resume in ${pending.fileName}.`);
    }
  };

  const startNew = (kind: 'blank' | 'sample') => {
    addAndOpen(kind === 'blank' ? blankDocument() : sampleDocument());
    setFocus(kind === 'blank' ? { section: 'profile', item: null } : NOTHING);
    setView('write');
    setManaging(false);
    notify(kind === 'blank' ? 'Added a blank resume.' : 'Added the sample resume.');
  };

  const chooseFolder = async (intent: 'open' | 'setup') => {
    try {
      const handle = await pickFolder();
      if (handle) await library.chooseFolder(handle, intent);
    } catch (err) {
      showError(`Couldn't open the folder: ${err instanceof Error ? err.message : 'unknown error'}.`);
    }
  };

  // ---- Output --------------------------------------------------------------

  const print = useCallback(() => {
    const previous = document.title;
    // Browsers use the page title as the default PDF file name.
    document.title = fileStem(doc);
    const restore = () => {
      document.title = previous;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    const go = () => window.print();
    if (document.fonts?.ready) document.fonts.ready.then(go, go);
    else go();
  }, [doc]);

  const requestPdf = useCallback(() => {
    let hidden = false;
    try {
      hidden = localStorage.getItem(PRINT_TIP_KEY) === '1';
    } catch {
      // Storage blocked: always show the tip.
    }
    if (hidden && Object.keys(overflow).length === 0) print();
    else setPrintTip(true);
  }, [overflow, print]);

  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const savePdf = async () => {
    const root = printRoot.current;
    if (!root || pdfProgress) return;
    setPdfProgress('Preparing PDF…');
    try {
      const { buildPdf } = await import('./export/pdf/buildPdf');
      const blob = await buildPdf(root, doc.profile.name ? `${doc.profile.name} – Resume` : doc.title, (page, total) =>
        setPdfProgress(`Making PDF: page ${page} of ${total}…`),
      );
      downloadFile(`${fileStem(doc)}.pdf`, blob, 'application/pdf');
      notify(
        overflowPages.length
          ? `Downloaded the PDF. Page ${overflowPages.join(', ')} has content cut off; use “Move it to the next page” to fix it.`
          : 'Downloaded the PDF.',
      );
    } catch {
      showError("Couldn't make the PDF here. Use Print… (the arrow beside Download PDF) and save as PDF instead.");
    } finally {
      setPdfProgress(null);
    }
  };

  const saveHtml = async () => {
    // Loaded on demand: it pulls in React's server renderer.
    const { buildStandaloneHtml } = await import('./export/exportHtml');
    downloadFile(`${fileStem(doc)}.html`, buildStandaloneHtml(doc), 'text/html');
    notify('Downloaded a standalone HTML page. Open it in any browser or host it on your site.');
  };

  // ---- Keyboard shortcuts --------------------------------------------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (viewOnly) {
        if (key === 'p') {
          e.preventDefault();
          requestPdf();
        }
        return;
      }
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo();
      } else if (key === 's') {
        e.preventDefault();
        if (library.place.kind === 'folder') library.saveNow();
        else saveJson();
      } else if (key === 'p') {
        e.preventDefault();
        requestPdf();
      } else if (key === 'o') {
        e.preventDefault();
        fileInput.current?.click();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, saveJson, requestPdf, viewOnly, library]);

  // ---- Splitting sections across pages, from the preview --------------------

  /** Items from `at` on continue at the top of the next page. */
  const splitAt = (placementId: string, at: number) => {
    const loc = locatePlacement(doc, placementId);
    if (!loc) return;
    const section = findSection(doc, doc.pages[loc.page].rows[loc.row].columns[loc.col][loc.index].sectionId);
    update((d) => splitPlacement(d, placementId, at));
    notify(`${section?.title || 'The section'} now continues at the top of page ${loc.page + 2}.`, true);
  };

  /** Put a split section back together where its first part is. */
  const joinBack = (placementId: string) => {
    const loc = locatePlacement(doc, placementId);
    if (!loc) return;
    const section = findSection(doc, doc.pages[loc.page].rows[loc.row].columns[loc.col][loc.index].sectionId);
    if (!section) return;
    const first = sectionParts(doc, section.id, itemCount(section))[0];
    if (!first) return;
    update((d) => joinParts(d, first.placementId));
    notify(`${section.title || 'The section'} is back together on page ${first.page + 1}.`, true);
  };

  /** Open the form for something on the page. */
  const edit = (section: string, item: string | null = null) => {
    const target = findSection(doc, section);
    const details = target?.type === 'header' || target?.type === 'contact';
    const from = item && target ? item : itemToOpen(target, phone);
    setView('write');
    setFocus(details ? { section: 'profile', item: null } : { section, item: from });
  };

  // On a phone an open section fills the screen, and so does a job in it. The way back goes up one level.
  const openSection = doc.sections.find((s) => s.id === focus.section);
  const drilled = phone && view === 'write' && (focus.section === 'profile' || !!openSection);
  const openItems = openSection ? sectionItems(openSection) : [];
  const inItem = openItems.length > 1 && openItems.some((i) => i.id === focus.item);
  const back = () => setFocus(inItem ? { ...focus, item: null } : NOTHING);
  // Each screen starts at its top.
  const editorScroll = useRef<HTMLDivElement>(null);
  const screen = drilled ? `${focus.section}/${focus.item}` : view;
  useLayoutEffect(() => {
    if (phone) editorScroll.current?.scrollTo(0, 0);
  }, [phone, screen]);

  const setPaper = (paper: ResumeDocument['paper']) => {
    if (paper === doc.paper) return;
    reflow((d) => {
      d.paper = paper;
      gatherPages(d);
    });
  };

  const saved = library.saveState;
  const where = library.place.kind === 'folder' ? `“${library.place.name}”` : 'browser';
  const saveLabel =
    saved === 'failed' ? `Not saved in ${where}` : saved === 'conflict' ? 'Changed in the folder' : saved === 'saving' ? 'Saving…' : 'Saved';
  const overflowPages = doc.pages.map((p, i) => (overflow[p.id] !== undefined ? i + 1 : 0)).filter(Boolean);

  return (
    <>
      <div
        className={`app${dragging ? ' is-dragging' : ''}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) readFile(file);
        }}
      >
        <style>{pageRule(doc.paper)}</style>
        <header className={`topbar${viewOnly ? ' topbar--view' : ''}`}>
          {drilled ? (
            <button type="button" className="back-btn" onClick={back}>
              <ChevronLeft size={20} />
              <span>{inItem && openSection ? sectionName(openSection) : 'All sections'}</span>
            </button>
          ) : (
            <>
              <div className="brand">Resume Builder</div>
              {viewOnly ? (
                <span className="view-title">{doc.profile.name || doc.title}</span>
              ) : (
                <>
                  <ResumeSwitcher
                    library={library}
                    title={doc.title}
                    onNew={() => startNew('blank')}
                    onCopy={() => setCopying(true)}
                    onOpenFile={() => fileInput.current?.click()}
                    onManage={() => setManaging(true)}
                    onHelp={phone ? () => setTouring(true) : undefined}
                  />
                  <span
                    className={`save-status save-status--${saved === 'conflict' ? 'failed' : saved}`}
                    title={library.place.kind === 'folder' ? `Edits save straight into the folder ${where}.` : 'Your resumes are kept in this browser, on this computer. Click the name to back them up.'}
                  >
                    {saveLabel}
                  </span>
                </>
              )}
            </>
          )}
          {!viewOnly && !phone && (
            <div className="view-switch">
              <Segmented label="What to edit" value={view === 'look' ? 'look' : 'write'} options={VIEWS} onChange={setView} />
            </div>
          )}
          <div className="topbar-group topbar-right">
            {!viewOnly && (
              <div className="topbar-group" data-tour="undo">
                <button type="button" className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}>
                  <Undo2 size={18} />
                </button>
                <button type="button" className="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo}>
                  <Redo2 size={18} />
                </button>
              </div>
            )}
            {!viewOnly && !phone && (
              <>
                <button type="button" className="icon-btn" title="Show the tour" aria-label="Show the tour" data-tour="help" onClick={() => setTouring(true)}>
                  <CircleHelp size={18} />
                </button>
                <Menu label={paperSize(doc.paper).label} title="Paper size" tour="paper">
                  {PAPERS.map((p) => (
                    <MenuItem key={p.id} hint={p.size} checked={p.id === doc.paper} onClick={() => setPaper(p.id)}>
                      {p.label}
                    </MenuItem>
                  ))}
                </Menu>
              </>
            )}
            {!drilled && (
              <div className="download" data-tour="download">
                <button type="button" className={`btn${viewOnly ? '' : ' btn--primary'}`} onClick={savePdf} disabled={!!pdfProgress}>
                  {phone ? 'PDF' : 'Download PDF'}
                </button>
                <Menu label="" title="Other ways to save it" primary={!viewOnly}>
                  <MenuItem icon={<FileDown size={16} />} onClick={savePdf}>PDF</MenuItem>
                  <MenuItem icon={<Printer size={16} />} hint="Ctrl+P" onClick={requestPdf}>Print…</MenuItem>
                  <MenuItem icon={<FileCode size={16} />} onClick={saveHtml}>Web page</MenuItem>
                  <MenuItem icon={<FileJson size={16} />} onClick={saveJson}>File to edit later</MenuItem>
                </Menu>
              </div>
            )}
            {viewOnly && (
              <button type="button" className="btn btn--primary" onClick={() => startEditing()}>
                <Pencil size={15} /> Edit in the builder
              </button>
            )}
          </div>
        </header>

        {library.reconnect && !viewOnly && (
          <div className="reconnect-bar" role="status">
            <FolderOpen size={16} />
            <span>
              Your resumes are in the folder <strong>{library.reconnect}</strong>. The browser needs your OK to open it again.
            </span>
            <button type="button" className="btn btn--primary btn--sm" onClick={library.reconnectFolder}>Open folder</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={library.dismissReconnect}>Use this browser instead</button>
          </div>
        )}

        <main className={`workspace${viewOnly ? ' workspace--view' : ''} show-${view}`}>
          {loadingShared && <div className="loading-cover">Opening resume…</div>}
          {!viewOnly && (
            <aside className="editor" data-tour="editor">
              <div className="editor-scroll" ref={editorScroll}>
                {view === 'look' ? (
                  <LookPanel
                    doc={doc}
                    update={update}
                    reflow={reflow}
                    notify={notify}
                    onEditSection={edit}
                    extra={extra}
                    setExtra={setExtra}
                    others={otherResumes}
                    onCopyDesign={copyDesign}
                    phone={phone}
                  />
                ) : (
                  <WritePanel doc={doc} update={update} reflow={reflow} focus={focus} setFocus={setFocus} notify={notify} phone={phone} />
                )}
              </div>
              {overflowPages.length > 0 && (
                <div className="overflow-bar" role="status">
                  <TriangleAlert size={16} />
                  <span>
                    {overflowPages.length === 1 ? `Page ${overflowPages[0]} is` : `Pages ${overflowPages.join(', ')} are`} too full, so the end is cut off.
                  </span>
                  <button type="button" className="btn btn--sm" onClick={autoFit}>Move it to the next page</button>
                </div>
              )}
            </aside>
          )}
          <Preview
            doc={doc}
            overflow={viewOnly ? {} : overflow}
            selectedId={!viewOnly && view !== 'look' ? focus.section : null}
            selectedItem={focus.item}
            onSelect={viewOnly ? undefined : edit}
            onAutoFit={autoFit}
            onSplit={viewOnly ? undefined : splitAt}
            onJoin={viewOnly ? undefined : joinBack}
          />
        </main>

        {!viewOnly && phone && (
          <nav className="bottom-nav" aria-label="View">
            {PHONE_VIEWS.map((v) => (
              <button key={v.id} type="button" data-tour={`nav-${v.id}`} className={view === v.id ? 'is-active' : ''} aria-current={view === v.id} onClick={() => (v.id === view ? setFocus(NOTHING) : setView(v.id))}>
                {v.label}
                {v.id === 'page' && overflowPages.length > 0 && <span className="tab-dot" title="A page has content cut off" />}
              </button>
            ))}
          </nav>
        )}

        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) readFile(file);
            e.target.value = '';
          }}
        />

        {dragging && <div className="drop-overlay">Drop a resume or library file to add it</div>}

        {pending && (
          <Dialog
            title={pending.kind === 'resume' ? `Add “${pending.doc.title}”?` : `Add the resumes in ${pending.fileName}?`}
            onClose={() => setPending(null)}
            actions={
              <>
                <button type="button" className="btn btn--ghost" onClick={() => setPending(null)}>Cancel</button>
                <button type="button" className="btn btn--primary" onClick={confirmOpen} autoFocus>
                  {pending.kind === 'resume' ? 'Add and open' : `Add ${Object.keys(pending.lib.files).length}`}
                </button>
              </>
            }
          >
            {pending.kind === 'resume' ? (
              <p>
                <strong>{pending.fileName}</strong>
                {pending.doc.profile.name && <> ({pending.doc.profile.name})</>}: {pending.doc.sections.length} sections on {pending.doc.pages.length}{' '}
                {pending.doc.pages.length === 1 ? 'page' : 'pages'}. It's added to your resumes as a new one; nothing you have is replaced.
              </p>
            ) : (
              <p>
                <strong>{pending.lib.name}</strong> has {Object.keys(pending.lib.files).length} resumes. They're added to yours, in the same folders; nothing you have is
                replaced.
              </p>
            )}
            {pending.kind === 'resume' && pending.migrated && (
              <p className="hint">This file is from an older version of Resume Builder. It’s been converted; check the layout.</p>
            )}
            {pending.kind === 'library' && pending.skipped.length > 0 && (
              <p className="notice notice--warn">{pending.skipped.length} entries in the file couldn't be read and will be skipped: {pending.skipped.join(', ')}.</p>
            )}
          </Dialog>
        )}

        {copying && <CopyDialog library={library} doc={doc} onClose={() => setCopying(false)} />}

        {managing && (
          <Dialog title="Your resumes" wide onClose={() => setManaging(false)} actions={<button type="button" className="btn btn--primary" onClick={() => setManaging(false)}>Done</button>}>
            <LibraryPanel library={library} doc={doc} update={update} onNew={() => startNew('blank')} onCopy={() => { setManaging(false); setCopying(true); }} onPickFolder={chooseFolder} />
            <div className="manage-foot">
              <button type="button" className="link-btn" onClick={() => startNew('sample')}>
                <FilePlus size={14} /> Add the sample resume
              </button>
              <a className="link-btn" href={__HOME_URL__}>
                {HOME_LABEL} <ArrowUpRight size={13} />
              </a>
            </div>
          </Dialog>
        )}

        {touring && !viewOnly && !loadingShared && <Tour steps={tourSteps} onClose={endTour} />}

        {library.conflict && (
          <Dialog
            title={library.conflict.disk ? 'This resume changed in the folder' : 'This resume’s file was deleted'}
            onClose={() => undefined}
            actions={
              library.conflict.disk ? (
                <>
                  <button type="button" className="btn btn--ghost" onClick={() => library.resolveConflict('both')}>Keep both</button>
                  <button type="button" className="btn btn--ghost" onClick={() => library.resolveConflict('mine')}>Keep my edits</button>
                  <button type="button" className="btn btn--primary" autoFocus onClick={() => library.resolveConflict('disk')}>Use the folder’s version</button>
                </>
              ) : (
                <button type="button" className="btn btn--primary" autoFocus onClick={() => library.resolveConflict('mine')}>Save it again</button>
              )
            }
          >
            <p>
              <strong>{library.conflict.path}</strong> was changed by another program (an AI agent, an editor, git) while you also had unsaved edits here.
            </p>
            <p className="hint">“Keep both” saves your edits as a separate copy next to it, and loads the folder’s version.</p>
          </Dialog>
        )}

        {library.question && (
          <Dialog
            title={library.question.kind === 'other' ? 'Set up a resume library in this folder?' : 'No resume library in this folder yet'}
            onClose={() => library.answerQuestion(false)}
            actions={
              <>
                <button type="button" className="btn btn--ghost" onClick={() => library.answerQuestion(false)}>Cancel</button>
                <button type="button" className="btn btn--primary" autoFocus onClick={() => library.answerQuestion(true)}>Set it up</button>
              </>
            }
          >
            {library.question.kind === 'other' ? (
              <p>
                <strong>{library.question.handle.name}</strong> already has other files ({library.question.entries.slice(0, 4).join(', ')}
                {library.question.entries.length > 4 ? ', …' : ''}). The library adds <code>library.json</code>, <code>resumes/</code> and a few guide files, and doesn't
                touch anything else.
              </p>
            ) : (
              <p>
                <strong>{library.question.handle.name}</strong> is empty. Set it up with your current {Object.keys(library.lib.files).length} resumes?
              </p>
            )}
          </Dialog>
        )}

        {printTip && (
          <Dialog
            title="Save as PDF"
            onClose={() => setPrintTip(false)}
            actions={
              <>
                <button type="button" className="btn btn--ghost" onClick={() => setPrintTip(false)}>Cancel</button>
                <button
                  type="button"
                  className="btn btn--primary"
                  autoFocus
                  onClick={() => {
                    setPrintTip(false);
                    // Let the dialog close before the print dialog takes over.
                    setTimeout(print, 50);
                  }}
                >
                  Open print dialog
                </button>
              </>
            }
          >
            {overflowPages.length > 0 && (
              <p className="notice notice--error">
                Page {overflowPages.join(', ')} has content cut off at the bottom, so it would be missing from the PDF.{' '}
                <button type="button" className="link-btn" onClick={autoFit}>
                  Move it to the next page
                </button>
              </p>
            )}
            <p>Your browser’s print dialog makes a sharp PDF with selectable text and working links. In the dialog:</p>
            <ol className="steps">
              <li>Set <strong>Destination</strong> to <strong>Save as PDF</strong>.</li>
              <li>Set <strong>Margins</strong> to <strong>None</strong> and paper size to <strong>{paperSize(doc.paper).label}</strong>.</li>
              <li>Turn on <strong>Background graphics</strong> so colors show.</li>
            </ol>
            <label className="checkbox">
              <input
                type="checkbox"
                onChange={(e) => {
                  try {
                    localStorage.setItem(PRINT_TIP_KEY, e.target.checked ? '1' : '0');
                  } catch {
                    // Ignore: the tip just shows again next time.
                  }
                }}
              />
              <span>Don’t show this again</span>
            </label>
          </Dialog>
        )}

        {pdfProgress && (
          <div className="toast" role="status">
            <span>{pdfProgress}</span>
          </div>
        )}

        {toast && !pdfProgress && (
          <div key={toast.id} className={`toast toast--${toast.tone}`} role="status">
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
            {toast.undoable && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  undo();
                  setToast(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unscaled copy used for printing and for measuring page overflow. */}
      <div id="print-root" ref={printRoot} aria-hidden="true">
        <ResumeView doc={doc} />
      </div>
    </>
  );
}
