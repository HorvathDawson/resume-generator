"""Rebuilds public/fonts/: the resume fonts, trimmed for the web.

    pip install fonttools brotli && python3 scripts/build-fonts.py

Each weight is fetched from Google Fonts and cut down to Latin, Greek and
Cyrillic letters, punctuation, arrows and common symbols. The same files draw
the preview and go into the PDF (src/export/pdf), so they are WOFF 1, which
both browsers and fontkit read. Ligatures are left out on purpose: programs
that read resumes often turn "fi" and "ff" ligatures into gibberish.
"""
import io
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

OUT = Path(__file__).parent.parent / 'public' / 'fonts'

# Keep in step with FONTS in src/model/variants.ts.
FONTS = {
    'inter': ('Inter', '400;500;600;700'),
    'roboto': ('Roboto', '400;500;700'),
    'lato': ('Lato', '400;700'),
    'open-sans': ('Open+Sans', '400;600;700'),
    'source-sans-3': ('Source+Sans+3', '400;600;700'),
    'work-sans': ('Work+Sans', '400;500;600;700'),
    'poppins': ('Poppins', '400;500;600;700'),
    'merriweather': ('Merriweather', '400;700'),
    'source-serif-4': ('Source+Serif+4', '400;600;700'),
    'eb-garamond': ('EB+Garamond', '400;500;600;700'),
    # Same letter widths as Arial and Georgia, which can't be redistributed.
    'arimo': ('Arimo', '400;700'),
    'gelasio': ('Gelasio', '400;700'),
}

UNICODES = 'U+0020-007E,U+00A0-024F,U+0259,U+02B0-02FF,U+0300-036F,U+0370-03FF,U+0400-052F,U+1E00-1EFF,U+2000-206F,U+2070-209F,U+20A0-20BF,U+2100-218F,U+2190-21FF,U+2200-22FF,U+25A0-25FF,U+2605-2606,U+2713-2717'


def build(slug: str) -> str:
    family, weights = FONTS[slug]
    # Asked without a browser's user agent, Google Fonts answers with one whole TTF per weight.
    css = urllib.request.urlopen(f'https://fonts.googleapis.com/css2?family={family}:wght@{weights}').read().decode()
    total = 0
    for weight, url in re.findall(r'font-weight: (\d+);.*?src: url\((.*?)\)', css, re.S):
        font = TTFont(io.BytesIO(urllib.request.urlopen(url).read()))
        options = subset.Options(layout_features=['kern', 'mark', 'mkmk', 'ccmp', 'locl'], hinting=False, flavor='woff', name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14])
        cutter = subset.Subsetter(options)
        cutter.populate(unicodes=subset.parse_unicodes(UNICODES))
        cutter.subset(font)
        font.flavor = 'woff'
        path = OUT / f'{slug}-{weight}.woff'
        font.save(path)
        total += path.stat().st_size
    return f'{slug}: {total // 1024} KB'


OUT.mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(6) as pool:
    for line in pool.map(build, FONTS):
        print(line)
