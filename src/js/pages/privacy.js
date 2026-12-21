export function PrivacyPage() {
  return `
    <section class="store-policy" aria-labelledby="store-policy-title">
      <header class="store-policy-header">
        <div>
          <h1 id="store-policy-title">Мэдээллийн хамгаалалт</h1>
          <p>Захиалга өгөхөд ямар мэдээлэл ашигладаг, төлөвөө хэрхэн шалгахыг эндээс харна уу.</p>
        </div>
        <span class="store-policy-emblem" aria-hidden="true"><i class="fa-solid fa-user-shield"></i></span>
      </header>

      <div class="store-policy-topics">
        <section>
          <i class="fa-solid fa-lock" aria-hidden="true"></i>
          <h2>Захиалгын мэдээлэл</h2>
          <p>Захиалгыг хүлээн авч, тантай холбогдоход нэр, утас, имэйл ашиглана. Хүргүүлэхээр сонгосон үед хүргэлтийн хаяг авна.</p>
          <p>Захиалга өгсний дараа имэйл мэдэгдэл илгээгдэх боломжтой.</p>
        </section>
        <section>
          <i class="fa-solid fa-clipboard-list" aria-hidden="true"></i>
          <h2>Захиалгын төлөв</h2>
          <p>Захиалгын дугаар болон бүртгүүлсэн утсаар төлөвөө шалгана. Баталгаажуулсан захиалгыг дахин харах боломжийг тухайн браузерт хадгалдаг.</p>
          <p>Нийтийн төхөөрөмж ашигласан бол сайтын өгөгдлийг цэвэрлээрэй.</p>
        </section>
        <section>
          <i class="fa-solid fa-truck" aria-hidden="true"></i>
          <h2>Хүргэлт, цуцлалт, төлбөр</h2>
          <p>Захиалахдаа хүргүүлэх эсвэл очиж авах хэлбэрийг сонгоно. Хүргэлтийн үнэ, хугацаа болон очиж авах цагийг дэлгүүрээс тодруулна уу.</p>
          <p>Шинэ, төлөгдөөгүй захиалгыг «Миний захиалгууд» хэсгээс цуцалж болно. Баталгаажсан захиалга, төлбөр болон буцаалтын талаар дэлгүүртэй холбогдоно уу.</p>
        </section>
      </div>

      <div class="store-policy-actions">
        <a class="store-primary-link" href="#/about">Холбоо барих <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
        <a href="#/orders">Миний захиалгууд</a>
      </div>
    </section>
  `;
}

