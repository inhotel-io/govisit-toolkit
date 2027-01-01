import configData from '../avatar-config.json';

let idSequence = 0;
export const newId = (prefix: string) =>
  typeof crypto !== 'undefined' &&
  typeof (crypto as any).randomUUID === 'function'
    ? (crypto as any).randomUUID()
    : `${prefix}-${Date.now()}-${++idSequence}-${Math.random()
        .toString(16)
        .slice(2)}`;

// Returns the words (or whatever substrings based on the `separator`)
// in a string up until the point of meeting the`max` character limit
export function shorten(str: string | null, max: number, separator = ' ') {
  if (!str) {
    return '';
  } else if (str.length <= max) {
    return str;
  }

  return str.substr(0, str.lastIndexOf(separator, max)).concat('...');
}

export function setupPostMessageHandlers(w: any, handler: (msg: any) => void) {
  const cb = (msg: any) => {
    handler(msg);
  };

  if (w.addEventListener) {
    w.addEventListener('message', cb);

    return () => w.removeEventListener('message', cb);
  } else {
    w.attachEvent('onmessage', cb);

    return () => w.detachEvent('message', cb);
  }
}

export const loadAvatarConfig = (assistantProfile: string): string => {
  const data = configData['assistant-profile-to-avatar-url']; // Access the array
  const config = data.find(
    (item) => item['assistant-profile'] === assistantProfile
  );
  return config
    ? config['avatar-url']
    : data.find((item) => item['assistant-profile'] === 'default')![
        'avatar-url'
      ];
};
