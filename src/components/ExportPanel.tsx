import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyText, downloadText } from '../lib/clipboard';
import { useDict } from '../lib/context';

export function ExportPanel({ text, fileName }: { text: string; fileName: string }) {
  const t = useDict();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => setStatus('idle'), [text]);
  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div className="export">
      <div className="export-head">
        <h3>{t.export.title}</h3>
        <button
          type="button"
          className="button"
          onClick={async () => setStatus((await copyText(text)) ? 'copied' : 'failed')}
        >
          {status === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{status === 'copied' ? t.export.copied : t.export.copy}</span>
        </button>
        <button type="button" className="button" onClick={() => downloadText(fileName, text)}>
          <Download aria-hidden />
          {t.export.download}
        </button>
      </div>
      <pre tabIndex={0}>{text}</pre>
      {status === 'failed' && (
        <p className="notice error" role="alert">
          {t.export.copyFailed}
        </p>
      )}
    </div>
  );
}
