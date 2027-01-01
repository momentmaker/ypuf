import { type ReactNode, useEffect, useRef } from 'react';
import { t } from '../../shared/translate.ts';

/** Leaves HEIC out so that iPhones send a JPEG, which every browser and spreadsheet can show. */
export const ACCEPTED_PHOTOS = 'image/jpeg,image/png,image/webp';
export const ACCEPTED_FILES = `${ACCEPTED_PHOTOS},application/pdf`;

export interface FilePickerProps {
  children: ReactNode;
  className?: string;
  isBusy?: boolean;
  /** Such as "Uploading 3 of 20…". */
  busyWords?: ReactNode;
  isMultiple?: boolean;
  /** Everything in a folder, instead of one file at a time. */
  isFolder?: boolean;
  /** Opens the camera instead. Phones only do that when `accept` has nothing but photos. */
  isCamera?: boolean;
  /** What kinds of file, when it isn't a receipt, photo, or paper. */
  accept?: string;
  onPick: (files: File[]) => void;
  /** The camera or the list of files is open. */
  onOpen?: () => void;
  /** They came back without anything. */
  onCancel?: () => void;
}

export function FilePicker({
  children,
  className,
  isBusy = false,
  busyWords = t`Uploading…`,
  isMultiple = false,
  isFolder = false,
  isCamera = false,
  accept = ACCEPTED_FILES,
  onPick,
  onOpen,
  onCancel,
}: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const picker = input.current;
    if (!picker || !onCancel) return;
    picker.addEventListener('cancel', onCancel);
    return () => picker.removeEventListener('cancel', onCancel);
  }, [onCancel]);
  const open = () => {
    onOpen?.();
    input.current?.click();
  };
  return (
    <>
      <button type="button" className={className} disabled={isBusy} onClick={open}>
        {isBusy ? busyWords : children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={isFolder ? undefined : accept}
        multiple={isMultiple}
        {...(isFolder && { webkitdirectory: '' })}
        {...(isCamera && { capture: 'environment' as const })}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) onPick(files);
        }}
      />
    </>
  );
}
