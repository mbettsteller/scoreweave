import type { Locator } from '@playwright/test';

export function shareLink(code: string, host = 'strudel.cc') {
  const hash = encodeURIComponent(Buffer.from(code, 'utf8').toString('base64'));
  return `https://${host}/#${hash}`;
}

export async function pasteCode(source: Locator, text: string) {
  await source.focus();
  await source.evaluate((element, payload) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', payload);
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    // Firefox ignores clipboardData from the ClipboardEvent initializer for synthetic events.
    Object.defineProperty(paste, 'clipboardData', { value: clipboardData });
    element.dispatchEvent(paste);
  }, text);
}
