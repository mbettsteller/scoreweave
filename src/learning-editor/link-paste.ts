import { isolateHistory } from '@codemirror/commands';
import { Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { hash2code } from '@strudel/core';

type LinkProblem = 'shortLink' | 'invalidLink';

export function strudelLinkPaste(options: {
  startCode: string;
  confirmReplacement: () => boolean;
  showProblem: (problem: LinkProblem) => void;
}) {
  return Prec.high(EditorView.domEventHandlers({
    paste(event, view) {
      const pasted = event.clipboardData?.getData('text/plain').trim();
      if (!pasted) return false;
      let url: URL;
      try {
        url = new URL(pasted);
      } catch {
        return false;
      }
      if (!['https:', 'http:'].includes(url.protocol)
        || !(url.hostname === 'strudel.cc' || url.hostname.endsWith('.strudel.cc'))) return false;
      if (!url.hash && !url.searchParams.has('id') && !/^\?[\w-]+$/.test(url.search)) return false;

      event.preventDefault();
      if (!url.hash) {
        options.showProblem('shortLink');
        return true;
      }
      let source: string;
      try {
        source = hash2code(url.hash.slice(1));
        if (!source.trim()) throw new Error('Empty shared code.');
      } catch {
        options.showProblem('invalidLink');
        return true;
      }
      if (view.state.doc.toString() !== options.startCode && !options.confirmReplacement()) return true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: source },
        selection: { anchor: 0 },
        annotations: isolateHistory.of('full'),
        userEvent: 'input.paste',
        scrollIntoView: true,
      });
      return true;
    },
  }));
}
