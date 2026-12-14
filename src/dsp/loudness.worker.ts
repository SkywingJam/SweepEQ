import { analyse, type Analysis, type AnalysisRequest } from './analyse';

export type LoudnessReply = { ok: true; result: Analysis } | { ok: false };

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage(reply: LoudnessReply): void;
};

worker.onmessage = ({ data }) => {
  try {
    worker.postMessage({ ok: true, result: analyse(data) });
  } catch {
    worker.postMessage({ ok: false });
  }
};
