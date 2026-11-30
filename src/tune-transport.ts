import { beatsPerMeasure } from './phrase';
import { tuneBeatDuration } from './tune';

export function nextTuneBeat(start: number, context: BaseAudioContext) {
  // Leave two render quanta for the browser to accept the source handoff.
  const earliest = context.currentTime + 256 / context.sampleRate;
  return Math.max(0, Math.ceil((earliest - start) / tuneBeatDuration));
}

export function nextTuneMeasure(start: number, context: BaseAudioContext) {
  return Math.ceil(nextTuneBeat(start, context) / beatsPerMeasure) * beatsPerMeasure;
}

export function createTuneTrack(output: AudioNode, start: number, endBeat?: number) {
  const context = output.context;
  const timeAt = (beat: number) => start + tuneBeatDuration * beat;
  const revisions: { beat: number; source?: AudioBufferSourceNode }[] = [];

  function replace(beat: number, buffer: AudioBuffer | undefined, cycleBeats: number) {
    if (endBeat !== undefined && beat >= endBeat) return;
    // Retain the current revision and those the render clock has yet to reach.
    const renderTime = context.currentTime;
    while (revisions[1] && timeAt(revisions[1].beat) <= renderTime) revisions.shift();
    const superseded = revisions.findIndex(revision => revision.beat >= beat);
    if (superseded !== -1) {
      for (const { source } of revisions.splice(superseded)) {
        source?.stop();
        source?.disconnect();
      }
    }
    const when = timeAt(beat);
    revisions.at(-1)?.source?.stop(when);
    const source = buffer ? context.createBufferSource() : undefined;
    if (source && buffer) {
      source.buffer = buffer;
      source.loop = true;
      // Compensate for the nearest whole frame so the loop stays on the same beat grid.
      source.playbackRate.value = buffer.duration / (cycleBeats * tuneBeatDuration);
      source.connect(output);
      source.addEventListener('ended', () => source.disconnect(), { once: true });
      source.start(when, (beat % cycleBeats) * buffer.duration / cycleBeats);
      if (endBeat !== undefined) source.stop(timeAt(endBeat));
    }
    revisions.push({ beat, source });
  }

  function stop() {
    for (const { source } of revisions.splice(0)) {
      source?.stop();
      source?.disconnect();
    }
  }

  return { replace, stop };
}
