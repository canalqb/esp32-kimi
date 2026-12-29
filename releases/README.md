# Releases de Firmware

Cada novo firmware e salvo em `releases/vX.Y.Z/` com os binarios de gravacao,
checksums SHA-256, manifesto e notas da release.

## GitHub Releases

Cada versao e publicada em https://github.com/canalqb/esp32-kimi/releases com os
arquivos de `releases/vX.Y.Z/` anexados (binarios, manifesto, SHA-256 e notas).
Para publicar uma ou mais versoes (inclusive atualizacoes so de backend):

```bash
python ferramentas/publicar-github-release.py v0.8.74
python ferramentas/publicar-github-release.py --all
```

O script cria a tag no commit que introduziu a versao, cria a release (se ainda
nao existir) e envia os anexos que faltarem, sem duplicar assets. O workflow
`.github/workflows/release.yml` tambem publica automaticamente ao enviar uma tag
`v*` (ou manualmente em Actions > Release).

## Indice de releases

<!-- RELEASES_TABLE_START -->
| Versao | Data | Firmware | Tamanho | SHA-256 (firmware.bin) | Documentacao |
|---|---|---|---|---|---|
| [v0.8.123](v0.8.123/RELEASE_NOTES.md) | 2026-12-29 | 0.8.123 | 1864016 B | `6cb0fcdeec4e4db7e9f88928dc2c597a0c9be2f7d2fa4978383f7f49ef1e6c7f` | [Notas](v0.8.123/RELEASE_NOTES.md) - [Manifesto](v0.8.123/manifest.json) - [SHA256SUMS](v0.8.123/SHA256SUMS.txt) |
| [v0.8.117](v0.8.117/RELEASE_NOTES.md) | 2026-12-29 | 0.8.117 | 1860976 B | `a657f1b66b40b6e0615c22ca287b861e7b5a97cac79bb504be94c7880f5ca290` | [Notas](v0.8.117/RELEASE_NOTES.md) - [Manifesto](v0.8.117/manifest.json) - [SHA256SUMS](v0.8.117/SHA256SUMS.txt) |
| [v0.8.114](v0.8.114/RELEASE_NOTES.md) | 2026-12-29 | 0.8.114 | 1860240 B | `c7055c98e90cc9789dd9ee8b5e617911a4959d92f8875dfc3bdc571e7d863e53` | [Notas](v0.8.114/RELEASE_NOTES.md) - [Manifesto](v0.8.114/manifest.json) - [SHA256SUMS](v0.8.114/SHA256SUMS.txt) |
| [v0.8.113](v0.8.113/RELEASE_NOTES.md) | 2026-12-28 | 0.8.113 | 1860112 B | `f9588dbbeb9b33775755fafd624f50842fb985008abf39c268e9d97c0c6949aa` | [Notas](v0.8.113/RELEASE_NOTES.md) - [Manifesto](v0.8.113/manifest.json) - [SHA256SUMS](v0.8.113/SHA256SUMS.txt) |
| [v0.8.112](v0.8.112/RELEASE_NOTES.md) | 2026-12-28 | 0.8.112 | 1855376 B | `bbf3acf8a5eed6dd48c227fae31050a523e70bfb98924bbfb508f5f136ce9ff1` | [Notas](v0.8.112/RELEASE_NOTES.md) - [Manifesto](v0.8.112/manifest.json) - [SHA256SUMS](v0.8.112/SHA256SUMS.txt) |
| [v0.8.111](v0.8.111/RELEASE_NOTES.md) | 2026-12-28 | 0.8.111 | 1855088 B | `bd467309c07fabdc481e0a3bdf30a2309e33ac438f99e520d5c5c8f2fbd7b2b6` | [Notas](v0.8.111/RELEASE_NOTES.md) - [Manifesto](v0.8.111/manifest.json) - [SHA256SUMS](v0.8.111/SHA256SUMS.txt) |
| [v0.8.110](v0.8.110/RELEASE_NOTES.md) | 2026-12-28 | 0.8.110 | 1851936 B | `ac60f1812a643e3b28e9c34803260248a0930ae9cd6bb4e9d4639dd4210d7397` | [Notas](v0.8.110/RELEASE_NOTES.md) - [Manifesto](v0.8.110/manifest.json) - [SHA256SUMS](v0.8.110/SHA256SUMS.txt) |
| [v0.8.107](v0.8.107/RELEASE_NOTES.md) | 2026-12-28 | 0.8.107 | 1851952 B | `d06305195f54ceb1538a4549a3713cc77b2d1e235e4b520d9249aebc1634ad19` | [Notas](v0.8.107/RELEASE_NOTES.md) - [Manifesto](v0.8.107/manifest.json) - [SHA256SUMS](v0.8.107/SHA256SUMS.txt) |
| [v0.8.106](v0.8.106/RELEASE_NOTES.md) | 2026-12-28 | 0.8.106 | 1843392 B | `4c5d1b65ddc2689d6d77cf12bc7063d0020f70d072317c809e821a330ad08713` | [Notas](v0.8.106/RELEASE_NOTES.md) - [Manifesto](v0.8.106/manifest.json) - [SHA256SUMS](v0.8.106/SHA256SUMS.txt) |
| [v0.8.105](v0.8.105/RELEASE_NOTES.md) | 2026-12-28 | 0.8.105 | 1842416 B | `fe4dba7c761fe4244b45125116d59b0aa9f21ca5408132d7cf2d99348f334099` | [Notas](v0.8.105/RELEASE_NOTES.md) - [Manifesto](v0.8.105/manifest.json) - [SHA256SUMS](v0.8.105/SHA256SUMS.txt) |
| [v0.8.104](v0.8.104/RELEASE_NOTES.md) | 2026-12-27 | 0.8.104 | 1837280 B | `8a9c2d36004f635d85d1ddcc9d48faca231ded15b958aa69c43155964e7160f8` | [Notas](v0.8.104/RELEASE_NOTES.md) - [Manifesto](v0.8.104/manifest.json) - [SHA256SUMS](v0.8.104/SHA256SUMS.txt) |
| [v0.8.103](v0.8.103/RELEASE_NOTES.md) | 2026-12-27 | 0.8.103 | 1836144 B | `2690999e911638087f9916b8e56a359cada395c3af4f0446e312c0c5308fd779` | [Notas](v0.8.103/RELEASE_NOTES.md) - [Manifesto](v0.8.103/manifest.json) - [SHA256SUMS](v0.8.103/SHA256SUMS.txt) |
| [v0.8.102](v0.8.102/RELEASE_NOTES.md) | 2026-12-27 | 0.8.102 | 1835104 B | `0ee6269620334b069e46fa89ac3abf20e2cc2025b260ddc5c6894a7094ff829c` | [Notas](v0.8.102/RELEASE_NOTES.md) - [Manifesto](v0.8.102/manifest.json) - [SHA256SUMS](v0.8.102/SHA256SUMS.txt) |
| [v0.8.101](v0.8.101/RELEASE_NOTES.md) | 2026-12-27 | 0.8.101 | 1828592 B | `187bc210ba972365f814bb45e24ea7abd2c236a7305826b68af8aee36e198141` | [Notas](v0.8.101/RELEASE_NOTES.md) - [Manifesto](v0.8.101/manifest.json) - [SHA256SUMS](v0.8.101/SHA256SUMS.txt) |
| [v0.8.100](v0.8.100/RELEASE_NOTES.md) | 2026-12-27 | 0.8.100 | 1804144 B | `60668744d49e4c2e9bb379ecd26b6afe724e670b04cdb64900c3f4ace53002a3` | [Notas](v0.8.100/RELEASE_NOTES.md) - [Manifesto](v0.8.100/manifest.json) - [SHA256SUMS](v0.8.100/SHA256SUMS.txt) |
| [v0.8.93](v0.8.93/RELEASE_NOTES.md) | 2026-12-26 | 0.8.93 | 1802544 B | `7b3431a83bf252be13818a93f2cd57b15cc714754fcb8151e2b490ab9e5c8ba3` | [Notas](v0.8.93/RELEASE_NOTES.md) - [Manifesto](v0.8.93/manifest.json) - [SHA256SUMS](v0.8.93/SHA256SUMS.txt) |
| [v0.8.92](v0.8.92/RELEASE_NOTES.md) | 2026-12-26 | 0.8.92 | 1782416 B | `f79c145bcc20889eff4a91ff24fbefbfba201d4472fe372f42491fb5f3253159` | [Notas](v0.8.92/RELEASE_NOTES.md) - [Manifesto](v0.8.92/manifest.json) - [SHA256SUMS](v0.8.92/SHA256SUMS.txt) |
| [v0.8.91](v0.8.91/RELEASE_NOTES.md) | 2026-12-26 | 0.8.91 | 1780256 B | `7a7043309be5689008f986f9a976f11a38769a5534b1b4fbf50b3a9021828783` | [Notas](v0.8.91/RELEASE_NOTES.md) - [Manifesto](v0.8.91/manifest.json) - [SHA256SUMS](v0.8.91/SHA256SUMS.txt) |
| [v0.8.90](v0.8.90/RELEASE_NOTES.md) | 2026-12-26 | 0.8.90 | 1779952 B | `f42b486f852f54a7f63204ef15097382c412ecac5271ce635e0d2caed817875b` | [Notas](v0.8.90/RELEASE_NOTES.md) - [Manifesto](v0.8.90/manifest.json) - [SHA256SUMS](v0.8.90/SHA256SUMS.txt) |
| [v0.8.89](v0.8.89/RELEASE_NOTES.md) | 2026-12-26 | 0.8.89 | 1776944 B | `c626764f259a094fdbc7f3942634b5d24bd91cedfb7210a69b4a1859dc369f40` | [Notas](v0.8.89/RELEASE_NOTES.md) - [Manifesto](v0.8.89/manifest.json) - [SHA256SUMS](v0.8.89/SHA256SUMS.txt) |
| [v0.8.88](v0.8.88/RELEASE_NOTES.md) | 2026-12-26 | 0.8.88 | 1776048 B | `9d09e0627eaca00673a55d0361c16e7de5b583ccc40b74602b03e477e48807a8` | [Notas](v0.8.88/RELEASE_NOTES.md) - [Manifesto](v0.8.88/manifest.json) - [SHA256SUMS](v0.8.88/SHA256SUMS.txt) |
| [v0.8.87](v0.8.87/RELEASE_NOTES.md) | 2026-12-26 | 0.8.87 | 1775184 B | `0d89daaae0c8e5d4d72d5b0022efac34eec853fd940dc04e1607aa69c70f0ccf` | [Notas](v0.8.87/RELEASE_NOTES.md) - [Manifesto](v0.8.87/manifest.json) - [SHA256SUMS](v0.8.87/SHA256SUMS.txt) |
| [v0.8.86](v0.8.86/RELEASE_NOTES.md) | 2026-12-26 | 0.8.86 | 1771072 B | `02a98eef34ed25635033130b0c414691e1c06288a984c6924ef33f80888b38b5` | [Notas](v0.8.86/RELEASE_NOTES.md) - [Manifesto](v0.8.86/manifest.json) - [SHA256SUMS](v0.8.86/SHA256SUMS.txt) |
| [v0.8.85](v0.8.85/RELEASE_NOTES.md) | 2026-12-25 | 0.8.85 | 1767344 B | `89d46e95cf2802f4fc02929eb35d3d16c3b1855c4e3ab36e0d457e06c39dfc86` | [Notas](v0.8.85/RELEASE_NOTES.md) - [Manifesto](v0.8.85/manifest.json) - [SHA256SUMS](v0.8.85/SHA256SUMS.txt) |
| [v0.8.84](v0.8.84/RELEASE_NOTES.md) | 2026-12-25 | 0.8.84 | 1764768 B | `badb0492444ae0cfdd154639c148c9492879d3bccb7bf4c19fdf84861d2185e8` | [Notas](v0.8.84/RELEASE_NOTES.md) - [Manifesto](v0.8.84/manifest.json) - [SHA256SUMS](v0.8.84/SHA256SUMS.txt) |
| [v0.8.83](v0.8.83/RELEASE_NOTES.md) | 2026-12-25 | 0.8.83 | 1764416 B | `f49e76548d6c5af7ea74d68fe5505c539cc6d392aea7eedd62930f85d534a0bd` | [Notas](v0.8.83/RELEASE_NOTES.md) - [Manifesto](v0.8.83/manifest.json) - [SHA256SUMS](v0.8.83/SHA256SUMS.txt) |
| [v0.8.82](v0.8.82/RELEASE_NOTES.md) | 2026-12-25 | 0.8.82 | 1761840 B | `bc76dcf8c0c7ecb193820c8406408d4f0fd5eb9b122a9e0cf14aeb0005ce9971` | [Notas](v0.8.82/RELEASE_NOTES.md) - [Manifesto](v0.8.82/manifest.json) - [SHA256SUMS](v0.8.82/SHA256SUMS.txt) |
| [v0.8.81](v0.8.81/RELEASE_NOTES.md) | 2026-12-25 | 0.8.81 | 1759744 B | `3e03460a316ee3459c3c2f3db603d3f94ff2ea7ed7f15cc926706abc6fa69689` | [Notas](v0.8.81/RELEASE_NOTES.md) - [Manifesto](v0.8.81/manifest.json) - [SHA256SUMS](v0.8.81/SHA256SUMS.txt) |
| [v0.8.80](v0.8.80/RELEASE_NOTES.md) | 2026-12-25 | 0.8.80 | 1756592 B | `3076f35b62483316647673018576244f26226a2d48b3358133f66921e9b65521` | [Notas](v0.8.80/RELEASE_NOTES.md) - [Manifesto](v0.8.80/manifest.json) - [SHA256SUMS](v0.8.80/SHA256SUMS.txt) |
| [v0.8.79](v0.8.79/RELEASE_NOTES.md) | 2026-12-25 | 0.8.79 | 1752800 B | `353988c35db95d61bdcce68be52b1da8fa1b11f787358666e0999e90b6a20a67` | [Notas](v0.8.79/RELEASE_NOTES.md) - [Manifesto](v0.8.79/manifest.json) - [SHA256SUMS](v0.8.79/SHA256SUMS.txt) |
| [v0.8.78](v0.8.78/RELEASE_NOTES.md) | 2026-12-25 | 0.8.78 | 1742720 B | `e25ca75c8080798393b2dcd499709f842cfaa4d1c9145c7d7db8b83af3235c09` | [Notas](v0.8.78/RELEASE_NOTES.md) - [Manifesto](v0.8.78/manifest.json) - [SHA256SUMS](v0.8.78/SHA256SUMS.txt) |
| [v0.8.77](v0.8.77/RELEASE_NOTES.md) | 2026-12-25 | 0.8.77 | 1740048 B | `f77c2dae26004f03ab4c4c4f38851c8df7b6f2bb057714f1a6237f2f397652cf` | [Notas](v0.8.77/RELEASE_NOTES.md) - [Manifesto](v0.8.77/manifest.json) - [SHA256SUMS](v0.8.77/SHA256SUMS.txt) |
| [v0.8.76](v0.8.76/RELEASE_NOTES.md) | 2026-12-25 | 0.8.76 | 1737728 B | `3674104871a842cebc16fbdf128b1221f8521da559fae844fd23b35ddef4ca48` | [Notas](v0.8.76/RELEASE_NOTES.md) - [Manifesto](v0.8.76/manifest.json) - [SHA256SUMS](v0.8.76/SHA256SUMS.txt) |
| [v0.8.75](v0.8.75/RELEASE_NOTES.md) | 2026-12-25 | 0.8.75 | 1727264 B | `46d2bfe57dfb0e608c6da9a8515f6aa39428c0d995f9a3ab12edf7f0a79e63fe` | [Notas](v0.8.75/RELEASE_NOTES.md) - [Manifesto](v0.8.75/manifest.json) - [SHA256SUMS](v0.8.75/SHA256SUMS.txt) |
| [v0.8.74](v0.8.74/RELEASE_NOTES.md) | 2026-12-25 | 0.8.74 | 1723552 B | `1381c0208469066b903138fa4544626a0d7b5c7cf1b924eb9319c099b3b46ae0` | [Notas](v0.8.74/RELEASE_NOTES.md) - [Manifesto](v0.8.74/manifest.json) - [SHA256SUMS](v0.8.74/SHA256SUMS.txt) |
| [v0.8.71](v0.8.71/RELEASE_NOTES.md) | 2026-12-25 | 0.8.71 | 1722976 B | `0926acdfe2a1f0aeeb5bbb022d40a16ab8791d4bd4e95ee4b49395615141addb` | [Notas](v0.8.71/RELEASE_NOTES.md) - [Manifesto](v0.8.71/manifest.json) - [SHA256SUMS](v0.8.71/SHA256SUMS.txt) |
| [v0.8.70](v0.8.70/RELEASE_NOTES.md) | 2026-12-25 | 0.8.70 | 1717536 B | `e75bd4b59b0d88dcb6c83b8fa234b67601fcf21adb6ae8341d9256b52022cc59` | [Notas](v0.8.70/RELEASE_NOTES.md) - [Manifesto](v0.8.70/manifest.json) - [SHA256SUMS](v0.8.70/SHA256SUMS.txt) |
| [v0.8.69](v0.8.69/RELEASE_NOTES.md) | 2026-12-25 | 0.8.69 | 1715840 B | `c90ef8685bb95cc97b3c65b6cb00240fa3a522e002fe193b5fe23e11459d50a8` | [Notas](v0.8.69/RELEASE_NOTES.md) - [Manifesto](v0.8.69/manifest.json) - [SHA256SUMS](v0.8.69/SHA256SUMS.txt) |
| [v0.8.68](v0.8.68/RELEASE_NOTES.md) | 2026-12-25 | 0.8.68 | 1715680 B | `0ecb962546e1d0f4d0617a3b45e8ab953f7e20e007b70957a4109415fdacc7a6` | [Notas](v0.8.68/RELEASE_NOTES.md) - [Manifesto](v0.8.68/manifest.json) - [SHA256SUMS](v0.8.68/SHA256SUMS.txt) |
| [v0.8.67](v0.8.67/RELEASE_NOTES.md) | 2026-12-24 | 0.8.67 | 1715104 B | `172f40c30622179a1aedf0eaecb2bbd8233f415b643079a402a65b5977744a21` | [Notas](v0.8.67/RELEASE_NOTES.md) - [Manifesto](v0.8.67/manifest.json) - [SHA256SUMS](v0.8.67/SHA256SUMS.txt) |
| [v0.8.66](v0.8.66/RELEASE_NOTES.md) | 2026-12-24 | 0.8.66 | 1714656 B | `3fc4904803b8aed231bce8c9b9d75caf97c5aeaf8e8a4dfb59991edb4704c358` | [Notas](v0.8.66/RELEASE_NOTES.md) - [Manifesto](v0.8.66/manifest.json) - [SHA256SUMS](v0.8.66/SHA256SUMS.txt) |
| [v0.8.65](v0.8.65/RELEASE_NOTES.md) | 2026-12-24 | 0.8.65 | 1714272 B | `b7aec465a303971f9f11d8ee62554321c2e8a9a5bbc75177bb6719c496131b62` | [Notas](v0.8.65/RELEASE_NOTES.md) - [Manifesto](v0.8.65/manifest.json) - [SHA256SUMS](v0.8.65/SHA256SUMS.txt) |
| [v0.8.64](v0.8.64/RELEASE_NOTES.md) | 2026-12-24 | 0.8.64 | 1713040 B | `f31ae72f4d7ebe5e3a48121558b326a49f0d92d1fd90f5b5e57e1eac876bf9e0` | [Notas](v0.8.64/RELEASE_NOTES.md) - [Manifesto](v0.8.64/manifest.json) - [SHA256SUMS](v0.8.64/SHA256SUMS.txt) |
| [v0.8.63](v0.8.63/RELEASE_NOTES.md) | 2026-12-24 | 0.8.63 | 1709904 B | `0b12822e8db32a2dd388328a473212e8b836fd80ff3f1f4ed7774d31c20b837c` | [Notas](v0.8.63/RELEASE_NOTES.md) - [Manifesto](v0.8.63/manifest.json) - [SHA256SUMS](v0.8.63/SHA256SUMS.txt) |
| [v0.8.62](v0.8.62/RELEASE_NOTES.md) | 2026-12-24 | 0.8.62 | 1705888 B | `bc7fc9a6d68d13a35259cd417f1534b73713dc835bd3f91f5bdf126c84800e82` | [Notas](v0.8.62/RELEASE_NOTES.md) - [Manifesto](v0.8.62/manifest.json) - [SHA256SUMS](v0.8.62/SHA256SUMS.txt) |
| [v0.8.61](v0.8.61/RELEASE_NOTES.md) | 2026-12-24 | 0.8.61 | 1701808 B | `f7599302111cd8664a0d020f98b04d0d8fee0e14a5638b5d20bc7ed0456b47eb` | [Notas](v0.8.61/RELEASE_NOTES.md) - [Manifesto](v0.8.61/manifest.json) - [SHA256SUMS](v0.8.61/SHA256SUMS.txt) |
| [v0.8.59](v0.8.59/RELEASE_NOTES.md) | 2026-12-24 | 0.8.59 | 1699664 B | `2ae64eccba1ec765f37e1b8c0f7adc6f62688f0a0187e02b0aad5eb0cd3294f0` | [Notas](v0.8.59/RELEASE_NOTES.md) - [Manifesto](v0.8.59/manifest.json) - [SHA256SUMS](v0.8.59/SHA256SUMS.txt) |
| [v0.8.58](v0.8.58/RELEASE_NOTES.md) | 2026-12-24 | 0.8.58 | 1697376 B | `b13490de345792156ad52cea7c844e9ded66aab40b8187b8bc79f730a95eb4a0` | [Notas](v0.8.58/RELEASE_NOTES.md) - [Manifesto](v0.8.58/manifest.json) - [SHA256SUMS](v0.8.58/SHA256SUMS.txt) |
| [v0.8.57](v0.8.57/RELEASE_NOTES.md) | 2026-12-24 | 0.8.57 | 1696800 B | `5b1395b7145b5a644bc35fb13597b5393f753c2188b5f8cbbc050516fd948b67` | [Notas](v0.8.57/RELEASE_NOTES.md) - [Manifesto](v0.8.57/manifest.json) - [SHA256SUMS](v0.8.57/SHA256SUMS.txt) |
| [v0.8.56](v0.8.56/RELEASE_NOTES.md) | 2026-12-24 | 0.8.56 | 1696784 B | `421900a3287a54b11259914f26d9ee437d106f924b9ce56bb46900fbb0b2738f` | [Notas](v0.8.56/RELEASE_NOTES.md) - [Manifesto](v0.8.56/manifest.json) - [SHA256SUMS](v0.8.56/SHA256SUMS.txt) |
| [v0.8.55](v0.8.55/RELEASE_NOTES.md) | 2026-12-24 | 0.8.55 | 1695600 B | `cfdb2a5b41b35bbae2db519a6e06613921a10b57cf8c345e28b83e31ec93e241` | [Notas](v0.8.55/RELEASE_NOTES.md) - [Manifesto](v0.8.55/manifest.json) - [SHA256SUMS](v0.8.55/SHA256SUMS.txt) |
| [v0.8.54](v0.8.54/RELEASE_NOTES.md) | 2026-12-24 | 0.8.54 | 1694816 B | `bbcf2d2cc7e0610b0a5e622a54634fb4e1d793b40dbf31550c8636640ea31162` | [Notas](v0.8.54/RELEASE_NOTES.md) - [Manifesto](v0.8.54/manifest.json) - [SHA256SUMS](v0.8.54/SHA256SUMS.txt) |
| [v0.8.53](v0.8.53/RELEASE_NOTES.md) | 2026-12-24 | 0.8.53 | 1694416 B | `fdb79bb67b34d5f3bbf6148e14eca28e5189522c8afdebae8cfcf139d2b9cde4` | [Notas](v0.8.53/RELEASE_NOTES.md) - [Manifesto](v0.8.53/manifest.json) - [SHA256SUMS](v0.8.53/SHA256SUMS.txt) |
| [v0.8.52](v0.8.52/RELEASE_NOTES.md) | 2026-12-24 | 0.8.52 | 1691376 B | `6c863c3bcccfbdadf26545589b52beb027e4a0e4affb589fc9cfb7d6f317228c` | [Notas](v0.8.52/RELEASE_NOTES.md) - [Manifesto](v0.8.52/manifest.json) - [SHA256SUMS](v0.8.52/SHA256SUMS.txt) |
| [v0.8.51](v0.8.51/RELEASE_NOTES.md) | 2026-12-24 | 0.8.51 | 1690368 B | `b63c7439060a94b700457f78b1478a50f3d1c7174cc5b9ee353693164ce3b4dd` | [Notas](v0.8.51/RELEASE_NOTES.md) - [Manifesto](v0.8.51/manifest.json) - [SHA256SUMS](v0.8.51/SHA256SUMS.txt) |
| [v0.8.50](v0.8.50/RELEASE_NOTES.md) | 2026-12-24 | 0.8.50 | 1683776 B | `7fff7a19459984db218299eb46eefe36dd2e89675d1fffd436253f32c988ea36` | [Notas](v0.8.50/RELEASE_NOTES.md) - [Manifesto](v0.8.50/manifest.json) - [SHA256SUMS](v0.8.50/SHA256SUMS.txt) |
| [v0.8.49](v0.8.49/RELEASE_NOTES.md) | 2026-12-24 | 0.8.49 | 1681152 B | `8c52fe11e6ad64e9d2be9e924de4ce281e41aa9286fd1146430b42e4bacb2114` | [Notas](v0.8.49/RELEASE_NOTES.md) - [Manifesto](v0.8.49/manifest.json) - [SHA256SUMS](v0.8.49/SHA256SUMS.txt) |
| [v0.8.48](v0.8.48/RELEASE_NOTES.md) | 2026-12-24 | 0.8.48 | 1676688 B | `d315ff38b2c4f28a0090749db012ffcc49d722ee80a5baf7629c915e4376a64c` | [Notas](v0.8.48/RELEASE_NOTES.md) - [Manifesto](v0.8.48/manifest.json) - [SHA256SUMS](v0.8.48/SHA256SUMS.txt) |
| [v0.8.47](v0.8.47/RELEASE_NOTES.md) | 2026-12-24 | 0.8.47 | 1673632 B | `18438e1d40149106a4f7bbcf57df6354b9d8fba3d6793dc5f62dac2e7ce06789` | [Notas](v0.8.47/RELEASE_NOTES.md) - [Manifesto](v0.8.47/manifest.json) - [SHA256SUMS](v0.8.47/SHA256SUMS.txt) |
| [v0.8.45](v0.8.45/RELEASE_NOTES.md) | 2026-12-24 | 0.8.45 | 1661456 B | `18ddbed86142fa73b57f2fa81cfb342113d076b72af07809e593493c44f9fefc` | [Notas](v0.8.45/RELEASE_NOTES.md) - [Manifesto](v0.8.45/manifest.json) - [SHA256SUMS](v0.8.45/SHA256SUMS.txt) |
| [v0.8.44](v0.8.44/RELEASE_NOTES.md) | 2026-12-24 | 0.8.44 | 1661168 B | `562f967ef1b473fca4be64828e594e57417142a7fad890eb41d46411f37578ee` | [Notas](v0.8.44/RELEASE_NOTES.md) - [Manifesto](v0.8.44/manifest.json) - [SHA256SUMS](v0.8.44/SHA256SUMS.txt) |
| [v0.8.43](v0.8.43/RELEASE_NOTES.md) | 2026-12-24 | 0.8.43 | 1661056 B | `8e788f34781db100bcb96ea5066a8b0883cc21a559e20ea3037de0112ee95b6d` | [Notas](v0.8.43/RELEASE_NOTES.md) - [Manifesto](v0.8.43/manifest.json) - [SHA256SUMS](v0.8.43/SHA256SUMS.txt) |
| [v0.8.42](v0.8.42/RELEASE_NOTES.md) | 2026-12-23 | 0.8.42 | 1656288 B | `782beb7bbf73ee26133c4e61e8b037c34863ce0f6e9fa3e1458f8db85ad41bb2` | [Notas](v0.8.42/RELEASE_NOTES.md) - [Manifesto](v0.8.42/manifest.json) - [SHA256SUMS](v0.8.42/SHA256SUMS.txt) |
| [v0.8.41](v0.8.41/RELEASE_NOTES.md) | 2026-12-23 | 0.8.41 | 1653104 B | `8eb7acbfeb26262c711608ea67c93ce4968d36bfd3d7d93f60f3a706c1b360d2` | [Notas](v0.8.41/RELEASE_NOTES.md) - [Manifesto](v0.8.41/manifest.json) - [SHA256SUMS](v0.8.41/SHA256SUMS.txt) |
| [v0.8.40](v0.8.40/RELEASE_NOTES.md) | 2026-12-23 | 0.8.40 | 1652832 B | `0ed4f6fc8491f8ccaed292b08755e224cc83f6366c5553619f9029d7ddad89bf` | [Notas](v0.8.40/RELEASE_NOTES.md) - [Manifesto](v0.8.40/manifest.json) - [SHA256SUMS](v0.8.40/SHA256SUMS.txt) |
| [v0.8.39](v0.8.39/RELEASE_NOTES.md) | 2026-12-23 | 0.8.39 | 1651792 B | `490924693a1789754d527c3144f153f3cc0f281bf216e23b4a14a9ff4cb0e684` | [Notas](v0.8.39/RELEASE_NOTES.md) - [Manifesto](v0.8.39/manifest.json) - [SHA256SUMS](v0.8.39/SHA256SUMS.txt) |
| [v0.8.38](v0.8.38/RELEASE_NOTES.md) | 2026-12-23 | 0.8.38 | 1651792 B | `073f9b03b28b42034ba1411280baf7d1a4f1cd98ca9b11b4d5d29cd4ef695139` | [Notas](v0.8.38/RELEASE_NOTES.md) - [Manifesto](v0.8.38/manifest.json) - [SHA256SUMS](v0.8.38/SHA256SUMS.txt) |
| [v0.8.37](v0.8.37/RELEASE_NOTES.md) | 2026-12-23 | 0.8.37 | 1651008 B | `a8afcafd99da2fa8cb158b737827684e303ee20c86d10ea3411133c9bc1ca890` | [Notas](v0.8.37/RELEASE_NOTES.md) - [Manifesto](v0.8.37/manifest.json) - [SHA256SUMS](v0.8.37/SHA256SUMS.txt) |
| [v0.8.36](v0.8.36/RELEASE_NOTES.md) | 2026-12-23 | 0.8.36 | 1650672 B | `d03952a72b1dfad9e6cd36ef152f7397e924523fc03abeee238551b18a60358f` | [Notas](v0.8.36/RELEASE_NOTES.md) - [Manifesto](v0.8.36/manifest.json) - [SHA256SUMS](v0.8.36/SHA256SUMS.txt) |
| [v0.8.35](v0.8.35/RELEASE_NOTES.md) | 2026-12-23 | 0.8.35 | 1646336 B | `9b29432a5c726d3d419ef6a01c0d30303b02af804c5a2e2c9f583cbf7940d6e3` | [Notas](v0.8.35/RELEASE_NOTES.md) - [Manifesto](v0.8.35/manifest.json) - [SHA256SUMS](v0.8.35/SHA256SUMS.txt) |
| [v0.8.34](v0.8.34/RELEASE_NOTES.md) | 2026-12-23 | 0.8.34 | 1646496 B | `111fad72ea2274a243d703356e46ab78ff1569dd3347d5d7fd068f536f3356bf` | [Notas](v0.8.34/RELEASE_NOTES.md) - [Manifesto](v0.8.34/manifest.json) - [SHA256SUMS](v0.8.34/SHA256SUMS.txt) |
| [v0.8.33](v0.8.33/RELEASE_NOTES.md) | 2026-12-23 | 0.8.33 | 1645760 B | `57e4f41547bac893177482020aae364b5114fb24d7cb972df40de11f4e3ae378` | [Notas](v0.8.33/RELEASE_NOTES.md) - [Manifesto](v0.8.33/manifest.json) - [SHA256SUMS](v0.8.33/SHA256SUMS.txt) |
| [v0.8.32](v0.8.32/RELEASE_NOTES.md) | 2026-12-23 | 0.8.32 | 1645744 B | `52ae719b33747d0befceedd875354fff8c6111c2c9e0b04f54191c8c0df238fd` | [Notas](v0.8.32/RELEASE_NOTES.md) - [Manifesto](v0.8.32/manifest.json) - [SHA256SUMS](v0.8.32/SHA256SUMS.txt) |
| [v0.8.31](v0.8.31/RELEASE_NOTES.md) | 2026-12-23 | 0.8.31 | 1644944 B | `5f0fc6585c165f11ecfa7806d9ae8fb1125d590b5cc3f6d5a39d0908239dc8fb` | [Notas](v0.8.31/RELEASE_NOTES.md) - [Manifesto](v0.8.31/manifest.json) - [SHA256SUMS](v0.8.31/SHA256SUMS.txt) |
| [v0.8.30](v0.8.30/RELEASE_NOTES.md) | 2026-12-23 | 0.8.30 | 1642528 B | `4038f2fe62def54c8e029aca421e8b1c1b4be23f2dd98bfb278c73ec35d5386a` | [Notas](v0.8.30/RELEASE_NOTES.md) - [Manifesto](v0.8.30/manifest.json) - [SHA256SUMS](v0.8.30/SHA256SUMS.txt) |
| [v0.8.29](v0.8.29/RELEASE_NOTES.md) | 2026-12-23 | 0.8.29 | 1601152 B | `264c7cb82112dd1b7bc156e01487459c4be329cbf96fcb890ad219b18dba0866` | [Notas](v0.8.29/RELEASE_NOTES.md) - [Manifesto](v0.8.29/manifest.json) - [SHA256SUMS](v0.8.29/SHA256SUMS.txt) |
| [v0.8.28](v0.8.28/RELEASE_NOTES.md) | 2026-12-23 | 0.8.28 | 1600832 B | `8fe96c3948a37bb8d6e460a4101c4d37fc648ccc3d081f765e49e6d1e87a0cae` | [Notas](v0.8.28/RELEASE_NOTES.md) - [Manifesto](v0.8.28/manifest.json) - [SHA256SUMS](v0.8.28/SHA256SUMS.txt) |
| [v0.8.27](v0.8.27/RELEASE_NOTES.md) | 2026-12-23 | 0.8.27 | 1600128 B | `e720f1e4fe7e4da89824e2a23db4fc3f76a4e7062e5a6c9c5b396be119a97cf0` | [Notas](v0.8.27/RELEASE_NOTES.md) - [Manifesto](v0.8.27/manifest.json) - [SHA256SUMS](v0.8.27/SHA256SUMS.txt) |
| [v0.8.26](v0.8.26/RELEASE_NOTES.md) | 2026-12-23 | 0.8.26 | 1598528 B | `e95b69dc00e7ccc1f93c90b653d9eed068b24afbf330aaddd3fa2fbeb3f3332d` | [Notas](v0.8.26/RELEASE_NOTES.md) - [Manifesto](v0.8.26/manifest.json) - [SHA256SUMS](v0.8.26/SHA256SUMS.txt) |
| [v0.8.25](v0.8.25/RELEASE_NOTES.md) | 2026-12-23 | 0.8.25 | 1598448 B | `146db37554d6977f45add463425e15cff16fe804cd71406ddb871a0fe3b801e1` | [Notas](v0.8.25/RELEASE_NOTES.md) - [Manifesto](v0.8.25/manifest.json) - [SHA256SUMS](v0.8.25/SHA256SUMS.txt) |
| [v0.8.24](v0.8.24/RELEASE_NOTES.md) | 2026-12-23 | 0.8.24 | 1597968 B | `c81068ee07d528e56cb8f17e18b8c6fbdc1716875c6b384ee9212c862a86b524` | [Notas](v0.8.24/RELEASE_NOTES.md) - [Manifesto](v0.8.24/manifest.json) - [SHA256SUMS](v0.8.24/SHA256SUMS.txt) |
| [v0.8.23](v0.8.23/RELEASE_NOTES.md) | 2026-12-23 | 0.8.23 | 1597440 B | `5f459d544c6bf63d31d7864a28c86c43a4889aa2c264ed132df3f0674e1806c5` | [Notas](v0.8.23/RELEASE_NOTES.md) - [Manifesto](v0.8.23/manifest.json) - [SHA256SUMS](v0.8.23/SHA256SUMS.txt) |
| [v0.8.22](v0.8.22/RELEASE_NOTES.md) | 2026-12-23 | 0.8.22 | 1597248 B | `0738984e7a9867b843038c78fbc1541fd16cdd8b56b5fbcaab2e2ec44cb33d85` | [Notas](v0.8.22/RELEASE_NOTES.md) - [Manifesto](v0.8.22/manifest.json) - [SHA256SUMS](v0.8.22/SHA256SUMS.txt) |
| [v0.8.21](v0.8.21/RELEASE_NOTES.md) | 2026-12-23 | 0.8.21 | 1593376 B | `20b80765a057e2e66a6d480fa2256a41a5965ce743ccfc81854a0e7f7c0c4fd7` | [Notas](v0.8.21/RELEASE_NOTES.md) - [Manifesto](v0.8.21/manifest.json) - [SHA256SUMS](v0.8.21/SHA256SUMS.txt) |
| [v0.8.20](v0.8.20/RELEASE_NOTES.md) | 2026-12-23 | 0.8.20 | 1587296 B | `1edc2a28c12e9ead36602681956c14d10c7d35f1a7f562237204da0282368d25` | [Notas](v0.8.20/RELEASE_NOTES.md) - [Manifesto](v0.8.20/manifest.json) - [SHA256SUMS](v0.8.20/SHA256SUMS.txt) |
| [v0.8.19](v0.8.19/RELEASE_NOTES.md) | 2026-12-23 | 0.8.19 | 1587536 B | `93878c1ddeb19a8c556d60ba9e71c30425b3cd9ac9001c6fa83e464cba1a8889` | [Notas](v0.8.19/RELEASE_NOTES.md) - [Manifesto](v0.8.19/manifest.json) - [SHA256SUMS](v0.8.19/SHA256SUMS.txt) |
| [v0.8.18](v0.8.18/RELEASE_NOTES.md) | 2026-12-22 | 0.8.18 | 1587808 B | `40d441ff2e66a490ae672bac889acd16abfd989bf6089e141871659261cef852` | [Notas](v0.8.18/RELEASE_NOTES.md) - [Manifesto](v0.8.18/manifest.json) - [SHA256SUMS](v0.8.18/SHA256SUMS.txt) |
| [v0.8.17](v0.8.17/RELEASE_NOTES.md) | 2026-12-22 | 0.8.17 | 1585760 B | `2f7f6db0f215f593b6f461b36d75028e5b3f740c44ab776980ef0e9920ea085b` | [Notas](v0.8.17/RELEASE_NOTES.md) - [Manifesto](v0.8.17/manifest.json) - [SHA256SUMS](v0.8.17/SHA256SUMS.txt) |
| [v0.8.16](v0.8.16/RELEASE_NOTES.md) | 2026-12-22 | 0.8.16 | 1577408 B | `76fc8a2be8aa34d6141e9ec0a1898501429fa9d8ae0deb409013745a6e05156b` | [Notas](v0.8.16/RELEASE_NOTES.md) - [Manifesto](v0.8.16/manifest.json) - [SHA256SUMS](v0.8.16/SHA256SUMS.txt) |
| [v0.8.15](v0.8.15/RELEASE_NOTES.md) | 2026-12-22 | 0.8.15 | 1561488 B | `916700d0d4f3975e38f44cea3ae2ab1355509fe82f83b0234a08bcd861952925` | [Notas](v0.8.15/RELEASE_NOTES.md) - [Manifesto](v0.8.15/manifest.json) - [SHA256SUMS](v0.8.15/SHA256SUMS.txt) |
| [v0.8.14](v0.8.14/RELEASE_NOTES.md) | 2026-12-22 | 0.8.14 | 1542544 B | `ebf412b8387595375df4daa1b73016399626e9fb3ca9636e6eefb522a63999cc` | [Notas](v0.8.14/RELEASE_NOTES.md) - [Manifesto](v0.8.14/manifest.json) - [SHA256SUMS](v0.8.14/SHA256SUMS.txt) |
| [v0.8.13](v0.8.13/RELEASE_NOTES.md) | 2026-12-21 | 0.8.13 | 1934352 B | `8ef3bb73dcf96116b8f5eba127ce3f57aa02fff0af0ae98a18f980e84c6b11d4` | [Notas](v0.8.13/RELEASE_NOTES.md) - [Manifesto](v0.8.13/manifest.json) - [SHA256SUMS](v0.8.13/SHA256SUMS.txt) |
| [v0.8.12](v0.8.12/RELEASE_NOTES.md) | 2026-12-21 | 0.8.12 | 1936752 B | `c1ca5e46b4afe6b92ef721095b3921b0795e0a6d66c134351e5f1302405b6d62` | [Notas](v0.8.12/RELEASE_NOTES.md) - [Manifesto](v0.8.12/manifest.json) - [SHA256SUMS](v0.8.12/SHA256SUMS.txt) |
| [v0.8.11](v0.8.11/RELEASE_NOTES.md) | 2026-12-21 | 0.8.11 | 1913856 B | `a3c3d21df010598f16e6c4e94b368d2be816068829af03af3ae10e33249844b5` | [Notas](v0.8.11/RELEASE_NOTES.md) - [Manifesto](v0.8.11/manifest.json) - [SHA256SUMS](v0.8.11/SHA256SUMS.txt) |
<!-- RELEASES_TABLE_END -->

## Como gerar uma nova release

1. Atualize `FW_VERSION` em `firmware/platformio.ini` (ex.: `0.8.12`).
2. Rode o build: `platformio run -d firmware` (e `python firmware/scripts/build_web.py` se o HTML mudou).
3. Rode:
   ```bash
   python ferramentas/novo-release-firmware.py --summary "Resumo da release"
   ```
   ou use `--notes-file caminho/notas.md` para notas completas.
4. Confira `releases/vX.Y.Z/` e a tabela acima.
5. Grave na placa com esptool 5.7.0 (`--no-stub --no-compress`), sem `erase_flash`.
6. Verifique ao vivo (`/api/status`, HTML e endpoints) e registre em `PROJETO.md` e `referencias_solicitacoes.md`.

Detalhes completos em [docs/RELEASES.md](../docs/RELEASES.md).

## Seguranca

- Os binarios nao contem chaves de provedores de IA; contem apenas URL das Edge Functions, `anon key` publica do Supabase e a CA GTS Root R4.
- Mantenha o repositorio privado (`canalqb/esp32-kimi`).
- Confira `SHA256SUMS.txt` antes de gravar e nunca use `erase_flash` sem intencao de reset de fabrica.
- Nunca inclua senhas, tokens ou credenciais nas notas de release.
