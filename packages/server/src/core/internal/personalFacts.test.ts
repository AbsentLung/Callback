import type { UserQuestions } from '@callback/shared';
import { describe, expect, it } from 'vitest';
import { answerFromFacts, commutePlace, factKind } from './personalFacts.js';

const facts: UserQuestions = {
  workAuthorized: true, needsSponsorship: false, desiredSalary: 185000, startDate: '2027-02-01',
  noticeDays: 14, willingToRelocate: false, canCommute: true, gender: 'female', race: 'declined',
  veteran: 'notVeteran', disability: 'no',
};

describe('factKind', () => {
  it.each([
    ['What are your salary expectations?', 'salary'],
    ['Desired compensation (USD)', 'salary'],
    ['Are you legally authorized to work in the United States?', 'workAuthorized'],
    ['Will you now or in the future require sponsorship for employment visa status?', 'sponsorship'],
    ['Are you authorized to work here without sponsorship?', 'authorizedNoSponsor'],
    ['Are you legally authorized to work in the U.S. without visa sponsorship?', 'authorizedNoSponsor'],
    ['Are you authorized to work in Canada?', 'authorizedElsewhere'],
    ['Do you have the right to work in the UK?', 'authorizedElsewhere'],
    ['Will you require sponsorship to work in Germany?', 'authorizedElsewhere'],
    ['Are you authorized to work in the country where this job is located?', 'authorizedElsewhere'],
    ['Will you now or in the future require sponsorship?', 'sponsorship'],
    ['What is your current salary?', 'currentSalary'],
    ['Pronouns', 'pronouns'],
    ['What are your pronouns?', 'pronouns'],
    ['When can you start?', 'startDate'],
    ['What is your notice period?', 'notice'],
    ['Are you open to relocation?', 'relocation'],
    ['Can you commute to our NYC office?', 'commute'],
    ['Gender', 'gender'],
    ['Are you Hispanic/Latino?', 'race'],
    ['Veteran status', 'veteran'],
    ['Disability status', 'disability'],
    ['Are you a US citizen?', 'citizenship'],
    ['Are you a citizen of the United States?', 'citizenship'],
    ['Citizenship status', 'citizenship'],
  ])('%s → %s', (question, kind) => {
    expect(factKind(question)).toBe(kind);
  });

  it('leaves ordinary questions to the bank and the model', () => {
    for (const q of [
      'Why do you want to work here?', 'Describe a project you led', 'Link to your portfolio',
      'Describe a race condition you fixed', 'Have you worked with Visa or Mastercard payment APIs?',
      'Have you built compensation or payroll software?', 'Are you eligible for a security clearance?',
      'I have read the privacy notice', 'Tell us about a time you had to start over',
      'What draws you to our corporate citizenship work?',
    ]) {
      expect(factKind(q)).toBeNull();
    }
  });
});

describe('commutePlace', () => {
  it.each([
    ['Can you commute to our Austin office?', 'austin'],
    ['Are you able to commute to our office in San Francisco 3 days a week?', 'san francisco'],
    ['Are you willing to commute to New York City on a hybrid basis?', 'new york city'],
    ['Are you able to commute to the office?', null],
    ['Are you willing to commute?', null],
  ])('%s → %s', (question, place) => {
    expect(commutePlace(question)).toBe(place);
  });
});

describe('answerFromFacts', () => {
  it('answers free-text questions from the saved fact', () => {
    expect(answerFromFacts('salary', facts)).toBe('185000');
    expect(answerFromFacts('startDate', facts)).toBe('2027-02-01');
    expect(answerFromFacts('notice', facts)).toBe('14 days');
    expect(answerFromFacts('workAuthorized', facts)).toBe('Yes');
    expect(answerFromFacts('relocation', facts)).toBe('No');
  });

  it('picks the matching option without confusing near neighbors', () => {
    expect(answerFromFacts('gender', facts, ['Male', 'Female', 'Decline to self-identify'])).toBe('Female');
    expect(answerFromFacts('race', facts, ['White', 'Asian', 'I don’t wish to answer'])).toBe('I don’t wish to answer');
    expect(answerFromFacts('veteran', facts, [
      'I identify as one or more of the classifications of protected veteran',
      'I am not a protected veteran',
      'I prefer not to answer',
    ])).toBe('I am not a protected veteran');
    expect(answerFromFacts('disability', facts, [
      'Yes, I have a disability (or previously had a disability)',
      'No, I do not have a disability and have not had one in the past',
      'I do not want to answer',
    ])).toMatch(/^No, I do not have/);
    expect(answerFromFacts('sponsorship', facts, ['Yes', 'No'])).toBe('No');
  });

  it('says Yes to "authorized without sponsorship" only when both facts allow it', () => {
    const ask = (f: Partial<UserQuestions>) => answerFromFacts('authorizedNoSponsor', { ...facts, ...f }, ['Yes', 'No']);
    expect(ask({ workAuthorized: true, needsSponsorship: false })).toBe('Yes');
    expect(ask({ workAuthorized: false, needsSponsorship: null })).toBe('No');
    expect(ask({ workAuthorized: null, needsSponsorship: true })).toBe('No');
    expect(ask({ workAuthorized: true, needsSponsorship: null })).toBeNull();
    expect(ask({ workAuthorized: null, needsSponsorship: false })).toBeNull();
  });

  it('never fills current salary, pronouns or non-US authorization from saved facts', () => {
    expect(answerFromFacts('currentSalary', facts)).toBeNull();
    expect(answerFromFacts('pronouns', facts)).toBeNull();
    expect(answerFromFacts('authorizedElsewhere', facts, ['Yes', 'No'])).toBeNull();
    expect(answerFromFacts('citizenship', facts, ['Yes', 'No'])).toBeNull();
  });

  it('returns null when the fact is unset, there are no facts, or no option fits', () => {
    expect(answerFromFacts('salary', { ...facts, desiredSalary: null })).toBeNull();
    expect(answerFromFacts('gender', null)).toBeNull();
    expect(answerFromFacts('veteran', { ...facts, veteran: null }, ['Yes', 'No'])).toBeNull();
    expect(answerFromFacts('salary', facts, ['$100k–$150k', '$150k–$200k'])).toBeNull();
    expect(answerFromFacts('gender', facts, ['Man', 'Prefer not to say'])).toBeNull();
  });
});
