# Диплом хамгаалалтын үзүүлэн

| Дараалал | Эхлэх файл | Үзүүлэх ажиллагаа |
| --- | --- | --- |
| 1 | `src/index.html` → `src/js/router.js` | Цэсээр шилжээд URL-ийн hash-ээс хуудас хэрхэн сонгодгийг үзүүл |
| 2 | `pages/products.js` → `services/catalog-filters.js` → `backend/routes/catalog.js` | Нэрээр хайх, ангилал, үнийн муж шүүх, каталогийн JSON |
| 3 | `pages/care.js` → `components/care-guide.js` → `services/product-photos.js` | Шинэсний өндрийн хоёр хувилбар, зураг, тарих заавар |
| 4 | `experiences/growth-story.js` → `services/growth-photos.js` → `services/growth-reference.js` | 01–08 шат, урд ба хойш гүйлгэлт, гэрэл зураг болон эх өгөгдөл |
| 5 | `pages/about.js` → `data/about-media.js` → `experiences/about-experience.js` → `components/photo-gallery.js` | Ойн гэрэл зургийн давхарга, үйл ажиллагааны зургаан хэсэг, зураг томруулж хаах |
| 6 | `pages/cart.js` → `services/cart.js` → `pages/checkout.js` → `backend/server.js` | Сагсны тоо, хүргэлтийн сонголт, серверийн үнэ болон нөөцийн шалгалт |
| 7 | `pages/orders.js` → `backend/server.js` → `backend/database.js` | Захиалгын дугаар, төлөв, хүснэгтийн холбоо, түүхэн үнэ |
| 8 | `pages/admin.js` → `services/admin-auth.js` → `backend/routes/catalog.js` | Админ эрх, бүтээгдэхүүний засвар, нөөцийн түүх, тайлан |
| 9 | `backend/test/store.test.js` → `backend/test/browser-smoke.cjs` | Түр сан ашигласан шалгалт, браузер ба reduced motion |

Бүтээгдэхүүний нэр, үнэ, нөөцийг ачаалж үзүүлсний дараа нэг захиалга үүсгээрэй. SQLite-ийн бүтээгдэхүүн, захиалга, захиалгын мөрийн үүргийг тайлбарлаад, ургалтын гүйлгэлтийг тусдаа frontend модуль удирддагийг харуул. Төлбөрийн үзүүлэнг туршилтын тохиргоотой ажиллуулна.
