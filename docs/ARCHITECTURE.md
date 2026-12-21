# Системийн архитектур

`src/index.html` нь үндсэн HTML бүрхүүл, цэс, хөл хэсгийг агуулна. `src/js/router.js` нь hash хаягийг уншиж `src/js/pages/` дэх хуудасны загварыг `#app` руу байрлуулаад тухайн хуудсыг идэвхжүүлнэ. Хаяг өөрчлөгдөхөд ургалт болон ойн дүрслэл хуучин ScrollTrigger, сонсогч, ажиглагчийн нөөцөө цэвэрлэнэ.

## Frontend

| Модуль | Үүрэг |
| --- | --- |
| `pages/home.js`, `pages/products.js`, `pages/care.js` | Нүүр, жагсаалт, дэлгэрэнгүй мэдээлэл |
| `services/catalog-filters.js` | DOM-оос хамаарахгүй хайлт, ангилал, үнэ ба эрэмбэ |
| `pages/cart.js`, `pages/checkout.js`, `pages/orders.js` | Сагсны харагдац, захиалга илгээх, төлөв шалгах |
| `pages/about.js`, `components/photo-gallery.js` | Байгууллагын өгөгдөл, зураг сонгох болон томруулах |
| `components/care-guide.js`, `components/care-icons.js` | Арчилгаа, тарих алхам болон SVG дүрс |
| `services/api.js`, `services/cart.js`, `services/orders.js` | API хаяг, сагсны төлөв, захиалгын холбоо |
| `navigation.js`, `theme.js`, `toast.js` | Цэс, өнгөний горим, мэдэгдэл |
| `utils/html.js` | Динамик текстийг HTML загварт оруулахын өмнө кодчилно |
| `experiences/` | 3D орчин, зургийн давхарга, GSAP ба гүйлгэлтийн ажиллагаа |

`main.scss`-аас `main.css` үүснэ. `home.css`, `account.css`, `store.css`, `dark.css` нь үндсэн загварын дүрмүүд. `forest-about.css`, `care-experience.css`, `botanical.css` нь интерактив хуудасны стилийг тусгаарладаг. Нийтлэг өнгө, фонт, хүрээ, сүүдрийн утгуудыг `--store-*` хувьсагчаар ашиглана.

## Backend

Төслийн сервер Express ашигладаг. `server.js` нь аппыг тохируулж, нэвтрэлт, захиалга, төлбөр, тайлангийн замуудыг бүртгэнэ. `routes/catalog.js` каталог болон админ бүтээгдэхүүний HTTP замыг хариуцна. `services/catalog.js` бүтээгдэхүүний шалгалт, SQLite утга болон JSON хариуг хөрвүүлнэ. `lib/validation.js` нь нийтлэг утга шалгах функцуудыг агуулна.

`database.js` санг нээж, schema хувилбар, migration болон эхний өгөгдлийг удирдана. `qpay.js` нь төлбөрийн үйлчилгээтэй холбогдоно. Сагс браузерт хадгалагдах ч захиалгын үнэ, нөөц болон зөвшөөрлийг сервер дахин шалгана.
