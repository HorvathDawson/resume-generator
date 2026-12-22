import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { ResumeDocument } from '../model/types';
import type { LibraryApi } from '../library/useLibrary';
import { TOUR_HEADLINE, TOUR_JOB, TOUR_MOVED_ID, TOUR_PROJECTS_ID, TOUR_SUMMARY, addFooter, addJob, addProjects, moveToOtherColumn, practiceResume, splitExperience } from '../model/tourDemo';
import type { Updater } from '../hooks/useHistory';
import type { LookExtra } from './LookPanel';
import type { TourStep } from './Tour';
import type { Focus } from './WritePanel';

export type View = 'write' | 'look' | 'page';

const TOUR_KEY = 'resume-generator:tour-seen';

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === '1';
  } catch {
    // Storage blocked: don't show the tour on every visit.
    return true;
  }
}

/** The tour's edits to its practice resume, in order (see model/tourDemo.ts). */
const TOUR_EDITS = [addJob, addProjects, moveToOtherColumn, addFooter, splitExperience];

/** The resumes a tour run made, so it can switch between them and remove them at the end. */
interface TourRun {
  /** The resume open before the tour started. */
  original: string;
  practice: string | null;
  start: ResumeDocument | null;
  copy: string | null;
}

const NO_RUN: TourRun = { original: '', practice: null, start: null, copy: null };

/** Finds the first element matching `selector` whose text includes `text`. */
const byText = (selector: string, text: string) => () => [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.textContent?.includes(text));

interface Options {
  library: LibraryApi;
  sample: () => ResumeDocument;
  update: (fn: Updater, key?: string) => void;
  replace: (doc: ResumeDocument) => void;
  setView: (v: View) => void;
  setFocus: (f: Focus) => void;
  setExtra: (e: LookExtra | null) => void;
  setTouring: (on: boolean) => void;
  notify: (message: string) => void;
  phone: boolean;
}

/**
 * The walkthrough's steps. It builds up a practice copy of the sample resume
 * step by step, so it can show each feature doing something real without
 * touching the visitor's own resumes. The steps read the latest library
 * through a ref, so the list of steps itself never changes while it's open.
 */
export function useTour({ library, sample, update, replace, setView, setFocus, setExtra, setTouring, notify, phone }: Options) {
  const libraryRef = useRef(library);
  useLayoutEffect(() => {
    libraryRef.current = library;
  });
  const tourRun = useRef<TourRun>({ ...NO_RUN });

  /** Open the practice resume (making it the first time) with the first `edits` tour edits applied. */
  const showPractice = useCallback(
    (edits: number) => {
      const lib = libraryRef.current;
      const run = tourRun.current;
      if (!run.practice || !run.start) {
        run.original = lib.activePath;
        run.start = practiceResume(sample());
        run.practice = lib.addAndOpen(run.start);
      } else {
        lib.open(run.practice);
      }
      const d = structuredClone(run.start);
      TOUR_EDITS.slice(0, edits).forEach((edit) => edit(d));
      replace(d);
    },
    [replace, sample],
  );

  /** Close the tour; unless asked to keep them, remove the practice resumes and reopen the visitor's own. */
  const endTour = useCallback(
    (keep = false) => {
      setTouring(false);
      setView('write');
      setExtra(null);
      setFocus({ section: null, item: null });
      const run = tourRun.current;
      const lib = libraryRef.current;
      if (run.practice && !keep) {
        if (run.copy) lib.remove(run.copy);
        lib.remove(run.practice);
        if (run.original && run.original !== run.practice) lib.open(run.original);
        notify('Removed the practice resumes.');
      } else if (run.practice) {
        notify('Kept the practice resumes. Click the name at the top to switch between them.');
      }
      tourRun.current = { ...NO_RUN };
      try {
        localStorage.setItem(TOUR_KEY, '1');
      } catch {
        // Ignore: it just shows again next visit.
      }
    },
    [setTouring, setView, setExtra, setFocus, notify],
  );

  const steps: TourStep[] = useMemo(() => {
    const write = (section: string | null = null, item: string | null = null) => {
      setView('write');
      setFocus({ section, item });
    };
    if (phone) {
      return [
        {
          title: 'Welcome to Resume Builder',
          body: <p>Fill in a form, pick a look, download a PDF. This is a sample resume: type over it, or start a blank one from the name at the top.</p>,
        },
        {
          target: 'nav-write',
          title: 'Write',
          body: <p>Every section, in page order. Tap one to fill it in, or drag its handle to move it.</p>,
          before: () => write(),
        },
        { target: 'nav-look', title: 'Look', body: <p>Templates, color, font, and how tightly it’s packed. Your words stay the same.</p>, before: () => setView('look') },
        { target: 'nav-page', title: 'See page', body: <p>The finished page. Tap any part of it to edit that part.</p>, before: () => setView('page') },
        {
          target: 'download',
          title: 'Download it',
          body: <p>A PDF with real text that hiring software can read. Everything saves on this phone as you type.</p>,
          before: () => write(),
        },
      ];
    }
    return [
      {
        title: 'Welcome to Resume Builder',
        body: (
          <>
            <p>Fill in a form on the left, watch the page on the right, and download it as a PDF.</p>
            <p>
              This tour shows how on a <strong>practice copy of the sample resume</strong>: a pointer clicks and types while you watch. Your own resumes aren’t touched.
            </p>
          </>
        ),
      },
      {
        target: ['[data-section-card="experience"]', '.preview-scroll [data-section-id="experience"]'],
        title: 'Fill in a section',
        body: (
          <p>
            Click a section to open it, and type. The page changes as you go. You can also click any part of the page to jump to its form.
          </p>
        ),
        before: () => {
          showPractice(0);
          write('experience');
        },
        demo: async (t) => {
          await t.point(byText('[data-section-card="experience"] .add-btn', 'Add a job'));
          await t.click(true);
          const type = (field: 'title' | 'subtitle' | 'location' | 'dates') => (text: string) =>
            update((d) => {
              const s = d.sections.find((x) => x.id === 'experience');
              if (s?.type === 'experience') s.items[0][field] = text;
            }, 'tour-type');
          await t.type(TOUR_JOB.title, type('title'));
          await t.type(TOUR_JOB.subtitle, type('subtitle'));
          await t.type(TOUR_JOB.dates, type('dates'));
          await t.type(TOUR_JOB.location, type('location'));
          update((d) => {
            const s = d.sections.find((x) => x.id === 'experience');
            if (s?.type === 'experience') s.items[0].bullets = [...TOUR_JOB.bullets];
          });
          await t.flash('.preview-scroll [data-section-id="experience"]');
        },
      },
      {
        target: ['add-section', `.preview-scroll [data-section-id="${TOUR_PROJECTS_ID}"]`],
        title: 'Add a section',
        body: <p>Projects, certifications, languages and more. A new one goes at the end of the page, looking like the rest.</p>,
        before: () => {
          showPractice(1);
          write();
        },
        demo: async (t) => {
          await t.point('add-section');
          await t.click(true);
          await t.point(byText('.type-option', 'Projects'));
          await t.click();
          byText('.add-section .link-btn', 'Cancel')()?.click();
          update(addProjects);
          setFocus({ section: TOUR_PROJECTS_ID, item: null });
          await t.wait(300);
          await t.flash(`.preview-scroll [data-section-id="${TOUR_PROJECTS_ID}"]`);
        },
      },
      {
        target: [`[data-section-card="${TOUR_MOVED_ID}"]`, `.preview-scroll [data-section-id="${TOUR_MOVED_ID}"]`],
        title: 'Move it',
        body: (
          <p>
            Drag a section by its dots, up, down or into another column. The <strong>⋯</strong> menu has the same moves, and hides or deletes a section.
          </p>
        ),
        before: () => {
          showPractice(2);
          write();
        },
        demo: async (t) => {
          await t.point(`[data-section-card="${TOUR_MOVED_ID}"] .icon-btn`);
          await t.click(true);
          await t.point(byText('.popover .btn', 'Other side'));
          await t.click(true);
          await t.dismiss();
          await t.flash(`.preview-scroll [data-section-id="${TOUR_MOVED_ID}"]`);
        },
      },
      {
        target: ['.template-grid', '.preview-scroll .rg-page'],
        title: 'Change the look',
        body: (
          <p>
            <strong>Look</strong> has the templates, drawn with your own resume. Under them: color, font, and <strong>Fit</strong>, which packs more onto a page. Undo
            puts anything back.
          </p>
        ),
        before: () => {
          showPractice(3);
          setView('look');
          setExtra(null);
        },
        demo: async (t) => {
          await t.point(byText('.template-card', 'Poster'));
          await t.click(true);
          await t.wait(500);
          await t.flash('.preview-scroll .rg-page');
          await t.point('.look-color:nth-child(3)');
          await t.click(true);
          await t.wait(900);
        },
      },
      {
        target: ['[data-look-extra="arrange"]', '[data-look-extra="footer"]', '.preview-scroll .rg-footer'],
        title: 'Finer control',
        body: (
          <p>
            <strong>More settings</strong> has column widths, exact sizes and colors, and a footer to draw along the bottom of the page. Here: mountains.
          </p>
        ),
        before: () => {
          showPractice(3);
          setView('look');
          setExtra(null);
        },
        demo: async (t) => {
          await t.point('[data-look-extra="footer"] .section-row-main');
          await t.click(true);
          await t.point('[data-tour="footer-card"] select');
          await t.click();
          update(addFooter);
          await t.wait(300);
          await t.flash('.preview-scroll .rg-footer');
        },
      },
      {
        target: ['.preview-scroll .preview-page:first-child [data-section-id="experience"]', '.preview-page + .preview-page .rg-page'],
        title: 'When a page is full',
        body: (
          <p>
            It’s outlined in red, and <strong>Move it to the next page</strong> sorts it out. To choose the spot yourself, hover between two jobs on the page and click{' '}
            <strong>Continue on next page</strong>.
          </p>
        ),
        before: () => {
          showPractice(4);
          write();
        },
        demo: async (t) => {
          const items = () => document.querySelectorAll('.preview-scroll .preview-page:first-child [data-section-id="experience"] [data-item]');
          // Between the second and third jobs.
          await t.hover(() => items()[2], 'top');
          await t.wait(500);
          await t.point('.split-tool--split button');
          await t.click(true);
          await t.wait(400);
          await t.flash('.preview-page + .preview-page [data-section-id="experience"]');
        },
      },
      {
        target: 'switcher',
        title: 'A version for each job',
        body: (
          <p>
            Click the name to see all your resumes. <strong>Copy this one for a job</strong> makes a version to tailor, and the original stays as it is.
          </p>
        ),
        before: () => {
          const run = tourRun.current;
          if (run.copy) libraryRef.current.remove(run.copy);
          run.copy = null;
          showPractice(5);
          write();
        },
        demo: async (t) => {
          await t.point('switcher');
          await t.click(true);
          await t.point(byText('.popover .menu-item', 'Copy this one'));
          await t.click(true);
          await t.wait(300);
          await t.point('.dialog input[type="text"]');
          await t.typeInto('.dialog input[type="text"]', 'Practice – Acme Controls Engineer');
          await t.point(byText('.dialog .btn--primary', 'Make copy'));
          await t.click(true);
          await t.wait(400);
          const run = tourRun.current;
          const active = libraryRef.current.activePath;
          if (active !== run.practice) run.copy = active;
          await t.flash('switcher');
        },
      },
      {
        target: ['[data-section-card="summary"]', '.preview-scroll [data-section-id="summary"]', '.preview-scroll [data-section-id="header"]'],
        title: 'Change the copy',
        body: <p>Now fit the copy to the job: here a sharper headline and summary.</p>,
        before: () => {
          const run = tourRun.current;
          const lib = libraryRef.current;
          if (!run.copy && run.practice) run.copy = lib.duplicate(run.practice, { title: 'Practice – Acme Controls Engineer', target: 'Controls Engineer at Acme', folder: '', notes: '' });
          else if (run.copy) lib.open(run.copy);
          // Start from the practice resume's wording, so the step can be watched again.
          const start = run.start;
          update((d) => {
            const summary = d.sections.find((s) => s.type === 'text');
            const original = start?.sections.find((s) => s.type === 'text');
            if (summary?.type === 'text' && original?.type === 'text') summary.body = original.body;
            if (start) d.profile.headline = start.profile.headline;
          });
          write('summary');
        },
        demo: async (t) => {
          await t.point('[data-section-card="summary"] textarea');
          await t.type(TOUR_SUMMARY, (text) =>
            update((d) => {
              const s = d.sections.find((x) => x.type === 'text');
              if (s?.type === 'text') s.body = text;
            }, 'tour-type'),
          );
          await t.point('.preview-scroll [data-section-id="header"]');
          await t.type(TOUR_HEADLINE, (text) => update((d) => void (d.profile.headline = text), 'tour-type'));
          await t.flash('.preview-scroll [data-section-id="header"]');
        },
      },
      {
        target: 'download',
        title: 'Download it',
        body: (
          <>
            <p>
              <strong>Download PDF</strong> gives you real text that hiring software can read. The arrow beside it has printing, a web page, and a file to edit later.
            </p>
            <p>
              Everything saves in this browser as you type. For a backup, or to keep your resumes in a folder on your computer, click the name at the top, then{' '}
              <strong>Rename, delete, back up…</strong>
            </p>
          </>
        ),
        before: () => write(),
      },
      {
        target: 'help',
        title: 'That’s the tour',
        body: <p>See it again any time from this button. Keep the two practice resumes to play with, or remove them and go back to your own.</p>,
        choices: [
          { label: 'Remove them', primary: true, run: () => endTour(false) },
          { label: 'Keep them', run: () => endTour(true) },
        ],
      },
    ];
  }, [phone, setView, setFocus, setExtra, showPractice, update, endTour]);

  return { steps, endTour };
}
