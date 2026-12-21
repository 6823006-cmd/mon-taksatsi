# Ойн Таксаци сайтын үйлдвэрлэлийн шинэчлэлт

Үндсэн сайт нь [ointaksatsi.shop](https://ointaksatsi.shop), кодын эх нь [GitHub-ийн develop салбар](https://github.com/6823006-cmd/mon-taksatsi/tree/develop). Одоогийн `ointaksatsi.onrender.com` үйлчилгээ болон түүнд холбосон custom domain-ийг ашиглана. `render.yaml` нь Free туршилтын тохиргоотой. Үйлдвэрлэлийн service-ийн бодит тохиргоог Dashboard-аас шалгана.

Render Free-ээ ашиглахдаа [Turso руу өгөгдөл шилжүүлэх зааврыг](TURSO_CUTOVER.md) мөрдөнө. Доорх дараалал нь Render Persistent Disk ашиглах хувилбар юм.

## Нөөц баталгаажуулах

1. Render Dashboard дээр `ointaksatsi.shop` холбогдсон `ointaksatsi.onrender.com` үйлчилгээний **Events**, **Settings**, **Disks**-ийг шалгана. Одоо ажиллаж буй commit, plan, mount, өгөгдлийн сан болон зурагны замыг тэмдэглэнэ. Автомат deploy-г **Off** байлгана. Нууц утга хуулж тараахгүй.
2. Хэрэв одоо байгаа сан Free instance-ийн `/tmp` дотор байвал **Deploy, Restart, Upgrade, Add Disk хийхээс өмнө** ажиллагаатай байгаа сангийн баталгаатай эх хувийг олно. Free үйлчилгээнд Shell/SSH байхгүй, төлөвлөгөө солиход instance солигдоно. Одоо байгаа хамгаалалттай нөөц эсвэл Render-ийн дэмжлэгээр баталгаажсан экспорт хэрэгтэй. Админы захиалгын CSV ба Wire гүйлгээний тайлан нь тулгалтад тусална. SQLite сангийн бүрэн нөөцөд захиалгын мөрүүд, нөөц, Wire оролдлого, webhook бүртгэл, бусад холбоотой хүснэгтүүд орно. Баталгаатай нөөц гаргах арга хараахан олдоогүй бол release-ийг хойшлуулна. [Render Free](https://render.com/docs/free#local-files-lost-on-redeploy) · [Shell/SSH](https://render.com/docs/ssh) · [Instance солигдох нөхцөл](https://render.com/docs/platform-maintenance#triggering-maintenance)
3. Хэрэв эх instance-д Shell/SSH боломжтой бол шинэ захиалга, админы засварыг түр хааж, шилжилтийн өмнө хүлээгдэж буй Wire гүйлгээг тулгана. Төлбөр хүлээн авч болох идэвхтэй нэхэмжлэлийг тооцож, ажил дууссаны дараа энэ хугацаанд орсон гүйлгээ болон хүргэгдээгүй webhook-ийг Wire Dashboard-аас дахин тулгана. Render Maintenance Mode нь webhook зэрэг бүх нийтийн хүсэлтэд 503 хариулдаг. [Render Maintenance Mode](https://render.com/docs/maintenance-mode) · [Wire Webhooks](https://docs.wire.mn/en/docs/guides/webhooks)
4. Service-ийн репозиторийн үндэс дээр `node backend/maintenance.js backup "$DB_PATH"` ажиллуулна. SQLite snapshot-ийн замыг команд буцаана. Одоогийн `UPLOAD_DIR` хавтсыг мөн архивлаж, SQLite болон зургийн архивыг зөвшөөрөгдсөн, хамгаалалттай орчинд SSH/SCP-ээр хуулна. Нөөцүүдийг GitHub-д оруулахгүй. [Render-ийн файл дамжуулах заавар](https://render.com/docs/disks#transferring-files)
5. Сүүлийн хувилбарын кодтой орчинд `node backend/maintenance.js verify /secure/snapshot.db`, `node backend/maintenance.js summary /secure/snapshot.db` ажиллуулна. `summary` нь захиалга, төлбөр, Wire оролдлого, webhook, бүтээгдэхүүний тоо болон төлөгдсөн нийлбэрийг гаргана. Түр хуулбар руу `node backend/maintenance.js restore-copy /secure/snapshot.db /secure/restore-test.db` ажиллуулж, `summary`-ийн үр дүнг эхтэй тулгана.

## Ижил Render service-д шилжүүлэх

1. Баталгаажсан, эх instance-ээс тусдаа хадгалсан нөөцтэй болсон үед төлбөртэй service-д `/var/data` дээр Persistent Disk залгана. SQLite болон зураг нийтдээ 1 GB-д багтвал Starter үйлчилгээ ба 1 GB дискний суурь зардал ойролцоогоор $7.25/сар. Диск нэмэхэд Render шинэ deploy эхлүүлдэг тул сэргээж дуустал захиалга авахыг түр хаалттай байлгана. Диск өмнө нь холбогдсон бол түүний mount болон өгөгдлөө шалгаад дахин диск нэмэхгүй. [Render Persistent Disks](https://render.com/docs/disks) · [Үнийн мэдээлэл](https://render.com/pricing)
2. SQLite файлыг `/var/data/mon_taksatsi.db`, зургуудыг `/var/data/product-images` руу сэргээнэ. `restore-copy` нь одоо байгаа файлыг дарж бичихээс хамгаалдаг. Хэрэв зорилтот файл байгаа бол юу агуулж байгааг нь `verify` болон `summary`-аар шалгаж, өөрчлөхөөс өмнө тусад нь нөөцөлнө. Сэргээсэн сангийн нийлбэр, хүснэгтийн тоо болон зургийн файлтай тулгана.
3. **Environment → Save only** сонгож доорх утгуудыг бэлдэнэ. `STORE_DATA_ROOT` нь үндсэн, `DB_PATH` ба `UPLOAD_DIR` нь хуучин код руу түр буцах үед мөн дискийг ашиглах зам. Одоогийн `WIRE_API_KEY`, `WIRE_WEBHOOK_SECRET`, `ORDER_ACCESS_SECRET`, `JWT_SECRET`, `ADMIN_PASSWORD_HASH` болон domain тохиргоог хэвээр хэрэглэнэ. Mount байгаа бөгөөд сэргээсэн сан зөв гэдгийг шалгаад production-ийн QPay-г одоогийн `PAYMENTS_ENABLED` утгаар ажиллуулна. [Render Environment](https://render.com/docs/configure-environment-variables)

| Тохиргоо | Утга |
| --- | --- |
| `STORE_DATA_ROOT` | `/var/data` |
| `STORE_REQUIRE_EXISTING_DB` | `1` |
| `DB_PATH` | `/var/data/mon_taksatsi.db` |
| `UPLOAD_DIR` | `/var/data/product-images` |
| `PUBLIC_BASE_URL` | `https://ointaksatsi.shop` |
| `WIRE_QPAY_MODE` | `direct` |
| Branch | `develop` |
| Root Directory | Хоосон |
| Build | `npm --prefix backend ci --omit=dev` |
| Start | `npm --prefix backend start` |
| Health check | `/api/health` |

4. **Manual Deploy → Deploy a specific commit**-оор тестэлж, GitHub дээр тулгасан `develop` SHA-г сонгоно. Татсан build ба ажиллаж буй commit-ийг Events дээр баталгаажуулна. `STORE_REQUIRE_EXISTING_DB=1` үед сервер mount эсвэл бүрэн сэргээсэн файлгүйгээр асахгүй. Сангийн өөрчлөлтийг deploy-ын өмнөх нөөцөөс сэргээнэ. [Render Manual Deploy](https://render.com/docs/deploys#manual-deploys)
5. Maintenance хугацаанд сэргээсэн SQLite-ийн `summary`, `/api/health` болон admin-ын унших урсгалыг шалгана. Үйлчилгээг нээсний дараа `https://ointaksatsi.shop/api/health` дахь `revision`-ийг deploy хийсэн SHA-тай тулгаж, `commerce.css` болон `payment.js` 200 хариулж буйг баталгаажуулна. Онлайн браузерийн mock шалгалтад захиалга үүсгэх ба төлбөр шалгах хүсэлтийг тестийн fixture-ээр солино. Админы тайлан ба Wire Dashboard-ийг тулгаж, шилжилтийн үед тасалдсан webhook хүргэлтийг шалгана.
6. Wire дээр одоо баталгаажсан webhook хаяг идэвхтэй байвал хэвээр ашиглана. Хаяг солих шаардлага гарвал `https://ointaksatsi.shop/api/webhooks/wire` дээр Wire-ийн гарын үсэгтэй `endpoint.verification` 200 буцаасныг Logs дээр шалгасны дараа шилжүүлнэ. Сайтын `PUBLIC_BASE_URL` өөрчлөгдөхөд webhook хаяг автоматаар өөрчлөгдөхгүй. [Wire Webhooks](https://docs.wire.mn/en/docs/guides/webhooks)
7. Байнгын диск, сэргээсэн өгөгдөл, production release болон эхний **Store checks** амжилттайг баталгаажуулсны дараа Render-ийн **Settings → Auto-Deploy → After CI Checks Pass** сонгоно. Workflow нь түр SQLite, mock Wire ашиглан ажиллана. Production түлхүүр эсвэл deploy команд workflow-д шаардагдахгүй. [Render-ийн CI нөхцөлтэй deploy](https://render.com/docs/deploys#integrating-with-ci)
