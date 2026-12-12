#!/usr/bin/env python3
"""index.html + lib/ + sample-trip.js 를 한 파일(travel-planner.html)로 합칩니다.
사용: python3 build-standalone.py   (수정 후 다시 실행하면 단일 파일이 갱신됩니다)"""
import re, pathlib
d = pathlib.Path(__file__).parent
rd = lambda f: (d / f).read_text(encoding='utf-8')
safe = lambda js: js.replace('</script', '<\\/script')
h = rd('index.html')
h = h.replace('<link rel="stylesheet" href="lib/leaflet.css">', '<style>' + rd('lib/leaflet.css') + '</style>')
for src in ['lib/leaflet.js', 'lib/Sortable.min.js', 'sample-trip.js', 'sync-config.js']:
    h = h.replace('<script src="%s"></script>' % src, '<script>' + safe(rd(src)) + '</script>')
assert 'src="lib/' not in h and 'src="sample-trip.js"' not in h and 'src="sync-config.js"' not in h
(d / 'travel-planner.html').write_text(h, encoding='utf-8')
print('travel-planner.html', len(h) // 1024, 'KB')
