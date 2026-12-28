import type { DraftAnswersResponse, UserQuestions } from '@callback/shared';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  applicationDrafts, skills, userAnswers, userQuestions, userSkills, userWorkHistory,
} from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import { normalizeQuestion } from '../answers/normalize.js';
import { answerFromContact, type Contact, contactKind, loadContact } from './contactFacts.js';
import { slopProblems } from './slop.js';
import { nearHome } from './commute.js';
import { answerFromFacts, commutePlace, factKind } from './personalFacts.js';

export type Question = { question: string; options?: string[]; required?: boolean };
type Draft = DraftAnswersResponse['answers'][number];
type Proposal = Omit<Draft, 'question'>;
type BankEntry = { id: number; answer: string; firstUsedAt: Date | null };

const needsYou: Proposal = { answer: null, source: null, confidence: 'low' };
const exampleCount = 3;

// For a select or radio question, an answer only counts if it is one of the options.
function fitOptions(answer: string, options: string[] | undefined): string | null {
  if (!options?.length) return answer;
  return options.find((o) => o.trim().toLowerCase() === answer.trim().toLowerCase()) ?? null;
}

async function loadBank(db: Db, userId: number): Promise<Map<string, BankEntry>> {
  const rows = await db
    .select({ id: userAnswers.id, question: userAnswers.question, answer: userAnswers.answer, firstUsedAt: userAnswers.firstUsedAt })
    .from(userAnswers)
    .where(and(eq(userAnswers.userId, userId), eq(userAnswers.approved, true)))
    .orderBy(asc(userAnswers.id));
  return new Map(rows.map((r) => [normalizeQuestion(r.question), r]));
}

// Similar saved Q&As teach the model the user's voice; they are never reused as-is.
async function examplesFor(db: Db, userId: number, question: string) {
  const score = sql`word_similarity(${question}, ${userAnswers.question})`;
  return db
    .select({ question: userAnswers.question, answer: userAnswers.answer })
    .from(userAnswers)
    .where(and(eq(userAnswers.userId, userId), eq(userAnswers.approved, true), sql`${score} >= 0.3`))
    .orderBy(desc(score))
    .limit(exampleCount);
}

// Work history and skills only: EEO and salary facts never go to the model from here.
async function profileFacts(db: Db, userId: number): Promise<string> {
  const [jobs, skillRows] = await Promise.all([
    db.select().from(userWorkHistory).where(eq(userWorkHistory.userId, userId)).orderBy(desc(userWorkHistory.startDate)),
    db.select({ name: skills.name, years: userSkills.years }).from(userSkills)
      .innerJoin(skills, eq(skills.id, userSkills.skillId)).where(eq(userSkills.userId, userId)),
  ]);
  const work = jobs.map((j) => `- ${j.title} at ${j.company}, ${j.startDate} to ${j.endDate ?? 'now'}`);
  const known = skillRows.map((s) => `- ${s.name}${s.years === null ? '' : `, ${s.years} years`}`);
  return [`Work history:\n${work.join('\n') || '- none given'}`, `Skills:\n${known.join('\n') || '- none given'}`].join('\n\n');
}

const system = `You draft answers to job application questions for one applicant, in their own voice.
Write plainly and specifically, like a person typing: no buzzwords, no filler, no "I am excited to".
Keep it as short as a person would type in that box; vary sentence length; no em dashes.
Use only facts from the applicant's profile and example answers. Never invent employers, numbers or dates.
If the facts don't answer a question, set its answer to null.
Never guess a personal fact (name, email, phone, links, address or location, salary, work authorization,
visa or sponsorship, start date, notice, relocation, gender, race, veteran or disability status): return null instead.
When options are listed, the answer must be exactly one of them.
Reply with one JSON object: {"answers":[{"index":number,"answer":string|null,"confidence":"medium"|"low"}]}.
Use "medium" only when the facts clearly support the answer.`;

const replySchema = z.object({
  answers: z.array(z.object({
    index: z.number().int(),
    answer: z.string().trim().min(1).max(10000).nullable(),
    confidence: z.enum(['medium', 'low']),
  }).loose()).max(200),
});

async function promptFor(db: Db, userId: number, questions: Question[]): Promise<string> {
  const blocks = await Promise.all(questions.map(async (q, index) => {
    const examples = await examplesFor(db, userId, q.question);
    const shown = examples.map((e) => `  Example Q: ${e.question}\n  Example A: ${e.answer}`).join('\n');
    const options = q.options?.length ? `\n  Options: ${q.options.join(' | ')}` : '';
    return `${index}. ${q.question}${options}${shown ? `\n${shown}` : ''}`;
  }));
  return `${await profileFacts(db, userId)}\n\nQuestions:\n${blocks.join('\n\n')}`;
}

type Reply = z.infer<typeof replySchema>['answers'];

// Null when the model is down or its reply is unreadable.
async function ask(llm: LlmProvider, prompt: string): Promise<Reply | null> {
  try {
    const reply = await llm.generate({ system, prompt, json: true, temperature: 0.3 });
    return replySchema.parse(JSON.parse(reply)).answers;
  } catch {
    return null;
  }
}

function proposalFrom(reply: Reply | null, i: number, q: Question): Proposal {
  const hit = reply?.find((p) => p.index === i);
  const answer = hit?.answer ? fitOptions(hit.answer, q.options) : null;
  return answer && hit ? { answer, source: 'llm', confidence: hit.confidence } : needsYou;
}

// An option is the form's own wording, so only free text is checked.
const sloppy = (p: Proposal, q: Question) => !q.options?.length && p.answer !== null && slopProblems(p.answer).length > 0;

function rewritePrompt(base: string, questions: Question[], drafts: Proposal[], redo: number[]): string {
  const items = redo.map((i) =>
    `${i}. ${questions[i]!.question}\n  Your answer: ${drafts[i]!.answer}\n  Problems: ${slopProblems(drafts[i]!.answer!).join('; ')}`);
  return `${base}\n\nRewrite only these answers, fixing the problems listed. Same JSON shape, same indexes:\n${items.join('\n\n')}`;
}

// One call for all new questions, plus at most one rewrite call (Q31); Apply allows 180 s for the request.
async function draftWithLlm(db: Db, llm: LlmProvider, userId: number, questions: Question[]): Promise<Proposal[]> {
  if (questions.length === 0) return [];
  const prompt = await promptFor(db, userId, questions);
  const first = await ask(llm, prompt);
  // Model down or reply unreadable: every question becomes Needs you rather than failing Apply.
  if (!first) return questions.map(() => needsYou);
  const drafts = questions.map((q, i) => proposalFrom(first, i, q));
  const redo = drafts.flatMap((d, i) => (sloppy(d, questions[i]!) ? [i] : []));
  if (redo.length === 0) return drafts;

  const second = await ask(llm, rewritePrompt(prompt, questions, drafts, redo));
  for (const i of redo) {
    const again = proposalFrom(second, i, questions[i]!);
    // Still sloppy after one rewrite: the user writes it.
    drafts[i] = sloppy(again, questions[i]!) ? needsYou : again;
  }
  return drafts;
}

async function loadFacts(db: Db, userId: number): Promise<UserQuestions | null> {
  const [row] = await db.select().from(userQuestions).where(eq(userQuestions.userId, userId));
  return row ? withoutUserId(row) : null;
}

const withoutUserId = ({ userId: _userId, ...facts }: typeof userQuestions.$inferSelect): UserQuestions => facts;

type Personal = { facts: UserQuestions | null; contact: Contact | null };

const isPersonal = (q: Question) => contactKind(q.question) !== null || factKind(q.question) !== null;

// A personal fact: the stored value, or failing that an exact saved answer; never the model.
function fromFacts({ facts, contact }: Personal, q: Question): Proposal | null {
  const ck = contactKind(q.question);
  const fk = ck ? null : factKind(q.question);
  const answer = ck ? answerFromContact(ck, contact, q.options) : fk && answerFromFacts(fk, facts, q.options);
  return answer ? { answer, source: 'answerBank', confidence: 'high' } : null;
}

function fromBank(entry: BankEntry | undefined, q: Question): Proposal | null {
  const answer = entry ? fitOptions(entry.answer, q.options) : null;
  return answer ? { answer, source: 'answerBank', confidence: 'high' } : null;
}

export async function draftAnswers(
  db: Db, llm: LlmProvider, userId: number, applicationId: number, questions: Question[],
): Promise<Draft[]> {
  const existing = await db.select().from(applicationDrafts).where(eq(applicationDrafts.applicationId, applicationId));
  const known = new Map(existing.map((d) => [normalizeQuestion(d.question), d]));
  const [bank, facts, contact] = await Promise.all([loadBank(db, userId), loadFacts(db, userId), loadContact(db, userId)]);
  const personal: Personal = { facts, contact };

  // Only questions with no draft yet are drafted; a repeat question in one request is drafted once.
  const fresh = new Map<string, Question>();
  for (const q of questions) {
    const key = normalizeQuestion(q.question);
    if (!known.has(key) && !fresh.has(key)) fresh.set(key, q);
  }
  // canCommute only covers places near home; a commute question naming somewhere else isn't a saved fact.
  const farCommutes = new Set<string>();
  for (const [key, q] of fresh) {
    const place = factKind(q.question) === 'commute' ? commutePlace(q.question) : null;
    if (place && !(await nearHome(db, userId, place))) farCommutes.add(key);
  }
  const proposals = new Map<string, Proposal>();
  const fromSavedAnswer = new Set<string>();
  const forLlm: [string, Question][] = [];
  for (const [key, q] of fresh) {
    const fact = farCommutes.has(key) ? null : fromFacts(personal, q);
    const banked = fact ? null : fromBank(bank.get(key), q);
    if (banked) fromSavedAnswer.add(key);
    const answered = fact ?? banked ?? (isPersonal(q) ? needsYou : null);
    if (answered) proposals.set(key, answered);
    else forLlm.push([key, q]);
  }
  const drafted = await draftWithLlm(db, llm, userId, forLlm.map(([, q]) => q));
  forLlm.forEach(([key], i) => proposals.set(key, drafted[i]!));

  await db.transaction(async (tx) => {
    for (const [key, q] of fresh) {
      const p = proposals.get(key)!;
      await tx.insert(applicationDrafts).values({
        applicationId, question: q.question, answer: p.answer, source: p.source, confidence: p.confidence,
        saveToBank: p.source === 'llm', required: q.required ?? false,
      });
      const used = fromSavedAnswer.has(key) ? bank.get(key) : undefined;
      if (used && !used.firstUsedAt) {
        await tx.update(userAnswers).set({ firstUsedAt: new Date() })
          .where(and(eq(userAnswers.id, used.id), isNull(userAnswers.firstUsedAt)));
      }
    }
  });

  return questions.map((q) => {
    const key = normalizeQuestion(q.question);
    const prior = known.get(key);
    if (prior) {
      return { question: q.question, answer: prior.answer, source: prior.source, confidence: prior.confidence ?? 'low' };
    }
    return { question: q.question, ...proposals.get(key)! };
  });
}
