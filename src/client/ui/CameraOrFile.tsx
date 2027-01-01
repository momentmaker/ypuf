import type { ReactNode } from 'react';
import { ACCEPTED_PHOTOS, FilePicker, type FilePickerProps } from './FilePicker.tsx';

/** What you press with a finger has a camera. A computer would only show its files. */
export const canTakePhoto = (): boolean => window.matchMedia('(pointer: coarse)').matches;

interface CameraOrFileProps extends FilePickerProps {
  /** What the button says that opens the camera. */
  camera: ReactNode;
  /** What the one beside it says, for whatever is already on the device. */
  saved: ReactNode;
  savedClassName?: string;
}

/** Two buttons where there is a camera, and the first one opens it right away. Otherwise only one, for a file. */
export function CameraOrFile({
  camera,
  saved,
  savedClassName = 'text-button',
  children,
  ...picker
}: CameraOrFileProps) {
  if (!canTakePhoto()) return <FilePicker {...picker}>{children}</FilePicker>;
  return (
    <>
      <FilePicker {...picker} isCamera isMultiple={false} accept={ACCEPTED_PHOTOS} busyWords={camera}>
        {camera}
      </FilePicker>
      <FilePicker {...picker} className={savedClassName}>
        {saved}
      </FilePicker>
    </>
  );
}
