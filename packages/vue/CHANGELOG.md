## [0.15.2](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.15.1...@stencil/vue-output-target@0.15.2) (2026-12-09)


### :bug: Bug Fix

* **vue:** escape SSR wrapper output ([8a5585c](https://github.com/stenciljs/output-targets/commit/8a5585c06b3bc1bebcf393008fba28ca09838d88))


## [0.15.1](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.15.0...@stencil/vue-output-target@0.15.1) (2026-12-01)


### :bug: Bug Fix

* **vue:** resolve `transformTag` from the library's own runtime (lazy loader + v5) ([#890](https://github.com/stenciljs/output-targets/issues/890)) ([2eb50b1](https://github.com/stenciljs/output-targets/commit/2eb50b1ea4b094c28f8c0ee3a6eb446971a8d664))

## [0.15.0](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.7...@stencil/vue-output-target@0.15.0) (2026-11-10)


### :rocket: Enhancement

* **vue:** server-render wrapper props for Stencil v5 SSR ([#880](https://github.com/stenciljs/output-targets/issues/880)) ([893a856](https://github.com/stenciljs/output-targets/commit/893a8561ba90cfbd523cee2f19394fde02669d00))

## [0.14.7](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.6...@stencil/vue-output-target@0.14.7) (2026-10-28)


### :bug: Bug Fix

* **vue:** resolve routerLink route objects to a real href via vue-router ([#866](https://github.com/stenciljs/output-targets/issues/866)) ([4895119](https://github.com/stenciljs/output-targets/commit/4895119cf794df74f9f686d4cc09cc89228461fc))


## [0.14.6](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.5...@stencil/vue-output-target@0.14.6) (2026-10-09)


### :bug: Bug Fix

* **vue:** wizard generates a `plugin.ts` for loader integration ([df68a57](https://github.com/stenciljs/output-targets/commit/df68a57f6a7885b675fc74e43bff27f77398e7ea))

## [0.14.5](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.4...@stencil/vue-output-target@0.14.5) (2026-10-08)


### :bug: Bug Fix

* **vue:** v5 always use unified `components.d.ts` for types ([e41cac6](https://github.com/stenciljs/output-targets/commit/e41cac6dd467b2a304d9b4e6fefad66f3407aad3))

## [0.14.4](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.3...@stencil/vue-output-target@0.14.4) (2026-10-06)


### :bug: Bug Fix

* **vue:** support `generateExportMaps` config option (v5 only) ([7b692c2](https://github.com/stenciljs/output-targets/commit/7b692c231cc21edc858d4a9b0aa5137c00bd88ef))

## [0.14.3](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.2...@stencil/vue-output-target@0.14.3) (2026-09-11)


### :bug: Bug Fix

* **vue:** find correct tag when `ComponentModelConfig.elements` is not an array ([#215](https://github.com/stenciljs/output-targets/issues/215)) ([e0a63bc](https://github.com/stenciljs/output-targets/commit/e0a63bc89b4435a9ff9eb26ff4ba3625d5d02607))


## [0.14.2](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.1...@stencil/vue-output-target@0.14.2) (2026-08-26)


### :bug: Bug Fix

* **vue:** remove conditional classes that are no longer bound ([#840](https://github.com/stenciljs/output-targets/issues/840)) ([8d1722e](https://github.com/stenciljs/output-targets/commit/8d1722e6646d037f4f4db39eb6c9de27d4e2abee))

## [0.14.1](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.14.0...@stencil/vue-output-target@0.14.1) (2026-07-14)


### :bug: Bug Fix

* **vue:** stop guessing package manager and inserting `workspace` links ([2aa84f7](https://github.com/stenciljs/output-targets/commit/2aa84f741405c79253fe74ff6ece9e3531e4da1d))

## [0.14.0](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.13.2...@stencil/vue-output-target@0.14.0) (2026-06-25)


### :rocket: Enhancement

* v5 compatibility  ([#822](https://github.com/stenciljs/output-targets/issues/822)) ([1f981d0](https://github.com/stenciljs/output-targets/commit/1f981d061a90abd54e848fe685240f50add43a10))
* **vue:** compat with stencil v5 ([a5f051c](https://github.com/stenciljs/output-targets/commit/a5f051cf15a98227b129c71b035a79d5af9ff84e))

## [0.13.2](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.13.1...@stencil/vue-output-target@0.13.2) (2026-05-28)


### :bug: Bug Fix

* **vue:** allow modifier key clicks on routerLink to open in new tab ([#801](https://github.com/stenciljs/output-targets/issues/801)) ([40c5a2d](https://github.com/stenciljs/output-targets/commit/40c5a2da0d4175aba2a30e11a0a5e26521810cfb))


## [0.13.1](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.13.0...@stencil/vue-output-target@0.13.1) (2026-02-21)


### :bug: Bug Fix

* **vue:** update vue-router peer dependency to support v5 ([#763](https://github.com/stenciljs/output-targets/issues/763)) ([59b31fd](https://github.com/stenciljs/output-targets/commit/59b31fdaf4128af14a420a85445584111a4a5cd0)), closes [#760](https://github.com/stenciljs/output-targets/issues/760)


## [0.13.0](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.12.2...@stencil/vue-output-target@0.13.0) (2026-01-23)


### :rocket: Enhancement

* **vue:** add `esModules` for better tree shaking ([1690426](https://github.com/stenciljs/output-targets/commit/16904268d75b136b14b7cf60044cd8b728705e9a))

## [0.12.2](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.12.1...@stencil/vue-output-target@0.12.2) (2026-01-20)


### :bug: Bug Fix

* **vue:** types definition - make `defineCustomElement` optional ([c05f24c](https://github.com/stenciljs/output-targets/commit/c05f24cdc9f9f213fd6cb56d157be22b64e1073c))

## [0.12.1](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.12.0...@stencil/vue-output-target@0.12.1) (2026-01-16)


### :bug: Bug Fix

* **vue:** dynamic classes retain `hydrated` ([84332fa](https://github.com/stenciljs/output-targets/commit/84332fa2d4174a2a2afe4c99ee51644d9154de11))


## [0.12.0](https://github.com/stenciljs/output-targets/compare/@stencil/vue-output-target@0.11.0...@stencil/vue-output-target@0.12.0) (2026-01-14)


### :rocket: Enhancement

* **vue:** add tag transformation ([57f2e1e](https://github.com/stenciljs/output-targets/commit/57f2e1e2b4532ff67fb1615cf1d1f067875e7208))
