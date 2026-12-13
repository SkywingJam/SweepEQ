import { CircleQuestionMark } from 'lucide-react';
import { useDict } from '../lib/context';

interface Props {
  title: string;
  intro: string;
  onHelp?: () => void;
}

export function StageHeader({ title, intro, onHelp }: Props) {
  const t = useDict();
  return (
    <div className="stage-header">
      <div>
        <h1>{title}</h1>
        <p>{intro}</p>
      </div>
      {onHelp && (
        <button type="button" className="button quiet" onClick={onHelp}>
          <CircleQuestionMark aria-hidden />
          {t.help}
        </button>
      )}
    </div>
  );
}
