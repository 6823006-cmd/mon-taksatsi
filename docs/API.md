# API

Үндсэн хаяг `/api`. Амжилттай хариу `success: true` болон тухайн үйлдлийн өгөгдөлтэй. Алдааны хариу HTTP төлөв, `success: false`, `message` агуулна. Админ замууд нэвтэрсэн сесс болон шаардлагатай бичих хүсэлтийн хамгаалалтыг шалгана.

| Арга ба зам | Үйлдэл |
| --- | --- |
| `GET /api/health` | Системийн төлөв |
| `GET /api/products` | Нийтийн бүтээгдэхүүний жагсаалт |
| `GET /api/products/:id` | Бүтээгдэхүүн ба нэг төрлийн худалдах хувилбарууд |
| `GET /api/payment-options` | Wire QPay сонголт идэвхтэй эсэх |
| `POST /api/orders` | `customer`, `items`, `fulfillment`, `expectedTotal`, сонголтоор `paymentMethod=wire` утгаар захиалга үүсгэх |
| `POST /api/orders/lookup` | Захиалгын дугаарыг утас эсвэл хандалтын түлхүүртэй тулгаж унших |
| `POST /api/orders/cancel` | Зөвшөөрөгдсөн шинэ захиалгыг цуцлах |
| `POST /api/orders/payment/invoice` | Шууд QPay холболтын нэхэмжлэх |
| `POST /api/orders/payment/checkout` | Зөвшөөрөгдсөн захиалгын Wire checkout үүсгэх эсвэл үргэлжлүүлэх |
| `POST /api/orders/payment/check` | Төлбөрийн төлөвийг холбогдох үйлчилгээний API-аас шалгах |
| `POST /api/webhooks/wire` | Wire гарын үсгийг raw body дээр шалгаж төлбөрийн эвент боловсруулах |
| `GET /api/payments/qpay/callback` | QPay мэдэгдлийн дараа серверээс төлбөрийг нягтлах |
| `POST /api/admin/login` | Админ нэвтрэх |
| `GET /api/admin/session`, `POST /api/admin/logout` | Сесс шалгах, гарах |
| `POST /api/admin/products` | Бүтээгдэхүүн нэмэх |
| `PUT /api/admin/products/:id`, `DELETE /api/admin/products/:id` | Засах, устгах |
| `POST /api/admin/product-images` | JPEG, PNG, WebP зураг оруулах |
| `GET /api/admin/orders`, `GET /api/orders`, `GET /api/orders/:orderNumber` | Админ захиалгын мэдээлэл |
| `PATCH /api/orders/:orderNumber/status` | Админаар төлөв шинэчлэх |
| `GET /api/admin/stock-movements` | Нөөцийн түүх |
| `GET /api/admin/reports?period=month`, `GET /api/admin/audit` | Төлбөрийн тайлан, админ үйлдлийн бүртгэл |

Каталогийн оролтын шалгалт `backend/services/catalog.js`-д, хүсэлтийн ерөнхий шалгалт `backend/lib/validation.js`-д байна. Захиалга илгээхэд сервер нэгж үнэ, нийт дүн, бүтээгдэхүүний үлдэгдлийг өөрийн сангаас тулгана. Нууц тохиргооны нэрийг `backend/.env.example`-д жагсаасан.
