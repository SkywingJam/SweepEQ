/** The steps of the guided flow, in the order a listening test visits them. */
export const FLOW_STEPS = [
  'prep',
  'volume',
  'listen',
  'mark',
  'tuneIntro',
  'tune',
  'result',
  'voicing',
  'slots',
  'done',
] as const;
export type FlowStep = (typeof FLOW_STEPS)[number] | 'import';
export const ALL_STEPS: readonly FlowStep[] = [...FLOW_STEPS, 'import'];

export const TOOLS = ['sweep', 'tune', 'voicing', 'compress', 'listen'] as const;
export type Tool = (typeof TOOLS)[number];

export type Route =
  | { view: 'home' }
  | { view: 'flow'; step: FlowStep }
  | { view: 'tools'; tool: Tool };

/** Progress bar segments. The path from a pasted EQ has only two. */
export const PHASES: FlowStep[][] = [
  ['prep', 'volume'],
  ['listen', 'mark'],
  ['tuneIntro', 'tune', 'result'],
  ['voicing', 'slots', 'done'],
];
export const IMPORT_PHASES: FlowStep[][] = [['import'], ['voicing', 'slots', 'done']];

/** Steps that make sound. A new visit sets the volume before any of them. */
export const NEEDS_VOLUME: readonly FlowStep[] = ['listen', 'mark', 'tuneIntro', 'tune'];

/** Where the guide button of each tool leads. Listening to music is not a guided step. */
export const TOOL_STEP: Partial<Record<Tool, FlowStep>> = {
  sweep: 'listen',
  tune: 'tuneIntro',
  voicing: 'voicing',
  compress: 'slots',
};

export const isStep = (value: unknown): value is FlowStep =>
  typeof value === 'string' && (ALL_STEPS as readonly string[]).includes(value);
const isTool = (value: unknown): value is Tool =>
  typeof value === 'string' && (TOOLS as readonly string[]).includes(value);

/** Reads `#/`, `#/flow/<step>` and `#/tools/<tool>`. Anything else is the home page. */
export function parseHash(hash: string): Route {
  const [, view, sub] = hash.replace(/^#/, '').split('/');
  if (view === 'flow' && isStep(sub)) return { view, step: sub };
  if (view === 'tools' && isTool(sub)) return { view, tool: sub };
  return { view: 'home' };
}

export function formatHash(route: Route): string {
  if (route.view === 'flow') return `#/flow/${route.step}`;
  if (route.view === 'tools') return `#/tools/${route.tool}`;
  return '#/';
}
