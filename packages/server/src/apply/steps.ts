// Same values as app-ui's applySteps; switch to the @callback/shared export once that lands.
export const applySteps = ['opening', 'reading', 'drafting', 'waitingForYou', 'submitting'] as const;
export type ApplyStep = (typeof applySteps)[number];
