import { type ReactNode, useRef } from 'react';

/** Leaves HEIC out so that iPhones send a JPEG, which every browser and spreadsheet can show. */
export const ACCEPTED_FILES = 'image/jpeg,image/png,image/webp,application/pdf';

interface FilePickerProps {
  children: ReactNode;
  className?: string;
  isBusy?: boolean;
  isMultiple?: boolean;
  onPick: (files: File[]) => void;
}

export function FilePicker({
  children,
  className,
  isBusy = false,
  isMultiple = false,
  onPick,
}: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={isBusy} onClick={() => input.current?.click()}>
        {isBusy ? 'Uploading…' : children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={ACCEPTED_FILES}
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
