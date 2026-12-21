# Ойн Таксаци ХХК

Мод, сөөгний тарьц, суулгац танилцуулах, сонголттой бүтээгдэхүүнийг сагслах, захиалах, төлөвийг шалгах дипломын төсөл. Байгууллагын танилцуулга, зургийн галерей, ургалтын үе шат болон тарих зөвлөмж багтана.

## Технологи ба бүтэц

| Хэсэг | Технологи, байршил |
| --- | --- |
| Хэрэглэгчийн интерфэйс | HTML, CSS/SCSS, JavaScript ES модулиуд, Bulma. `src/` |
| Хуудас ба навигац | `src/index.html`, `src/js/router.js`, `src/js/pages/`, `src/js/navigation.js` |
| Дахин ашиглах UI | `src/js/components/` дэх галерей, тарих заавар, холбоотой бүтээгдэхүүн |
| Дүрслэл | `src/js/experiences/` дэх GSAP, ScrollTrigger, зурагт суурилсан 2.5D болон нүүрийн Canvas хөдөлгөөн |
| API, сагс, зураг | `src/js/services/` |
| Сервер | Node.js, Express. `backend/server.js`, `backend/routes/`, `backend/services/` |
| Өгөгдөл | SQLite, Node-ийн `node:sqlite`. `backend/database.js` |
| Баримт бичиг | `docs/` |

## Ажиллуулах

1. `node:sqlite` дэмждэг Node.js суулгана. Ажлын орчинд Node 26 ашигласан.
2. `npm --prefix backend ci` ажиллуулна.
3. Шинээр тохируулж байгаа бол `backend/.env.example` загвараар `backend/.env` үүсгэнэ. Нууц утгыг серверийн орчинд өгнө.
4. `npm --prefix backend start` ажиллуулж [локал сайтыг нээнэ](http://127.0.0.1:3000/). Express нь `src/` болон API-г нэг хаягаар үйлчилдэг.
5. SCSS засварлах бол төслийн үндсэн хавтсанд `npm ci`, дараа нь `npm run sass` ажиллуулна.

## Тест

- `npm --prefix backend test` нь тусгаарласан SQLite санд API, үнэ, нөөц, админ эрх болон төлбөрийн урсгалыг шалгана.
- `node backend/test/browser-smoke.cjs` нь Chrome, Edge, Firefox дээр каталог, сагс, захиалга, админ урсгалыг шалгана. Playwright модулийн замыг `PLAYWRIGHT_MODULE`, браузерын замыг шаардлагатай үед `PLAYWRIGHT_BROWSERS_PATH` орчны хувьсагчаар өгнө. Chrome дээр арчилгаа, ургалт, «Бидний тухай» болон галерейн интерактив шалгалт нэмэгдэнэ.

## Дэлгэрэнгүй

- [Архитектур](docs/ARCHITECTURE.md)
- [Өгөгдлийн сан](docs/DATABASE.md)
- [API](docs/API.md)
- [Хөдөлгөөнт дүрслэл](docs/ANIMATIONS.md)
- [Зургийн эх сурвалж](docs/IMAGE_CREDITS.md)
- [Диплом хамгаалалтын дараалал](docs/DEFENSE_GUIDE.md)
- [Серверийн тохиргоо, нөөц, байршуулалт](DEPLOYMENT.md)
