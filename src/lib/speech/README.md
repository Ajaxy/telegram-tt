# Speech

On-device speech recognition and spoken language ID, running in `speech.worker.ts`. The main-thread side is
`src/util/speech/`.

The tinyasr wasm files are built from [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) (GPL-3.0-or-later)
at commit [`8ca4715`](https://github.com/dkaraush/tinyasr/commit/8ca4715e57fce38e7e48a3fc2558776dd29b1d53), library version 9. Only `tinylid.wasm` comes
prebuilt from its `web/` folder.

- `tinyasr.wasm`: tinyasr with SIMD128, one thread.
- `tinyasr-relaxed.wasm`: the same with relaxed SIMD, used where the browser compiles it.
- `tinylid.wasm`: [dkaraush/tinylid](https://github.com/dkaraush/tinylid) with SIMD128.

The threaded builds (`tinyasr-mt*.wasm`) need cross-origin isolation, which the app does not have, so they are not
vendored. Model files are not shipped: they come from `messages.getTranscriptionModels`.

To rebuild tinyasr, run the two single-thread steps of `web/build.sh` from a tinyasr checkout at the commit above
(Rust with the `wasm32-unknown-unknown` target) and copy the resulting `web/tinyasr.wasm` and `web/tinyasr-relaxed.wasm`
here.
