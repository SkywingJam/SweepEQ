import { useRef, type ReactNode } from 'react';
import { useMusic } from '../lib/context';

/** Opens the system's file picker for a song. The same file can be chosen twice in a row. */
export function FileButton({ className, children }: { className: string; children: ReactNode }) {
  const { load } = useMusic();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus"
        hidden
        data-testid="music-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void load(file);
        }}
      />
    </>
  );
}
