import { useState } from 'react';
import type { FileRecord } from '../../shared/records.ts';
import { Icon } from './Icon.tsx';

export const fileUrl = (id: string) => `/api/files/${id}`;

interface FileThumbProps {
  file: Pick<FileRecord, 'id' | 'kind' | 'name' | 'contentType'>;
  /** Empty when the name is written next to it. */
  alt?: string;
}

/** Falls back to an icon for PDFs, and for photos the browser cannot show, such as HEIC outside Safari. */
export function FileThumb({ file, alt = '' }: FileThumbProps) {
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
      src={fileUrl(file.id)}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setUnreadable(true)}
    />
  );
}
