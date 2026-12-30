import { useEffect, useRef } from 'react';
import { op } from './api.ts';
import { refresh } from './data.ts';

interface UnsavedPhoto {
  /** False when the form closed while the photo was on its way. */
  replace: (photoId: string) => boolean;
  /** The person took it out of the form again. */
  remove: () => void;
  /** Whatever happens to the form meanwhile, the photo stays unless the save fails. */
  through: (save: () => Promise<unknown>) => Promise<void>;
}

/** A photo goes up as soon as it's taken. When the form closes without a save, in whatever way, it goes again. */
export function useOnlyIfSaved(): UnsavedPhoto {
  const unsaved = useRef<string | null>(null);
  const isClosed = useRef(false);
  const drop = (fileId: string | null) => {
    if (fileId) op('delete_file', { fileId }).then(refresh, console.error);
  };
  useEffect(() => {
    isClosed.current = false;
    return () => {
      isClosed.current = true;
      drop(unsaved.current);
      unsaved.current = null;
    };
  }, []);
  return {
    replace(photoId) {
      drop(isClosed.current ? photoId : unsaved.current);
      if (!isClosed.current) unsaved.current = photoId;
      return !isClosed.current;
    },
    remove() {
      drop(unsaved.current);
      unsaved.current = null;
    },
    async through(save) {
      const photoId = unsaved.current;
      unsaved.current = null;
      try {
        await save();
      } catch (error) {
        if (isClosed.current) drop(photoId);
        else unsaved.current = photoId;
        throw error;
      }
    },
  };
}
