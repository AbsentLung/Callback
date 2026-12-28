import type { ApplyResult, ApplyStep, ApplyTarget, ApprovedAnswers, DraftAnswersResponse, Id } from '@callback/shared';

// required is as the form marks it, so Core can tell a must-answer question from an optional one.
export type DraftQuestion = { question: string; options?: string[]; required: boolean };
export type DraftAnswer = DraftAnswersResponse['answers'][number];

/** Apply's only way to reach Core: the /internal/applications/:id routes. */
export interface CoreClient {
  getApplication(applicationId: Id): Promise<ApplyTarget>;
  draftAnswers(applicationId: Id, questions: DraftQuestion[]): Promise<DraftAnswer[]>;
  approvedAnswers(applicationId: Id): Promise<ApprovedAnswers>;
  progress(applicationId: Id, step: ApplyStep, message: string): Promise<void>;
  result(applicationId: Id, result: ApplyResult): Promise<void>;
}

/** Test stand-in for Core: answers come from a fixed question → draft table. */
export class MemoryCoreClient implements CoreClient {
  readonly drafted: DraftQuestion[][] = [];
  readonly events: { step: ApplyStep; message: string }[] = [];
  readonly results: ApplyResult[] = [];
  // What Core would have in application_answers; tests set it to stand in for an approval.
  approved: ApprovedAnswers = { appliedAt: null, answers: [] };
  application: ApplyTarget = {
    mode: 'C', url: 'http://127.0.0.1/', resumeKey: 'resumes/test.pdf', resumeName: 'resume.pdf', autopilot: 'answeredOnly',
    source: 'Greenhouse', externalId: 'test-job', boardToken: null, coverLetterKey: null, coverLetterName: null,
  };

  private readonly bank: Map<string, Omit<DraftAnswer, 'question'>>;

  constructor(bank: ReadonlyMap<string, Omit<DraftAnswer, 'question'>>) {
    this.bank = new Map(bank);
  }

  override(question: string, draft: Omit<DraftAnswer, 'question'>): void {
    this.bank.set(question, draft);
  }

  async draftAnswers(_id: Id, questions: DraftQuestion[]): Promise<DraftAnswer[]> {
    this.drafted.push(questions);
    return questions.map(({ question }) => ({
      question,
      // Like Core: a question it can't answer comes back as a null draft ("Needs you").
      ...(this.bank.get(question) ?? { answer: null, source: null, confidence: 'low' }),
    }));
  }

  async getApplication(_id: Id): Promise<ApplyTarget> {
    return this.application;
  }

  async approvedAnswers(_id: Id): Promise<ApprovedAnswers> {
    return this.approved;
  }

  async progress(_id: Id, step: ApplyStep, message: string): Promise<void> {
    this.events.push({ step, message });
  }

  async result(_id: Id, result: ApplyResult): Promise<void> {
    this.results.push(result);
  }
}
