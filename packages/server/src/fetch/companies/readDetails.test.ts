import { describe, expect, it } from 'vitest';
import { readCompanyDetails, readDetailsReply } from './readDetails.js';

const lists = {
  markets: ['Adtech', 'Crypto', 'Fintech'],
  sizes: [
    { label: 'Small', minEmployees: 11, maxEmployees: 50 },
    { label: 'Enterprise', minEmployees: 1001, maxEmployees: null },
  ],
};
const posting = 'Senior Engineer\nWe build payments software for small banks. We are a team of 40 people in Brooklyn.';
const read = (reply: unknown) => readDetailsReply(JSON.stringify(reply), posting, lists);

describe('readDetailsReply', () => {
  it('keeps answers the posting backs up word for word', () => {
    expect(read({
      markets: [{ name: 'fintech', quote: 'payments software for  small banks' }],
      size: { label: 'Small', quote: 'a team of 40 people' },
    })).toEqual({ markets: ['Fintech'], size: 'Small' });
  });

  it('leaves both empty when the posting does not say', () => {
    expect(read({ markets: [], size: 'unknown' })).toEqual({ markets: [], size: null });
  });

  it('drops a guess: a quote the posting lacks, or a name not on the list', () => {
    expect(read({
      markets: [{ name: 'Crypto', quote: 'blockchain' }, { name: 'Banking', quote: 'small banks' }],
      size: { label: 'Enterprise', quote: 'a global enterprise' },
    })).toEqual({ markets: [], size: null });
    expect(read({ markets: [{ name: 'Fintech', quote: '  ' }], size: { label: 'Medium', quote: 'a team of 40 people' } }))
      .toEqual({ markets: [], size: null });
  });

  it('returns null for a reply it cannot use', () => {
    expect(readDetailsReply('not json', posting, lists)).toBeNull();
    expect(read({ markets: 'Fintech' })).toBeNull();
  });
});

describe('readCompanyDetails', () => {
  it('asks once with the lists in the prompt and the posting as input', async () => {
    const requests: { system?: string; prompt: string }[] = [];
    const llm = { generate: async (r: { system?: string; prompt: string }) => (requests.push(r), '{"markets": [], "size": "unknown"}') };
    expect(await readCompanyDetails(llm, posting, lists)).toEqual({ markets: [], size: null });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.system).toContain('"Fintech"');
    expect(requests[0]!.system).toContain('"Enterprise" (1001+ employees)');
    expect(requests[0]!.prompt).toContain('payments software');
  });
});
