# Render Free дээр байрлуулах

Node.js, Express нь HTML/CSS/JavaScript сайт болон API-г хамт ажиллуулна. GitHub дээр `develop`-ийн шинэ хувилбар орсны дараа [Render Dashboard](https://dashboard.render.com/) → **New** → **Web Service** сонгоно. Дараах утгуудыг гараар бөглөх эсвэл репозиторийн `render.yaml` файлыг **Blueprint**-ээр ашиглана. [Render Express заавар](https://render.com/docs/deploy-node-express-app)

| Талбар | Утга |
| --- | --- |
| Repository | `6823006-cmd/mon-taksatsi` |
| Name | `mon-taksatsi` |
| Language | `Node` |
| Branch | `develop` |
| Region | `Singapore` |
| Root Directory | Хоосон орхино. Сервер репозиторийн `backend/` болон `src/` хавтсыг хамт ашигладаг. |
| Build Command | `npm --prefix backend ci --omit=dev` |
| Start Command | `npm --prefix backend start` |
| Instance Type | `Free` |
| Health Check Path | `/api/health` |
| Auto-Deploy | `Off`. Дараагийн хувилбарыг Render-ийн **Manual Deploy**-оор сонгоно. |

## Environment Variables

| Нэр | Бичих утга |
| --- | --- |
| `NODE_VERSION` | `24.24.0`. Репозиторийн `.node-version` ижил утгыг өгнө. |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DB_PATH` | `/tmp/mon-taksatsi.db` |
| `UPLOAD_DIR` | `/tmp/mon-taksatsi-product-images` |
| `PAYMENTS_ENABLED` | `0` |
| `ADMIN_USERNAME` | `admin` |
| `ADMIN_PASSWORD_HASH` | Админы нууц үгийн bcrypt hash. Зөвхөн Render-ийн Environment хэсэгт оруулна. |
| `JWT_SECRET` | Санамсаргүй урт нууц. Blueprint автоматаар үүсгэнэ. |
| `ORDER_ACCESS_SECRET` | JWT-ээс тусдаа санамсаргүй урт нууц. Blueprint автоматаар үүсгэнэ. |

`PORT`, `RENDER`, `RENDER_EXTERNAL_URL`-ыг Render өөрөө өгнө. `TRUST_PROXY` болон `CORS_ORIGINS` нэмэх шаардлагагүй. Демо хувилбарт `WIRE_API_KEY`, `WIRE_WEBHOOK_SECRET`, `QPAY_MODE`, `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, `QPAY_INVOICE_CODE`, `OIN_TAKSATSI_GMAIL_USER`, `OIN_TAKSATSI_GMAIL_APP_PASSWORD`, `OIN_TAKSATSI_ORDER_EMAIL`-ийг орхино. [Render орчны хувьсагч](https://render.com/docs/environment-variables)

Гараар тохируулахдаа дараах командыг хоёр удаа ажиллуулж, нэг удаад үүссэн утгыг нэг талбарт хуулна. Утга clipboard-д очно.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Bcrypt hash бэлэн байхгүй бол кодын үндсэн хавтсаас `npm.cmd --prefix backend ci` ажиллуулна. Доорх PowerShell командыг ашиглан шинэ админы нууц үгээ нууцалж оруулаад hash-ийг clipboard-д авна.

```powershell
$renderAdminPassword = Read-Host 'Render админы нууц үг' -AsSecureString
$renderAdminPlain = [System.Net.NetworkCredential]::new('', $renderAdminPassword).Password
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($renderAdminPlain)) |
  node -e "const input = require('node:fs').readFileSync(0, 'ascii').trim(); const password = Buffer.from(input, 'base64').toString('utf8'); if (password.length < 12 || Buffer.byteLength(password) > 72) process.exit(1); process.stdout.write(require('./backend/node_modules/bcryptjs').hashSync(password, 12));" |
  Set-Clipboard
Remove-Variable renderAdminPassword, renderAdminPlain
```

## Өгөгдлийн сан

Render Dashboard-д тусдаа Database үүсгэх шаардлагагүй. Сайт асаахад код SQLite сан, хүснэгтүүд болон анхны каталогийг үүсгэнэ. Компьютер дээрх ажиллаж буй SQLite файлыг GitHub эсвэл Render рүү хуулалгүй локалд хадгална.

Render Free унтах, дахин асах, deploy хийхэд SQLite-д шинээр орсон захиалга, нөөцийн өөрчлөлт, админд оруулсан зураг арилна. Энэ тохиргоо туршилтын өгөгдөлд зориулагдсан. Удаан хадгалах шаардлагатай бол SQLite-д байнгын диск бүхий төлөвлөгөө эсвэл тусдаа өгөгдлийн сангийн шилжилт хэрэгтэй. [Render Free хадгалалтын нөхцөл](https://render.com/docs/free#local-files-lost-on-redeploy)

## Webhook URL

Одоохондоо Wire Dashboard-ийн **Webhook** хэсгийг идэвхжүүлэхгүй. Ирээдүйд ашиглах зам нь `https://<Render-ээс-олгосон-домэйн>/api/webhooks/wire`. Жишээлбэл Dashboard дээр `https://mon-taksatsi.onrender.com` гэж гарвал `https://mon-taksatsi.onrender.com/api/webhooks/wire` болно. `PAYMENTS_ENABLED=0` үед webhook нь `404` буцаана. [Wire Webhooks](https://docs.wire.mn/en/docs/guides/webhooks)

## GitHub-д бэлтгэх

Render нь локал файлыг GitHub-ээс унших боломжгүй учраас шинэ код `develop` салбарт commit болон push хийгдсэн байх ёстой. Дараахыг төслийн үндсэн хавтаснаас ажиллуулж, commit хийхийн өмнө файлын жагсаалтыг шалгана.

```powershell
git add -- .gitignore .node-version render.yaml package.json package-lock.json README.md DEPLOYMENT.md backend deploy docs src ':(exclude)src/scss/main.backup.scss'
git diff --cached --stat
git status --short
git commit -m "Prepare store for Render Free"
git push origin develop
```

Render асаад `/api/health` нь 200, `/api/payment-options` нь `wireQpay: false` буцааж байгаа эсэхийг шалгана. Сайтын үндсэн хаягт каталог, сагс, туршилтын захиалга болон админ нэвтрэлтийг шалгана.
