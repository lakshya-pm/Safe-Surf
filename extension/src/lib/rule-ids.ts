/** In the ad and tracker lists, exceptions start here, so the menu can count only what was blocked. */
export const FIRST_ALLOW_ID = 1_000_000;

/** Higher priorities win. A trusted site beats a warning, and a warning beats a pause in ad blocking. */
export const PRIORITY = { pause: 10, threat: 100, allow: 200 } as const;

export const DYNAMIC = { feedPage: 1, feedParts: 2, sitePage: 3, siteParts: 4, trustedPage: 6, trustedParts: 7, paused: 8, pages: 1_000 } as const;
export const SESSION = { onceSites: 1, oncePages: 1_000 } as const;
