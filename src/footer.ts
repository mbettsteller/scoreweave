/**
 * The footer is a list of links in index.html. Each link names its label with
 * data-footer="key"; the key is looked up in the locale resources. Adding a link means one
 * list item in index.html and one key per language, nothing else.
 */
export function localizeFooter(labels: Record<string, string>) {
  for (const link of document.querySelectorAll<HTMLElement>('footer [data-footer]')) {
    const label = labels[link.dataset.footer!];
    if (label) link.textContent = label;
  }
}
