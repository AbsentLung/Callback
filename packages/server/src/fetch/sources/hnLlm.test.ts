import { describe, expect, it } from 'vitest';
import { readLlmReply } from './hnLlm.js';

const text = 'Zoo -- https://zoo.dev -- Los Angeles (hybrid) or US remote. We are hiring a Senior Rust Engineer and a Product Designer.';
const reply = (company: string | null, roles: object[]) => JSON.stringify({ company, roles });
const role = (title: string, extra: object = {}) => ({ title, locations: ['Los Angeles'], remote: false, employment: 'fullTime', ...extra });

describe('readLlmReply', () => {
  it('keeps roles the comment names, marking remote places', () => {
    expect(readLlmReply(reply('Zoo', [role('Senior Rust Engineer'), role('Product Designer', { locations: ['US'], remote: true })]), text)).toEqual({
      companyName: 'Zoo',
      roles: [
        { title: 'Senior Rust Engineer', locationNames: ['Los Angeles'], workSetup: 'unknown', employment: 'fullTime', pay: null },
        { title: 'Product Designer', locationNames: ['Remote, US'], workSetup: 'remote', employment: 'fullTime', pay: null },
      ],
    });
  });

  it('says a comment with no company or roles is not a job post', () => {
    expect(readLlmReply(reply(null, []), text)).toBe('notAJob');
    expect(readLlmReply(reply('Zoo', []), text)).toBe('notAJob');
  });

  it('drops titles the comment never says, and distrusts a made-up company or bad JSON', () => {
    expect(readLlmReply(reply('Zoo', [role('Staff ML Engineer'), role('Product Designer')]), text)).toMatchObject({ roles: [{ title: 'Product Designer' }] });
    expect(readLlmReply(reply('Zoo', [role('Staff ML Engineer')]), text)).toBeNull();
    expect(readLlmReply(reply('Zoom', [role('Product Designer')]), text)).toBeNull();
    expect(readLlmReply('not json', text)).toBeNull();
    expect(readLlmReply(JSON.stringify({ company: 'Zoo', roles: [{ title: 'Product Designer' }] }), text)).toBeNull();
  });
});
