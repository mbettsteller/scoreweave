// The device key the app sets once the Intro has played or been skipped.
export const firstVisitKey = 'scoreweave.intro.seen';

export const appPreview = `http://127.0.0.1:${process.env.SCOREWEAVE_PORT ?? '4173'}`;
export const appOrigin = new URL(process.env.SCOREWEAVE_BASE_URL || appPreview).origin;

export function seenIntroState(origin = appOrigin, extra: { name: string; value: string }[] = []) {
  return {
    cookies: [],
    origins: [{ origin, localStorage: [{ name: firstVisitKey, value: '1' }, ...extra] }],
  };
}
