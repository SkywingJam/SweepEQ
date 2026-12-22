import { Phrases } from './Phrases';

interface Props {
  title: string;
  intro: string;
}

export function StageHeader({ title, intro }: Props) {
  return (
    <div className="stage-header">
      <h1>{title}</h1>
      <p>
        <Phrases>{intro}</Phrases>
      </p>
    </div>
  );
}
