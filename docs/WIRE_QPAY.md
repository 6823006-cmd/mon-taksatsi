# Wire.mn QPay тохируулах

Express нь `src/` дэх frontend болон `/api/` замуудыг нэг хаягаас үйлчилнэ. Шинэ QPay нэхэмжлэлд сервер Wire PaymentIntent үүсгээд баталгаажуулна. Сайт Wire-ийн буцаасан QR болон банкны аппын холбоосыг харуулж, төлөвийг автоматаар шалгана. Өмнө үүссэн Wire checkout session өөрийн төлбөрийн хуудсаар үргэлжилнэ. [Wire Quickstart](https://docs.wire.mn/en/docs/quickstart) · [Wire Hosted Checkout](https://docs.wire.mn/en/docs/guides/hosted-checkout)

## Тохиргоо

`backend/.env` файлд доорх тохиргоог өгнө. Одоо байгаа түлхүүртэй мөрийн утгыг хадгална. `backend/.env.example` нь шинээр суулгах үеийн загвар.

| Нэр | Утга |
| --- | --- |
| `PAYMENTS_ENABLED` | Wire ашиглах серверт `1`. Render Free-ийн туршилтын хувилбарт `0`. |
| `WIRE_API_KEY` | Тухайн Wire project-ийн серверийн нууц түлхүүр |
| `WIRE_WEBHOOK_SECRET` | Тухайн webhook endpoint-ийг үүсгэхэд Wire-аас өгсөн `whsec_…` гарын үсгийн нууц |
| `WIRE_QPAY_OPERATOR` | Connectors хэсэгт харагдах QPay операторын ID. Анхны утга `qpay`. |
| `WIRE_QPAY_MODE` | Шинэ нэхэмжлэлд `direct`. Wire-ийн хуудас хэрэгтэй үед `hosted`. Эхэлсэн нэхэмжлэл анхны замаараа үргэлжилнэ. |
| `PUBLIC_BASE_URL` | Production-д `https://ointaksatsi.shop`. |
| `NODE_ENV`, `TRUST_PROXY` | Caddy ашиглавал `NODE_ENV=production`, `TRUST_PROXY=1`. |

Wire Project → **Connectors** хэсэгт QPay идэвхтэй, орлого авах данс зөв холбогдсон эсэхийг шалгана. Сайт зөвхөн тохируулсан операторыг санал болгоно. Wire-ийн төсөл дээрх QPay-ийн үндсэн дансаар төлбөр суух бөгөөд мерчантын дансны дугаар API хүсэлтэд явахгүй. [Wire оператор идэвхжүүлэх заавар](https://docs.wire.mn/en/docs/guides/going-live)

## Локал

Төслийн үндсэн хавтаснаас ажиллуулна.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
npm.cmd --prefix backend start
```

[Локал дэлгүүр](http://127.0.0.1:3000/)-ийг нээнэ. Автомат тест тусгаарласан SQLite сан болон mock Wire API ашигладаг. Локал сайтад тестийн зорилгоор бодит Wire товч дарах шаардлагагүй. Браузерын mock checkout-ийг шалгах бол суулгасан Playwright модулийн замыг `PLAYWRIGHT_MODULE`-д тохируулаад `node --test backend/test/wire.test.js` ажиллуулна. Энэ тест `pay.wire.mn` руу хийх браузерын хүсэлтийг ч орлуулдаг.

## Онлайн сервер ба webhook

1. Сервер дээр одоогийн өгөгдлийн санг `npm --prefix backend run backup` командаар нөөцөлнө. `DB_PATH` өмнөх SQLite файлыг зааж, байнгын диск дээр байрлана.
2. `npm --prefix backend ci --omit=dev` ажиллуулна. Caddy ашиглаж байгаа бол `STORE_DOMAIN`-д домэйноо өгнө. `deploy/Caddyfile` нь HTTPS хүсэлтийг `127.0.0.1:3000` руу дамжуулна.
3. Wire Dashboard → тухайн project → **Webhook** хэсэгт **`https://<сайтын-домэйн>/api/webhooks/wire`** оруулна. Жишээлбэл `PUBLIC_BASE_URL` нь `https://shop.example.mn` бол URL нь **`https://shop.example.mn/api/webhooks/wire`** байна.
4. `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled` эвентүүдийг сонгоно. Wire-аас өгсөн нууцыг серверийн `WIRE_WEBHOOK_SECRET`-д хадгалаад `npm --prefix backend start` ажиллуулна. Сервер асаахад SQLite v12 шинэчлэл автоматаар хийгдэнэ.
5. Dashboard дээр **Verify** дарна. Сервер зөв гарын үсэгтэй `endpoint.verification` хүсэлтэд `200` буцаана. Зөвхөн URL баталгаажуулах бол `PAYMENTS_ENABLED=0` хэвээр байхад `WIRE_WEBHOOK_SECRET`-ийг тохируулж болно. Wire нэг project-д нэг идэвхтэй endpoint зөвшөөрдөг. WAF ашигладаг бол Wire-ийн зааврын дагуу зөвхөн webhook замд `65.109.117.186` хаягийг зөвшөөрнө. [Wire Webhooks](https://docs.wire.mn/en/docs/guides/webhooks)

Verify хийсний дараа **Render → Logs** хэсэгт `wire_webhook` гэж шүүнэ. Лог нь HTTP төлөв, серверээс үүсгэсэн хүсэлтийн ID, шалтгааны кодыг хадгална.

| Логийн үр дүн | Онош |
| --- | --- |
| `verification_accepted` · 200 | Wire-ийн баталгаажуулах хүсэлтийн гарын үсэг зөв. |
| `secret_missing`, `secret_whitespace` · 503 | `WIRE_WEBHOOK_SECRET` хоосон эсвэл эхлэл, төгсгөлд илүү зайтай. Тухайн endpoint-ийн нууцыг Render Environment-д зөв хадгалж, шинэ deploy-д хэрэгжүүлнэ. |
| `signature_missing`, `signature_malformed` · 400 | `WirePayment-Signature` header байхгүй эсвэл формат буруу. |
| `signature_mismatch` · 400 | Нууц болон дамжуулсан хүсэлтийн эх байтаар тооцсон гарын үсэг зөрсөн. Wire project-ийн тухайн endpoint-д харгалзах нууцыг тулгаж, дамжуулагч хүсэлтийн body-г өөрчилсөн эсэхийг шалгана. |
| `timestamp_out_of_range` · 400 | Хүсэлтийн гарын үсгийн цаг серверийн цагаас 300 секундээс их зөрсөн. |

## Захиалга ба нөөц

- Захиалга үүсэхэд сервер каталогийн үнээр дүнг тооцоолж хадгална. Төлбөр нээхдээ хадгалсан дүнг бүхэл MNT-өөр Wire-д өгнө. Хэрэглэгч Wire төлбөрөө нээх мөчид SQLite нөөцийг шалгаж, уг захиалгад нэг удаа хасна. Админ өмнө нь захиалгыг баталгаажуулж нөөц хассан бол тэр бүртгэлийг ашиглана.
- Wire цуцалсан төлбөрийг серверээр баталгаажуулахад checkout-ийн үеэр нөөцөлсөн бараа буцаад, захиалга «Шинэ» төлөвт орно. Өмнө нь админ баталгаажуулсан захиалгын нөөцийг админ төлөвөөр удирдана. Сайт дээрх амжилтгүй QPay нэхэмжлэлийг дахин оролдохдоо хуучныг Wire дээр хааж, дараа нь шинэ нэхэмжлэл үүсгэнэ. Wire checkout хуучин session-ээ үргэлжлүүлнэ.
- Буцах хуудас захиалгын дугаарыг бөглөнө. Эрх баталгаатай үед сервер Wire-ээс дүн, валют, захиалга, оператор, төлбөрийн ID болон гүйлгээг тулгаж шалгана. Wire-ээс хариу тодорхойгүй тасарвал ижил idempotency түлхүүр ашиглана. Анхны intent-ийн ID тодорхойгүй 47 цаг болсон оролдлогыг дэлгүүр Wire Dashboard дээр захиалгын дугаараар тулгаж шалгана. [Wire idempotency](https://docs.wire.mn/docs/concepts/idempotency)
- Админы тайлан амжилттай баталгаажсан нийт борлуулалтыг харуулна. Төлсөн огноонд амжилтын webhook-ийн цаг, webhook-оос өмнө шалгасан бол сервер баталгаажуулсан цаг орно. Буцаан олголтыг энэ тайланд автоматаар суутгахгүй.

## Өөрчилсөн файлууд

| Хэсэг | Файлууд |
| --- | --- |
| Сервер, SQLite | `backend/server.js`, `backend/database.js` |
| Wire API, төлбөр, нөөц | `backend/services/wire-api.js`, `backend/services/wire-payments.js`, `backend/services/order-stock.js`, `backend/services/payment-config.js`, `backend/qpay.js` |
| Checkout ба захиалгын төлөв | `src/js/pages/checkout.js`, `src/js/pages/orders.js`, `src/js/services/payments.js`, `src/js/router.js` |
| Админ ба загвар | `src/js/pages/admin.js`, `src/js/pages/admin-reports.js`, `src/css/account.css`, `src/css/store.css` |
| Тохиргоо, тест | `backend/.env.example`, `.gitignore`, `backend/package.json`, `backend/test/store.test.js`, `backend/test/wire.test.js`, `backend/test/browser-smoke.cjs` |
| Баримт бичиг | `DEPLOYMENT.md`, `docs/API.md`, `docs/DATABASE.md`, `docs/WIRE_QPAY.md` |
