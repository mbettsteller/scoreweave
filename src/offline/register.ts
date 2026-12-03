if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Recheck the stable worker URL without the HTTP cache on every visit.
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`, { updateViaCache: 'none' })
    .catch(error => console.warn('Could not enable offline playback.', error));
}

/** Subscribe to same-origin sound requests which need the network before they can be used. */
export function onSoundNeedsNetwork(listener: (url: string) => void): () => void {
  const serviceWorker = navigator.serviceWorker;
  const onMessage = ({ data }: MessageEvent) => {
    if (data?.type === 'scoreweave:sound-needs-network' && typeof data.url === 'string') listener(data.url);
  };
  serviceWorker?.addEventListener('message', onMessage);
  return () => serviceWorker?.removeEventListener('message', onMessage);
}
