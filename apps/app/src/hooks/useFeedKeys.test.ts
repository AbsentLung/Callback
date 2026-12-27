import { feedAction } from './useFeedKeys';

const press = (key: string, mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey', boolean>> = {}) =>
  feedAction({ key, metaKey: false, ctrlKey: false, altKey: false, ...mods });

it('maps the wireframe keys to feed actions', () => {
  expect(press('j')).toBe('next');
  expect(press('k')).toBe('previous');
  expect(press('s')).toBe('skip');
  expect(press('a')).toBe('apply');
  expect(press('ArrowUp')).toBe('upvote');
  expect(press('ArrowDown')).toBe('downvote');
});

it('ignores other keys and browser shortcuts', () => {
  expect(press('x')).toBeUndefined();
  expect(press('a', { metaKey: true })).toBeUndefined();
  expect(press('s', { ctrlKey: true })).toBeUndefined();
});
