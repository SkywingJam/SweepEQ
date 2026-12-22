import { Fragment } from 'react';

const CHINESE = /[\u4e00-\u9fff]/;
/** Phrases up to this width fit on one line of the smallest phone. In Chinese characters. */
const FITS = 14;

const widthOf = (phrase: string) => [...phrase].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e80 ? 1 : 0.6), 0);

/**
 * Chinese text that breaks after its punctuation instead of inside a phrase. The
 * style sheet turns the breaks between characters off, and Safari then needs to be
 * told where one is still allowed. The spaces around Latin words and figures would
 * break too, so a short phrase holds on to them. English stays as it is.
 */
export function Phrases({ children }: { children: string }) {
  if (!CHINESE.test(children)) return children;
  const phrases = children.match(/[^，。；：？！、]+[，。；：？！、”]*/g) ?? [children];
  return phrases.map((phrase, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {widthOf(phrase) <= FITS ? phrase.replaceAll(' ', '\u00a0') : phrase}
    </Fragment>
  ));
}
