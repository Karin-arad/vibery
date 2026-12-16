/** Fixture data seeded by e2e/global-setup.ts, shared with specs through process.env. */
export type FixtureApp = { slug: string; name: string; appUrl: string };

export type Fixtures = {
  builderId: string;
  builderName: string;
  builderBio: string;
  apps: {
    poet: FixtureApp; // writing, free, PWA, 3 screenshots, 12 opens, he translation
    pantry: FixtureApp; // design, paid "$4" with payment link, 3 opens
    ink: FixtureApp; // writing, paid
    remix: FixtureApp; // ai, free
    hebrew: FixtureApp & { description: string }; // writing, free, Hebrew-only
    draft: FixtureApp; // writing, free, unpublished
    [key: string]: FixtureApp;
  };
};

export function fixtures(): Fixtures {
  const raw = process.env.E2E_FIXTURES;
  if (!raw) throw new Error('E2E_FIXTURES is not set; run through `npm run e2e` (global setup seeds it).');
  return JSON.parse(raw) as Fixtures;
}
