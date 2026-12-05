'use client';

import { useEffect, useRef } from 'react';
import { TERMS_OF_SERVICE } from '@/app/legal/terms';
import { PRIVACY_POLICY } from '@/app/legal/privacy';

export function LegalModal({ type, onClose }: { type: 'terms' | 'privacy' | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (type && !dialog.current?.open) dialog.current?.showModal();
    if (!type && dialog.current?.open) dialog.current.close();
  }, [type]);

  const data = type === 'terms' ? TERMS_OF_SERVICE : PRIVACY_POLICY;
  return (
    <dialog ref={dialog} className="legal-dialog" aria-labelledby="legal-title" onClose={onClose} onClick={(event) => {
      if (event.target === event.currentTarget) dialog.current?.close();
    }}>
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2 id="legal-title">{data.title}</h2>
          <button type="button" className="close-button" onClick={() => dialog.current?.close()} aria-label="Close dialog">×</button>
        </div>
        <div className="legal-body">
          <p>Last updated {data.lastUpdated}</p>
          {data.sections.map((section) => (
            <section key={section.heading}><h3>{section.heading}</h3><p>{section.content}</p></section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
