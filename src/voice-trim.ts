import { editVoiceSound, voiceTrimLimits, type VoiceSound, type VoiceTrimBoundary } from './voice-sound';

export function createVoiceTrim(
  root: HTMLElement,
  language: string,
  labels: Record<VoiceTrimBoundary, string>,
  onChange: (sound: VoiceSound, boundary: VoiceTrimBoundary) => void,
  onPreview: (sound: VoiceSound) => void,
) {
  const track = root.querySelector<HTMLElement>('.voice-trim-track')!;
  const canvas = root.querySelector('canvas')!;
  const handles = {
    trimStart: root.querySelector<HTMLElement>('[data-boundary="start"]')!,
    trimEnd: root.querySelector<HTMLElement>('[data-boundary="end"]')!,
  };
  const secondsFormat = new Intl.NumberFormat(language, {
    style: 'unit', unit: 'second', unitDisplay: 'long', maximumFractionDigits: 2,
  });
  let sound: VoiceSound | undefined;
  let drag: { boundary: VoiceTrimBoundary; pointer: number; offset: number; before: VoiceSound } | undefined;

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (sound) drawWaveform(canvas, sound.samples);
  });

  function refresh(sound: VoiceSound) {
    for (const boundary of Object.keys(handles) as VoiceTrimBoundary[]) {
      const handle = handles[boundary];
      const { min, max } = voiceTrimLimits(boundary, sound);
      const seconds = sound[boundary] / sound.sampleRate;
      handle.setAttribute('aria-valuemin', String(min / sound.sampleRate));
      handle.setAttribute('aria-valuemax', String(max / sound.sampleRate));
      handle.setAttribute('aria-valuenow', String(seconds));
      handle.setAttribute('aria-valuetext', secondsFormat.format(seconds));
    }
    track.style.setProperty('--trim-start', `${100 * sound.trimStart / sound.samples.length}%`);
    track.style.setProperty('--trim-end', `${100 * sound.trimEnd / sound.samples.length}%`);
  }

  function move(boundary: VoiceTrimBoundary, frame: number) {
    if (!sound) return;
    const next = editVoiceSound(sound, { boundary, frame });
    if (next === sound) return;
    sound = next;
    refresh(sound);
  }

  function clear() {
    const activeDrag = drag;
    drag = undefined;
    sound = undefined;
    if (activeDrag) {
      const handle = handles[activeDrag.boundary];
      if (handle.hasPointerCapture(activeDrag.pointer)) handle.releasePointerCapture(activeDrag.pointer);
    }
  }

  for (const boundary of Object.keys(handles) as VoiceTrimBoundary[]) {
    const handle = handles[boundary];
    handle.setAttribute('aria-label', labels[boundary]);
    handle.addEventListener('keydown', event => {
      if (!sound || drag) return;
      const before = sound;
      const step = Math.round(sound.sampleRate * 0.01);
      let next: number;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowDown':
          next = sound[boundary] - step;
          break;
        case 'ArrowRight':
        case 'ArrowUp':
          next = sound[boundary] + step;
          break;
        case 'Home':
          next = voiceTrimLimits(boundary, sound).min;
          break;
        case 'End':
          next = voiceTrimLimits(boundary, sound).max;
          break;
        default:
          return;
      }
      event.preventDefault();
      move(boundary, next);
      if (sound === before) return;
      onChange(sound, boundary);
      onPreview(sound);
    });

    handle.addEventListener('pointerdown', event => {
      if (!sound || drag || event.button !== 0) return;
      const { left, width } = track.getBoundingClientRect();
      const handleX = left + width * sound[boundary] / sound.samples.length;
      drag = { boundary, pointer: event.pointerId, offset: event.clientX - handleX, before: sound };
      handle.focus({ preventScroll: true });
      handle.setPointerCapture(event.pointerId);
    });
    function updatePointer(event: PointerEvent) {
      if (!sound || drag?.pointer !== event.pointerId || drag.boundary !== boundary) return;
      const { left, width } = track.getBoundingClientRect();
      move(boundary, Math.round((event.clientX - drag.offset - left) * sound.samples.length / width));
    }
    handle.addEventListener('pointermove', updatePointer);
    handle.addEventListener('pointerup', event => {
      if (!sound || drag?.pointer !== event.pointerId || drag.boundary !== boundary) return;
      updatePointer(event);
      const before = drag.before;
      drag = undefined;
      if (sound[boundary] !== before[boundary]) onChange(sound, boundary);
      onPreview(sound);
    });
    handle.addEventListener('lostpointercapture', event => {
      if (drag?.pointer !== event.pointerId || drag.boundary !== boundary) return;
      sound = drag.before;
      drag = undefined;
      refresh(sound);
    });
  }

  return {
    show(next: VoiceSound) {
      clear();
      sound = next;
      drawWaveform(canvas, sound.samples);
      refresh(sound);
    },
    clear,
  };
}

function drawWaveform(canvas: HTMLCanvasElement, samples: VoiceSound['samples']) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = getComputedStyle(canvas).color;
  for (let x = 0; x < width; x++) {
    const first = Math.floor(x * samples.length / width);
    const end = Math.ceil((x + 1) * samples.length / width);
    let peak = 0;
    for (let frame = first; frame < end; frame++) peak = Math.max(peak, Math.abs(samples[frame]));
    const bar = Math.max(1, peak * height);
    context.fillRect(x, (height - bar) / 2, 1, bar);
  }
}
