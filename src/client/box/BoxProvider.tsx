import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useWritableClusters } from '../account.tsx';
import { carry } from '../carried.ts';
import { isStatement } from '../dropped-files.ts';
import { bankPath } from '../links.ts';
import { DropFiles } from '../ui/DropFiles.tsx';
import { Box } from './Box.tsx';
import { OpenBox } from './open-box.ts';

const NONE: File[] = [];

/** Keeps the box over whichever page is open. It also takes files that somebody drops where nothing else does. */
export function BoxProvider({ children }: { children: ReactNode }) {
  const [only, ...others] = useWritableClusters();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [isOpen, setOpen] = useState(false);
  const [files, setFiles] = useState(NONE);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    setOpen(false);
    setFiles(NONE);
  }, []);
  // The browser's own way back leaves the page under the box.
  useEffect(close, [pathname]);
  const take = (dropped: File[]) => {
    // A bank's file says what it is, so there is nothing to ask.
    if (only && others.length === 0 && dropped.every(isStatement)) {
      carry('statement', dropped, only.id);
      navigate(bankPath(only.id));
      return;
    }
    setFiles(dropped);
    setOpen(true);
  };
  return (
    <OpenBox value={open}>
      {children}
      <Box isOpen={isOpen} files={files} onClose={close} />
      {only && !isOpen && <DropFiles where="ypuf" isBusy={false} takesStatements isLast onDrop={take} />}
    </OpenBox>
  );
}
