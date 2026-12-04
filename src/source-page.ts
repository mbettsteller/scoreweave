import './style.css';
import { languageFor } from './naming';
import { de } from './locales/de';
import { en } from './locales/en';
import { productName, sourceRepository } from './product';

const revision = import.meta.env.SCOREWEAVE_SOURCE_REVISION;
const archive = import.meta.env.SCOREWEAVE_SOURCE_ARCHIVE;
const dirty = import.meta.env.SCOREWEAVE_SOURCE_DIRTY === 'true';

const language = languageFor(navigator.language);
const copy = (language === 'de' ? de : en).source;

document.documentElement.lang = language;
document.title = `${copy.heading(productName)} · ${productName}`;

const main = document.querySelector<HTMLElement>('#source')!;
main.replaceChildren();

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, attributes: Record<string, string> = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

main.append(element('h1', copy.heading(productName), { id: 'source-heading' }), element('p', copy.intro(productName)));

if (revision) {
  const commit = element('code', revision, { 'data-testid': 'source-commit' });
  const line = element('p');
  line.append(`${copy.commit} `, commit);
  const links = element('ul');
  if (archive) {
    const item = element('li');
    item.append(element('a', copy.download, { href: `./${archive}`, download: '' }), ` (${archive})`);
    links.append(item);
  }
  const browse = element('li');
  browse.append(element('a', copy.browse, { href: `${sourceRepository}/tree/${revision}` }));
  links.append(browse);
  main.append(line, links);
  if (dirty) main.append(element('p', copy.dirty));
} else {
  main.append(element('p', copy.unknown));
}

const back = element('p');
back.append(element('a', copy.back(productName), { href: '../' }), ' · ', element('a', copy.licenses, { href: '../notices/index.html' }));
main.append(back);
