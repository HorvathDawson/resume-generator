import { ChevronDown, CircleHelp, Copy, FilePlus, FolderOpen, Library as LibraryIcon, Star } from 'lucide-react';
import type { LibraryApi } from '../library/useLibrary';
import { folderOf, sortedPaths } from '../library/library';
import { PopItem, Popover } from './Menu';

/** The open resume's name in the top bar, which opens the list of all of them. */
export function ResumeSwitcher({ library, title, onNew, onCopy, onOpenFile, onManage, onHelp }: {
  library: LibraryApi;
  title: string;
  onNew: () => void;
  onCopy: () => void;
  onOpenFile: () => void;
  onManage: () => void;
  /** Given on a phone, where the help button doesn't fit the bar. */
  onHelp?: () => void;
}) {
  const { lib, activePath } = library;
  return (
    <Popover
      title={`${title}: switch resume`}
      tour="switcher"
      className="btn switcher"
      align="left"
      width={320}
      icon={
        <>
          <span className="switcher-title">{title}</span>
          <ChevronDown size={15} />
        </>
      }
    >
      {(close) => {
        const then = (run: () => void) => () => {
          close();
          run();
        };
        return (
          <div className="popover-menu">
            <div className="switcher-list" role="group" aria-label="Your resumes">
              {sortedPaths(lib).map((path) => {
                const resume = lib.files[path];
                const name = path === activePath ? title : resume.title;
                return (
                  <button key={path} type="button" className={`switcher-item${path === activePath ? ' is-active' : ''}`} aria-current={path === activePath} onClick={then(() => library.open(path))}>
                    <span className="switcher-name">
                      {name}
                      {path === lib.defaultPath && Object.keys(lib.files).length > 1 && <Star size={11} className="library-star" aria-label="Main resume" />}
                    </span>
                    <span className="switcher-sub">{resume.meta.target || folderOf(path)}</span>
                  </button>
                );
              })}
            </div>
            <div className="menu-sep" />
            <PopItem icon={<Copy size={15} />} onClick={then(onCopy)}>Copy this one for a job</PopItem>
            <PopItem icon={<FilePlus size={15} />} onClick={then(onNew)}>New blank resume</PopItem>
            <PopItem icon={<FolderOpen size={15} />} onClick={then(onOpenFile)}>Open a file</PopItem>
            <PopItem icon={<LibraryIcon size={15} />} onClick={then(onManage)}>Rename, delete, back up…</PopItem>
            {onHelp && <PopItem icon={<CircleHelp size={15} />} onClick={then(onHelp)}>How it works</PopItem>}
          </div>
        );
      }}
    </Popover>
  );
}
