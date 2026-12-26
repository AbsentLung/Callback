import type { ApplyResult, DraftAnswersResponse, Id } from '@callback/shared';

export type DraftQuestion = { question: string; options?: string[] };
export type DraftAnswer = DraftAnswersResponse['answers'][number];

/** Apply's only way to reach Core: the three /internal/applications/:id routes. */
export interface CoreClient {
  draftAnswers(applicationId: Id, questions: DraftQuestion[]): Promise<DraftAnswer[]>;
  progress(applicationId: Id, step: string, message: string): Promise<void>;
  result(applicationId: Id, result: ApplyResult): Promise<void>;
}

/** Test stand-in for Core: answers come from a fixed question → draft table. */
export class MemoryCoreClient implements CoreClient {
  readonly drafted: DraftQuestion[][] = [];
  readonly events: { step: string; message: string }[] = [];
  readonly results: ApplyResult[] = [];

  constructor(private readonly bank: ReadonlyMap<string, Omit<DraftAnswer, 'question'>>) {}

  async draftAnswers(_id: Id, questions: DraftQuestion[]): Promise<DraftAnswer[]> {
    this.drafted.push(questions);
    return questions.map(({ question }) => ({
      question,
      ...(this.bank.get(question) ?? { answer: '', source: 'llm', confidence: 'low' }),
    }));
  }

  async progress(_id: Id, step: string, message: string): Promise<void> {
    this.events.push({ step, message });
  }

  async result(_id: Id, result: ApplyResult): Promise<void> {
    this.results.push(result);
  }
}
