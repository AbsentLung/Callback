import { describe, expect, it } from 'vitest';
import { answerFromContact, type Contact, contactKind } from './contactFacts.js';

const contact: Contact = {
  fullName: 'Sam Rivera Diaz', email: 'sam@example.com', phone: '555-0100', linkedinUrl: 'https://linkedin.com/in/sam',
  githubUrl: null, postalCode: '11201', location: 'Brooklyn, New York',
};

describe('contactKind', () => {
  it.each([
    ['Full name', 'fullName'], ['Name', 'fullName'], ['First Name', 'firstName'], ['Last name', 'lastName'],
    ['Email', 'email'], ['E-mail address', 'email'], ['Phone', 'phone'], ['Mobile phone number', 'phone'],
    ['LinkedIn Profile', 'linkedin'], ['GitHub URL', 'github'], ['Zip code', 'postalCode'],
    ['Location (City)', 'location'], ['Where are you currently located?', 'location'], ['Preferred name', 'preferredName'],
  ])('%s → %s', (question, kind) => {
    expect(contactKind(question)).toBe(kind);
  });

  it('ignores questions that only mention a contact word', () => {
    for (const q of [
      'Name of your current employer', 'Have you used LinkedIn Recruiter?', 'Describe a GitHub Action you wrote',
      'Which email clients have you supported?', 'Why this location?',
    ]) expect(contactKind(q)).toBeNull();
  });
});

describe('answerFromContact', () => {
  it('fills stored fields and splits the name', () => {
    expect(answerFromContact('firstName', contact)).toBe('Sam');
    expect(answerFromContact('lastName', contact)).toBe('Rivera Diaz');
    expect(answerFromContact('email', contact)).toBe('sam@example.com');
    expect(answerFromContact('location', contact)).toBe('Brooklyn, New York');
  });

  it('returns null when unset, one-word name, preferred name, or a select', () => {
    expect(answerFromContact('github', contact)).toBeNull();
    expect(answerFromContact('lastName', { ...contact, fullName: 'Sam' })).toBeNull();
    expect(answerFromContact('preferredName', contact)).toBeNull();
    expect(answerFromContact('email', contact, ['a', 'b'])).toBeNull();
  });
});
