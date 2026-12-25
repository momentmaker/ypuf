import { useState } from 'react';
import type { FileRecord } from '../../shared/records.ts';
import { Icon } from './Icon.tsx';

export const fileUrl = (id: string) => `/api/files/${id}`;
/** Small enough for a page full of them. */
export const smallUrl = (id: string) => `${fileUrl(id)}/small`;

interface FileThumbProps {
  file: Pick<FileRecord, 'id' | 'contentType'>;
  /** Empty when the name is written next to it. */
  alt?: string;
  /** Shown large, such as a receipt that somebody reads. */
  isLarge?: boolean;
}

/** Falls back to an icon for PDFs, and for photos the browser cannot show, such as HEIC outside Safari. */
export function FileThumb({ file, alt = '', isLarge = false }: FileThumbProps) {
  const [isUnreadable, setUnreadable] = useState(false);
  if (file.contentType === 'application/pdf' || isUnreadable) {
    return (
      <span className="thumb">
        <Icon name={file.contentType === 'application/pdf' ? 'document' : 'photo'} size={28} />
        {alt && <span className="unseen">{alt}</span>}
      </span>
    );
  }
  return (
    <img
      className="thumb"
      src={isLarge ? fileUrl(file.id) : smallUrl(file.id)}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setUnreadable(true)}
    />
  );
}
