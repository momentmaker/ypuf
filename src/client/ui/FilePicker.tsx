import { type ReactNode, useRef } from 'react';
import { t } from '../../shared/translate.ts';

/** Leaves HEIC out so that iPhones send a JPEG, which every browser and spreadsheet can show. */
export const ACCEPTED_PHOTOS = 'image/jpeg,image/png,image/webp';
export const ACCEPTED_FILES = `${ACCEPTED_PHOTOS},application/pdf`;

interface FilePickerProps {
  children: ReactNode;
  className?: string;
  isBusy?: boolean;
  isMultiple?: boolean;
  /** What kinds of file, when it isn't a receipt, photo, or paper. */
  accept?: string;
  onPick: (files: File[]) => void;
}

export function FilePicker({
  children,
  className,
  isBusy = false,
  isMultiple = false,
  accept = ACCEPTED_FILES,
  onPick,
}: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={isBusy} onClick={() => input.current?.click()}>
        {isBusy ? t`Uploading…` : children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={isMultiple}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) onPick(files);
        }}
      />
    </>
  );
}
