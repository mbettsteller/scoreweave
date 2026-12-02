import { voiceEffects, type VoiceEffect } from './voice-sound';

export function createVoiceEffectPicker(
  root: HTMLElement,
  labels: { effect: string; effects: Record<VoiceEffect, string> },
  onChange: (effect: VoiceEffect) => void,
  order: readonly VoiceEffect[] = voiceEffects,
) {
  root.setAttribute('aria-label', labels.effect);
  const choices = order.map(effect => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'loom-choice loom-choice-voice';
    button.textContent = labels.effects[effect];
    button.addEventListener('click', () => onChange(effect));
    root.append(button);
    return { button, effect };
  });

  return {
    show(selected: VoiceEffect) {
      for (const { button, effect } of choices) {
        button.setAttribute('aria-pressed', String(effect === selected));
      }
    },
  };
}
