const seenKey = 'scoreweave.intro.seen';

// Without device storage the flag only lasts for this page load.
let seenHere = false;

export function hasSeenIntro() {
  if (seenHere) return true;
  try {
    return localStorage.getItem(seenKey) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen() {
  seenHere = true;
  try {
    localStorage.setItem(seenKey, '1');
  } catch {
    // The app remains usable when device storage is unavailable.
  }
}
