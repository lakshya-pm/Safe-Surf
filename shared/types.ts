export const CATEGORIES = {
  phishing: 'Fake login or stolen details',
  scam: 'Scam or fake offer',
  shop: 'Fake shop or no delivery',
  malware: 'Virus or unsafe download',
  other: 'Something else',
} as const;

export type Category = keyof typeof CATEGORIES;
export const isCategory = (value: unknown): value is Category => typeof value === 'string' && Object.hasOwn(CATEGORIES, value);

/** none: too little to go on. review: waiting for a person. */
export type Status = 'none' | 'review' | 'caution' | 'danger';
export type ReportKind = 'danger' | 'safe';

export type ListEntry = { key: string; status: 'caution' | 'danger'; category: Category; reports: number; disputed: boolean };
export type CommunityList = { generatedAt: string; sites: ListEntry[] };

/** One site in a hash-prefix answer. The full hash lets the extension pick its own. */
export type SiteSummary = {
  hash: string;
  status: Status;
  reports: number;
  safeVotes: number;
  category: Category | null;
  disputed: boolean;
};

export type MyReport = {
  key: string;
  kind: ReportKind;
  category: Category | null;
  outcome: 'upheld' | 'rejected' | null;
};

export const MAX_NOTE_LENGTH = 280;
