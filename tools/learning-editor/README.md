# Strudel reference input

`strudel-reference.json` is derived from the Strudel contributors' documentation comments at revision `a261d47b4e5502fc5c80b14025992b736b26cd5d` under AGPL-3.0-or-later. The upstream archive has SHA-256 `a2d20f242e01684ec7127fd4d5b4700b0cdf5427bba2f8215911cb99d99b03ea`. [Pinned source and license](https://codeberg.org/uzu/strudel/src/commit/a261d47b4e5502fc5c80b14025992b736b26cd5d)

Regenerate from the ScoreWeave root with the JSDoc versions pinned by upstream.

```sh
reference_revision=a261d47b4e5502fc5c80b14025992b736b26cd5d
reference_dir=$(mktemp -d)
curl -fsSL "https://codeberg.org/uzu/strudel/archive/$reference_revision.tar.gz" -o "$reference_dir/source.tar.gz"
sha256sum "$reference_dir/source.tar.gz"
tar -xzf "$reference_dir/source.tar.gz" -C "$reference_dir"
npm install --prefix "$reference_dir/tool" --save-exact jsdoc@4.0.4 jsdoc-json@2.0.2
(
  cd "$reference_dir/strudel"
  "$reference_dir/tool/node_modules/.bin/jsdoc" packages/ \
    --template "$reference_dir/tool/node_modules/jsdoc-json" --destination doc.json \
    -c jsdoc/jsdoc.config.json
)
node tools/learning-editor/normalize-reference.mjs "$reference_dir/strudel/doc.json"
```

The normalizer keeps descriptions, names, aliases, category tags, parameters and examples. It drops JSDoc's machine-specific paths and other source metadata. Vite compiles the browser catalogue against the installed editor interpreter. It keeps reference examples for enabled names, checks their events against the bundled sound names and picks an offline example when available. It also checks each approved beginner example. The entire input lives in this tools directory and is excluded from browser assets.

The compiled offline previews for `octave` and `noise` use the bundled sine oscillator. They demonstrate an octave shift and pink noise mixed into a pitched sound. Some controls require an output path or sound source unavailable in the Learning Editor. Wavetable, pulse, bytebeat and crackle entries require those sound sources. MIDI, OSC and SuperDirt entries need external outputs. Audio bus, channel and sample bank entries require routing or banks outside the editor's offline set. `color` and `label` affect visual output. `silence` intentionally produces no audio. Their cards provide the reference explanation and upstream example when present.

| Reference entries without audible examples | Dependency |
| --- | --- |
| `wt`, `wtenv`, `wtattack`, `wtdecay`, `wtsustain`, `wtrelease`, `wtrate`, `wtsync`, `wtdepth`, `wtshape`, `wtdc`, `wtskew`, `warp`, `warpattack`, `warpdecay`, `warpsustain`, `warprelease`, `warprate`, `warpdepth`, `warpshape`, `warpdc`, `warpskew`, `warpmode`, `wtphaserand`, `warpenv`, `warpsync` | Wavetable sources |
| `byteBeatExpression`, `byteBeatStartTime`, `pw`, `pwrate`, `pwsweep`, `density` | Bytebeat, pulse and crackle sources |
| `accelerate`, `amp`, `lock`, `fadeTime`, `leslie`, `lrate`, `lsize`, `panspan`, `pansplay`, `unit`, `squiz` | SuperDirt audio output |
| `midichan`, `midiport`, `midicmd`, `ccn`, `ccv`, `nrpnn`, `nrpv`, `progNum`, `sysexid`, `sysexdata`, `midibend`, `miditouch`, `oschost`, `oscport` | MIDI or OSC output |
| `bank`, `bus`, `busgain`, `channel` | Additional sample banks or audio routing |
| `label`, `color`, `silence` | Visual controls or intentional silence |

`setcpm`, `duckorbit`, `duckdepth` and `duckattack` use their approved beginner previews. Aliases inherit their entry's preview. Installed controls without a pinned reference description are omitted from this catalogue.
