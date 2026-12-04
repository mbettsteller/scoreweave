// Digests of the NoiseCraft-derived programs that ScoreWeave must not ship.
export const excludedDspDigests = {
  'Kabelsalat generic-processor worklet': '8bb9fc20baa07d88151b8bc2f618cd7dfa61c93a61b2d09308a9fb26b6b481f4',
  'Dough dough.wasm': 'c1f4afab909a816779c76911a4a4f2420663db955d49f3702ca529a420938880',
};
export const excludedDspMarkers = [
  { name: 'generic-processor registration', marker: /registerProcessor\(\s*\\?["']generic-processor\\?["']/ },
  { name: 'Dough wasm worklet registration', marker: /registerProcessor\(\s*\\?["']wasm-worklet\\?["']/ },
  { name: 'Dough engine class', marker: /class Dough\b/ },
  { name: 'Dough wasm data URI', marker: /data:application\/wasm;base64,AGFzbQEAAAAADwhkeWxpbmsuMA/ },
  { name: 'NoiseCraft name', marker: /noisecraft/i },
];
