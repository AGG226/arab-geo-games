# Developer helper (not part of the pipeline): merge a batch of newly written blurbs
# into data/blurbs.json, marking each new one "reviewed": false.
#
#   python3 scripts/tools/merge-blurbs.py path/to/batch.json
#
# A batch is { "<place id>": { "ar": "...", "en": "..." }, ... }.
# Existing blurbs are never overwritten (it prints a warning instead), so a reviewed
# blurb cannot be replaced by accident.

import json
import sys

PATH = 'data/blurbs.json'
blurbs = json.load(open(PATH, encoding='utf-8'))
added = 0
for path in sys.argv[1:]:
    batch = json.load(open(path, encoding='utf-8'))
    for place_id, text in batch.items():
        if place_id in blurbs:
            print(f'  skip {place_id}: already in {PATH}')
            continue
        if not text.get('ar') or not text.get('en'):
            sys.exit(f'{place_id}: needs both "ar" and "en"')
        blurbs[place_id] = {'ar': text['ar'].strip(), 'en': text['en'].strip(), 'reviewed': False}
        added += 1
json.dump(blurbs, open(PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print(f'added {added}, total {len([k for k in blurbs if not k.startswith("_")])}')
