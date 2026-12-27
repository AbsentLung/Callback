import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export type FeedKeyHandlers = {
  next: () => void;
  previous: () => void;
  skip: () => void;
  apply: () => void;
  upvote: () => void;
  downvote: () => void;
};

const keyMap: Record<string, keyof FeedKeyHandlers> = {
  j: 'next',
  k: 'previous',
  s: 'skip',
  a: 'apply',
  ArrowUp: 'upvote',
  ArrowDown: 'downvote',
};

type KeyPress = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>;

export function feedAction(event: KeyPress): keyof FeedKeyHandlers | undefined {
  if (event.metaKey || event.ctrlKey || event.altKey) return undefined;
  return keyMap[event.key];
}

// Wireframe keys: J/K move, S skip, A apply, ↑/↓ vote. Web only; phones have no keyboard.
export function useFeedKeys(handlers: FeedKeyHandlers) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable="true"]');
      const action = typing ? undefined : feedAction(event);
      if (!action) return;
      event.preventDefault();
      latest.current[action]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
