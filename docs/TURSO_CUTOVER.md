# Render Free дээрх Ойн Таксаци сайтын өгөгдлийг Turso руу шилжүүлэх

`ointaksatsi.shop`-ийг одоогийн Render service-ээр үргэлжлүүлэн ажиллуулна. `0ca7ba1`-ийн checkout, QPay болон админ үйлдлүүдийг хадгалсан хувилбарт SQLite-тэй нийцэх libSQL драйвер нэмсэн. Ажиллаж буй апп нь Turso-д шууд бичиж, байршуулсан бүтээгдэхүүний зургийг мөн тэр санд хадгална. Git-д байгаа зургуудыг хуучин замаар үйлчилнэ.

Turso Free нь сарын төлбөргүй, нийт 5 GB хадгалалт, сард 500 сая мөр унших, 10 сая мөр бичих багцтай. SQLite файлыг CLI-аар импортлох дээд хэмжээ 2 GB тул эхний нөөцийг зургийн хамт багтаамжид багтаж байгааг шалгана. Neon Free PostgreSQL нь хадгалалттай боловч энэ аппын синхрон SQLite API, SQLite SQL ба transaction-уудыг хөрвүүлэх хэрэгтэй. Render Free PostgreSQL 30 хоногийн дараа дуусдаг. Render Free-ийн унтах нөхцөл болон provider-ийн квот үйлчилгээний хүртээмжид үйлчилнэ. [Turso үнэ](https://turso.tech/pricing) · [SQLite файл импортлох](https://docs.turso.tech/cli/db/create) · [Neon үнэ](https://neon.com/pricing) · [Render Free](https://render.com/docs/free)

## 1. Ажиллаж буй эх өгөгдлийг хамгаалах

1. [Render Dashboard](https://dashboard.render.com/) → **Workspace → Web Services** → `ointaksatsi.shop`-той service. **Settings** дээр plan болон deploy тохиргоог, **Events** дээр ажиллаж буй commit-ийг тэмдэглэнэ. **Shell**, **Disks** хэсгүүд болон **Environment** дэх `DB_PATH`, `UPLOAD_DIR` замыг шалгана. Эдгээр хоёр зам, plan болон commit-ийг хуваалцаж болно. Түлхүүр, token, нууц үг болон өгөгдлийн сангийн файлыг нийтийн чат, issue эсвэл Git-д оруулахгүй.
2. `Free` бөгөөд сан түр хадгалалтад байвал Render дээр **Manual Deploy, Restart, Upgrade, Add Disk, Save and deploy** үйлдлийг эхлүүлэхээс өмнө баталгаатай бүрэн эх хувийг олно. Free service Shell/SSH дэмждэггүй. Одоо байгаа бүрэн архив эсвэл Render Support ажиллаж буй instance-ээс экспортыг баталгаажуулах боломж шаардлагатай. Support-д хүсэлт өгөх бол service нэр, commit, DB ба зурагны зам, дахин асаалтгүйгээр SQLite snapshot болон uploads татах хэрэгтэйг л өгнө. Экспорт боломжтой эсэхийг Support батална. Админы CSV ба Wire тайлан нь хөндлөн шалгахад ашиглагдана. [Render Free хадгалалт](https://render.com/docs/free#local-files-lost-on-redeploy) · [Shell/SSH](https://render.com/docs/ssh)
3. Shell боломжтой бол одоогийн байршуулсан кодын үндсэн хавтаснаас `umask 077` тохируулж, `node backend/maintenance.js backup "$DB_PATH"` ажиллуулна. Команд SQLite `VACUUM INTO` ашиглаж баталгаажсан snapshot үүсгэнэ. `UPLOAD_DIR`-ийн бүх файлыг тусдаа архивлана. Үүссэн файлуудыг эх instance-ээс гадна хамгаалалттай байрлал руу зөвшөөрөгдсөн SCP эсвэл хамгаалалттай дамжуулалтаар хуулна. Нөөц сайн болохыг дараагийн алхмаар шалгана.
4. Урьдчилсан нөөц шалгаад production шилжүүлэх товтой хугацаанд эх service-д шинэ захиалга болон админы бичилтийг зогсоох арга, хуучин Wire нэхэмжлэлийг яаж бүрэн хаах эсвэл тулгахаа эзэмшигчтэй баталгаажуулна. Түр хаалтын өмнө аль болох идэвхтэй нэхэмжлэлүүдийг дуусгаж, эцсийн snapshot авсны дараа доорх Wire шалгалтыг дахин ажиллуулна. Maintenance Mode ашиглахад webhook мөн 503 авдаг. Free service дээр энэ боломж байхгүй бол үйлчилгээ одоо байгаагаар ажиллах үед эцсийн санг хөдөлгөөнгүй авах аргыг Render Support-оор шийднэ. Баталгаатай эцсийн snapshot ба бичилтгүй завсаргүйгээр шилжилт эхлүүлэхгүй. [Maintenance Mode](https://render.com/docs/maintenance-mode) · [Wire Webhooks](https://docs.wire.mn/en/docs/guides/webhooks)

## 2. Шилжүүлэх файл ба Wire тулгалт

Өгөгдөл болон архивуудыг репозиториос гаднах хамгаалалттай хавтсанд байлгана. Хавтасны жишээ `C:\private-store`.

```powershell
node backend/maintenance.js verify C:/private-store/live-snapshot.db
node backend/store-migration.js prepare C:/private-store/live-snapshot.db C:/private-store/product-images C:/private-store/ointaksatsi-import.db
node backend/reconcile-wire.js C:/private-store/live-snapshot.db
```

`reconcile-wire.js`-д Render-тэй ижил Wire project-ийн `WIRE_API_KEY`-г зөвхөн хамгаалалттай shell-д түр тохируулна. Хэрэгсэл Wire-ийн PaymentIntent, Charge жагсаалтыг GET хүсэлтээр бүрэн уншиж, төлөгдсөн бүртгэлүүд, дүн, валют, intent болон charge ID-г локал эхтэй тулгана. `readyForCutover: true` хүлээнэ. `missingLedger`, `mismatchedPaid`, `unsettledWire` эсвэл `unresolvedLocalAttempts` гарвал Wire Dashboard ба одоогийн админы захиалгуудыг шалгана. Тулгалт аль ч сан руу бичихгүй.

`prepare` нь эх файлыг уншиж, шинэ файлын хүснэгт бүрийг тоо ба мөрийн агуулгын хураангуйгаар тулгана. Бүтээгдэхүүний зураг бүрийн файл болон checksum таарсныг шалгаж, SQLite хуулбарт оруулна. Эх snapshot хувилбар 11 бол хуучин Wire нэхэмжлэлийн `hosted` мэдээллийг хадгалсан 12-р схем рүү хуулбар дээр шилжүүлнэ. Дутуу зураг, буруу файл болон давхардсан гаралтын замд ажиллагаа зогсоно.

## 3. Turso Free руу импортлох

1. [Turso Dashboard](https://app.turso.tech/) → **Organization → Billing** дээр **Free** төлөвлөгөөг сонгож, overage идэвхжээгүйг шалгана. Хэрэглэгчийн өгөгдлийг зөвхөн эзэмшигчийн баталсан organization-д импортолно. Боломжтой бол Render-тэй ойр бүс сонгоно.
2. Turso Cloud CLI-д өөрийн аккаунтаар нэвтрээд `turso db create ointaksatsi-prod --from-file /secure/ointaksatsi-import.db --wait` ажиллуулна. Windows дээр албан ёсны CLI заавар WSL ашигладаг. WSL боломжгүй бол Turso-ийн Platform API дахь **Create Database for Import → Upload Database** дарааллыг хэрэглэнэ. Шинэ хоосон нэр дээр импорт хийнэ. [Turso CLI суулгалт](https://docs.turso.tech/cli/installation) · [Platform API импорт](https://docs.turso.tech/cloud/migrate-to-turso#using-the-platform-api)
3. **Databases → ointaksatsi-prod → Connect** хэсгээс database URL ба зөвхөн энэ санд хамаарах database token авна. Эхний шалгалтад унших token, Render ажиллуулахад тухайн санд бичих эрхтэй token ашиглана. `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`-ийг хамгаалалттай shell-д тохируулж, `node backend/store-migration.js verify-turso /secure/ointaksatsi-import.db` ажиллуулна. `verified: true`, захиалгын тоо, төлөгдсөн нийлбэр, зургийн тоо эхтэй таарч, команд `TURSO_IMPORT_ID` гаргасныг баталгаажуулна.

## 4. Ижил Render service-д байршуулах

Эзэмшигчээс production шилжилтийн зөвшөөрөл авсны дараа `codex/turso-storage` дээрх шалгасан өөрчлөлтийг `develop`-д нэгтгэнэ. `0ca7ba1`-ээс өвлөсөн checkout ба төлбөрийн кодыг агуулсан энэ commit нь Turso холболтын хамт deploy хийгдэнэ. Салбарын шалгалт амжилттай, эцсийн snapshot хамгаалагдсан байх үед л Render-д deploy хийнэ.

Ижил service-ийн **Environment → Save only** дээр `STORE_BACKEND=turso`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `TURSO_IMPORT_ID`, `PUBLIC_BASE_URL=https://ointaksatsi.shop` тохируулна. Wire болон админы одоогийн секретүүд, `ORDER_ACCESS_SECRET`-ийг хадгална. **Settings** дээр `develop`, Root Directory хоосон, Build `npm --prefix backend ci --omit=dev`, Start `npm --prefix backend start`, Health `/api/health` байна. **Manual Deploy → Deploy a specific commit**-оор Turso хадгалалттай шинэ SHA-г сонгоно. Тохиргоо/импорт зөрвөл сервер эхлэхдээ алдаа гаргаж, локал SQLite үүсгэхгүй. [Render Environment](https://render.com/docs/configure-environment-variables) · [Manual Deploy](https://render.com/docs/deploys#manual-deploys)

Үйлчилгээг нээхээс өмнө source ба destination тайлан, одоо байгаа төлөгдсөн захиалга, Wire хүргэлт, зургийн бүтэн байдлыг тулгана. Нээсний дараа `https://ointaksatsi.shop/api/health` дахь `revision`, `/api/payment-options` болон шинэ checkout asset-уудыг шалгана. Төлбөрийн бодит урсгалын шалгалтад өмнө баталгаажсан төлбөрийг уншиж шалгана. Шинэ захиалга, төлбөр үүсгэх зэрэг production-д бичих шалгалтыг тусад нь зөвшөөрүүлнэ. Wire-ийн ажиллаж буй webhook хаягийг хадгална.

Эхний live deploy ба өгөгдлийн тулгалт амжилттай бол Render **Settings → Auto-Deploy → After CI Checks Pass**-ийг сонгоно. Дараагийн GitHub push-ууд ижил Turso санг ашиглана. Туршилтын `render.yaml`-ийг production service дээр дахин sync хийхгүй. Turso-д дараагийн схем шинэчлэлт хийх бол тусад нь нөөцөлж, шинэ схемийн migration төлөвлөнө. Turso-ийн экспорт сүүлийн өөрчлөлт бүрийг агуулаагүй байж болдог тул нөөцийг шинэ snapshot эсвэл live сангийн тоо, дүнтэй тогтмол тулгана. [Render auto-deploy](https://render.com/docs/deploys#integrating-with-ci) · [Turso экспорт](https://docs.turso.tech/cli/db/export)
