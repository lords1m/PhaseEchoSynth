# Licences of the plugin and of the program

As of January 2027. This is a summary for orientation, not legal advice. Before you sell the plugin or pass it on, read the terms behind the links: prices and limits change. The licence texts of all libraries are in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt); this file must go with each copy of the plugin and of the program.

## Short answer

| | Open source | Closed source or sale |
|---|---|---|
| **JUCE 8** | AGPLv3, without cost. Your whole program is then under the AGPLv3 (or a compatible licence) and you give the source code to all users | JUCE 8 licence. Starter: without cost up to 20,000 USD revenue or funding per year. Indie: up to 300,000 USD, 40 USD per month or 800 USD once, per user. Pro: no limit, 175 USD per month or 3,500 USD once, per user |
| **VST3 SDK 3.8** | MIT | MIT: also for sale, without a contract and without cost |
| **ASIO SDK** | GPLv3 | Contract with Steinberg, without cost, signed before you publish |
| **WebView2** | BSD: keep the licence text | the same |

## Decision that is open

This repository has no licence. Without one, others have no right to use the code, and the AGPLv3 condition of JUCE is not met. Before you pass on a build (also the files of GitHub Actions, which other people can download from a public repository), select one way:

1. **Open source**: add the AGPLv3 as `LICENSE` to the repository.
2. **Closed source or sale**: accept the JUCE 8 licence with the tier for your revenue. The engine in `native/engine` has no code of JUCE and can have any licence.

## JUCE 8

JUCE has two licences: [AGPLv3](https://www.gnu.org/licenses/agpl-3.0.en.html) or the [JUCE 8 End User Licence Agreement](https://juce.com/legal/juce-8-licence/). You select one. Tiers and prices: [juce.com/get-juce](https://juce.com/get-juce/). If your revenue goes above the limit of your tier, you need the next one, or you stop the development and the distribution. The limit counts all revenue of the person or company, not only the revenue of this plugin: check this in the agreement for your case. The build uses JUCE 8.0.15 and switches off the splash screen and the usage report; JUCE 8 needs neither.

## VST3

Since version 3.8 (October 2025), the SDK has the [MIT licence](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/VST3+License). The earlier contract with Steinberg and the GPLv3 are not used any more. "VST" is a trademark of Steinberg Media Technologies GmbH. You need not use the name or the logo; if you do, follow the [usage guidelines](https://steinbergmedia.github.io/vst3_dev_portal/pages/VST+3+Licensing/Usage+guidelines.html), for example no "VST" in the name of the product. This project has no VST logo.

## ASIO

Since October 2025, the SDK has [two licences](https://forums.steinberg.net/t/asio-sdk-proprietary-licensing-faq/1044024): GPLv3, or a contract with Steinberg without cost. **The program here is built without ASIO.** It uses WASAPI, also in exclusive mode and with low latency. The option `-DPES_ASIO=ON` adds ASIO. Before you pass on such a program:

- as open source: the program must be under terms that fit the GPLv3 (the AGPLv3 of JUCE does)
- as closed source: sign the contract with Steinberg first

"ASIO" is also a trademark, with its own guidelines. The plugin does not need ASIO: the DAW has the sound device.

## Music and pictures

- `midi/debussy-clair-de-lune.mid` is from the MAESTRO dataset, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): no commercial use. **It is not in the plugin, not in the program and not in the installer.** `build.mjs --native` leaves it out, and a test makes sure of that. The web version still has it.
- The other melodies are compositions without copyright or written for this synthesizer, entered by `scripts/make-midi.mjs`.
- Textures and light: Poly Haven, CC0. Maps of the planet and the moon: NASA, free to use with the name of the source; do not suggest that NASA supports the product.
- Fonts: SIL Open Font License 1.1. They can be in a product for sale, but not be sold alone.
