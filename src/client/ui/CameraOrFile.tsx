import { type ReactNode, useState } from 'react';
import { plural, t } from '../../shared/translate.ts';
import { ACCEPTED_PHOTOS, FilePicker, type FilePickerProps } from './FilePicker.tsx';

/** What you press with a finger has a camera. A computer would only show its files. */
export const canTakePhoto = (): boolean => window.matchMedia('(pointer: coarse)').matches;

interface CameraOrFileProps extends Omit<FilePickerProps, 'onPick'> {
  /** Resolves to false when they didn't get through, such as `run` of an action. */
  onPick: (files: File[]) => unknown;
  /** What the button says that opens the camera. */
  camera: ReactNode;
  /** What the one beside it says, for whatever is already on the device. */
  saved: ReactNode;
  savedClassName?: string;
}

/**
 * Two buttons where there is a camera, and the first one opens it right away. Otherwise only one, for a file. Phones
 * don't keep what a page takes with the camera, so a photo that didn't get through stays here to be sent again.
 */
export function CameraOrFile({
  camera,
  saved,
  savedClassName = 'text-button',
  children,
  onPick,
  ...rest
}: CameraOrFileProps) {
  const [unsent, setUnsent] = useState<File[]>([]);
  const picker = { ...rest, onPick: (files: File[]) => void onPick(files) };
  if (!canTakePhoto()) return <FilePicker {...picker}>{children}</FilePicker>;

  const { className, isBusy = false, isMultiple = false } = picker;
  const take = async (photos: File[]) => {
    if ((await onPick(photos)) === false)
      setUnsent((before) => (isMultiple ? [...before, ...photos] : photos));
  };
  const sendAgain = async () => {
    if ((await onPick(unsent)) !== false) setUnsent([]);
  };
  return (
    <>
      {unsent.length > 0 && (
        <button type="button" className={className} disabled={isBusy} onClick={sendAgain}>
          {t`Send ${plural(unsent.length, 'photo')} again`}
        </button>
      )}
      <FilePicker
        {...picker}
        isCamera
        isMultiple={false}
        accept={ACCEPTED_PHOTOS}
        busyWords={camera}
        onPick={take}
      >
        {camera}
      </FilePicker>
      <FilePicker {...picker} className={savedClassName}>
        {saved}
      </FilePicker>
    </>
  );
}
