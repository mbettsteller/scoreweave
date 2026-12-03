import { beatsPerMeasure } from './phrase';
import { tuneBeatDuration } from './tune';

export function earliestTuneStart(context: BaseAudioContext, release = 0) {
  // Leave two render quanta for the browser to accept the source handoff.
  return context.currentTime + release + 256 / context.sampleRate;
}

export function nextTuneBeat(start: number, context: BaseAudioContext, release = 0) {
  const earliest = earliestTuneStart(context, release);
  return Math.max(0, Math.ceil((earliest - start) / tuneBeatDuration));
}

export function nextTuneMeasure(start: number, context: BaseAudioContext) {
  return Math.ceil(nextTuneBeat(start, context) / beatsPerMeasure) * beatsPerMeasure;
}

export function createTuneTrack(output: AudioNode, start: number, endBeat?: number, release = 0) {
  const context = output.context;
  const timeAt = (beat: number) => start + tuneBeatDuration * beat;
  const revisions: { beat: number; source?: AudioBufferSourceNode; level?: GainNode }[] = [];

  function discard({ source, level }: typeof revisions[number]) {
    source?.stop();
    source?.disconnect();
    level?.disconnect();
  }

  function replace(beat: number, buffer: AudioBuffer | undefined, cycleBeats: number) {
    if (endBeat !== undefined && beat >= endBeat) return;
    // Retain the current revision and those the render clock has yet to reach.
    const renderTime = context.currentTime;
    while (revisions[1] && timeAt(revisions[1].beat) <= renderTime) revisions.shift();
    const superseded = revisions.findIndex(revision => revision.beat >= beat);
    if (superseded !== -1) revisions.splice(superseded).forEach(discard);
    const when = timeAt(beat);
    const previous = revisions.at(-1);
    if (previous?.level) {
      // Replacing a pending handoff reschedules its release before it reaches the render clock.
      const { gain } = previous.level;
      gain.cancelScheduledValues(renderTime);
      gain.setValueAtTime(1, when - release);
      gain.linearRampToValueAtTime(0, when);
    }
    previous?.source?.stop(when);
    const source = buffer ? context.createBufferSource() : undefined;
    const level = source && release ? context.createGain() : undefined;
    if (source && buffer) {
      source.buffer = buffer;
      source.loop = true;
      // Compensate for the nearest whole frame so the loop stays on the same beat grid.
      source.playbackRate.value = buffer.duration / (cycleBeats * tuneBeatDuration);
      source.connect(level ?? output);
      level?.connect(output);
      source.addEventListener('ended', () => {
        source.disconnect();
        level?.disconnect();
      }, { once: true });
      source.start(when, (beat % cycleBeats) * buffer.duration / cycleBeats);
      if (endBeat !== undefined) source.stop(timeAt(endBeat));
    }
    revisions.push({ beat, source, level });
  }

  function stop() {
    revisions.splice(0).forEach(discard);
  }

  return { replace, stop };
}
