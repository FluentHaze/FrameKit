# Noto Sans SC bitmap subset

Default numerals, Latin and common Chinese glyphs use Noto Sans SC Semibold,
converted to a compact antialiased pixel-coverage atlas at build preparation
time. The atlas is derived from the Noto Sans SC font delivered by Google Fonts
(font version v41, weight 600) and distributed under the SIL Open Font License
1.1. See OFL-NotoSansSC.txt for upstream copyright and license. Uncommon glyphs
can fall back to the separately licensed Unifont atlas.

Sources: https://fonts.google.com/noto/specimen/Noto+Sans+SC
and https://github.com/google/fonts/tree/main/ofl/notosanssc .

Regenerate using Python 3 with Pillow: run
`python3 scripts/generate-smooth-glyphs.py > codepoints.txt` and then
`python3 scripts/generate-smooth-glyphs.py NotoSansSC-600.ttf codepoints.txt`.
For multiple Google Fonts subsets, use pairs of font and matching character
list instead. Regeneration is not required for build, deploy or runtime.
