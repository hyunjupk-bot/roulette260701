# 유럽 여행계획 웹앱

`index.html`을 브라우저에서 열면 바로 실행됩니다(서버·빌드 불필요). 데이터는 브라우저(localStorage)에 저장됩니다.

- `index.html` 앱 본체 / `sample-trip.js` 샘플 일정(포르투갈·스페인 24일) / `lib/` 자체 포함 라이브러리(Leaflet, Sortable.js)
- 샘플 수정: 앱에서 고친 뒤 「공유·가져오기 → 현재 여행만 내보내기(.json)」, 또는 `sample-trip.js`를 직접 수정
- 수정본 불러오기: 「공유·가져오기 → 가져오기(.json)」
- 지도 바탕은 Esri(기본)·OpenTopoMap·OpenStreetMap 중 선택(무료, 인터넷 필요, 왼쪽 아래 레이어 버튼), 길찾기(구글)는 구글맵 링크로 엽니다.

## 파일 하나로 쓰기
`travel-planner.html`은 앱·지도 라이브러리·샘플 일정이 모두 들어 있는 단일 파일입니다. 이 파일만 내려받아 열면 됩니다.
`index.html`을 고친 뒤에는 `python3 travel-planner/build-standalone.py`로 단일 파일을 다시 만듭니다.
