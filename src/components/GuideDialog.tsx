import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useDict } from '../lib/context';

interface Props {
  title: string;
  steps: string[];
  start: string;
  onClose: () => void;
}

export function GuideDialog({ title, steps, start, onClose }: Props) {
  const t = useDict();
  const startButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    startButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('locked');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('locked');
      // The page is inert until this dialog is gone, so wait a tick to hand focus back.
      setTimeout(() => {
        if (before instanceof HTMLElement && before !== document.body) before.focus();
      });
    };
  }, []);

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <button type="button" className="icon-button dialog-close" aria-label={t.close} onClick={onClose}>
          <X aria-hidden />
        </button>
        <h2 id="guide-title">{title}</h2>
        <ol>
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <button ref={startButton} type="button" className="button primary wide" onClick={onClose}>
          {start}
        </button>
      </div>
    </div>
  );
}
