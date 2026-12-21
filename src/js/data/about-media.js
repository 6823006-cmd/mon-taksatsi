const nursery = name => `./images/nursery-album/${name}`;
const editorial = name => `./images/about-editorial/${name}.webp`;

export const companyPhotos = [
  [nursery("oin-nursery-seedlings.webp"), "Үржүүлгийн талбайн тарьц, суулгац", "Мод үржүүлэг"],
  [nursery("oin-greenhouse.webp"), "Мод үржүүлгийн хүлэмж", "Мод үржүүлэг"],
  [nursery("oin-ub-nursery.webp"), "Ойчдын 66 дахь үржүүлгийн талбай", "Үржүүлгийн талбай"],
  [nursery("oin-batsumber-nursery.webp"), "Батсүмбэрийн үржүүлгийн талбай", "Үржүүлгийн талбай"],
  [nursery("oin-fieldwork.png"), "Талбай дээр ажиллаж буй баг", "Хээрийн ажил"],
  [nursery("oin-aircraft.jpg"), "Агаарын хөлөг", "Байгууллагын танилцуулга"]
];

export const heroPhotos = {
  light: { full: editorial("terelj-mountain"), small: editorial("terelj-mountain-small"), width: 1600 },
  dark: { full: editorial("mongolia-forest"), small: editorial("mongolia-forest-small"), width: 1280 }
};
export const aboutPhotoCredits = [
  ["Горхи–Тэрэлжийн уулс", "Lennart M", "Mongolia-terelj.jpg", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"],
  ["Монгол орны ой", "Namuunbaigali.U", "Forest_of_Mongolia.jpg", "CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"],
  ["Тэрэлжийн шинэсний ой", "Felix Andrews", "Forest,_Terelj_National_Park.jpg", "CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/"],
  ["Үндэсний цэцэрлэгт хүрээлэн", "SunDawn", "National_Garden_Park_(Ulaanbaatar)_3.jpg", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"],
  ["Ойн сургалтын жишээ", "Nathaniel Nealley, USDA Forest Service", "Cross_Cut_Saw_Training_Ashley_NF_Nathaniel_Nealley_(51770325263).jpg", "АНУ-д нийтийн өмч"]
];
export const activities = [
  ["Мод үржүүлэг", "Мод, сөөгний тарьц, суулгац ургуулж, ойн модлог ургамлын үр бэлтгэн нөөц бүрдүүлдэг.", companyPhotos[0][0], companyPhotos[0][1], "үржүүлэг", "Үрийн нөөц"],
  ["Ойжуулалт, нөхөн сэргээлт", "Таримал ой байгуулж, ойг нөхөн сэргээх, сийрэгжүүлэх, арчлах ажлыг гүйцэтгэдэг.", companyPhotos[4][0], companyPhotos[4][1], "нөхөн сэргээлт", "Таримал ой"],
  ["Ойн судалгаа, зохион байгуулалт", "Ойн тооллого, хээрийн хэмжилт, нөөцийн үнэлгээ хийж, ойн менежментийн төлөвлөгөө боловсруулдаг.", companyPhotos[2][0], "Ойчдын 66 дахь үржүүлгийн талбайн агаарын зураг", "зохион байгуулалт", "Хээрийн хэмжилт"],
  ["Ойн хамгаалал", "Ойн хөнөөлт шавж, өвчнийг судалж, хамгаалах арга хэмжээг төлөвлөн хэрэгжүүлдэг.", editorial("terelj-forest"), "Тэрэлжийн шинэсний ой · Лавлах зураг", "хамгаалал", "Шавж, өвчний судалгаа"],
  ["Хотын ногоон байгууламж", "Ногоон байгууламжийн зураг төсөл боловсруулж, цэцэрлэгжүүлэлт, нөхөн тарилт, арчилгаа хийдэг.", editorial("national-garden"), "Улаанбаатарын Үндэсний цэцэрлэгт хүрээлэн · Лавлах зураг", "ногоон байгууламж", "Цэцэрлэгжүүлэлт"],
  ["Сургалт, зөвлөгөө", "Ойн салбарын мэргэжлийн сургалт зохион байгуулж, иргэд, аж ахуйн нэгжид зөвлөгөө өгдөг.", editorial("forest-training"), "Ойн ажлын сургалт · Лавлах зураг", "зөвлөгөө", "Мэргэжлийн сургалт"]
];

export const aboutStats = [
  ["Байгуулагдсан он", "2000", "он"],
  ["Нийт үржүүлгийн талбай", "3.8", "га"],
  ["Хүлэмжийн тоо", "16", "хүлэмж"],
  ["Жилийн шинэсний тарьц", "250,000–350,000", "ширхэг", "annual"],
  ["Жилийн навчит мод, сөөгний суулгац", "70,000–160,000", "ширхэг", "annual"]
];

export const projects = [
  ["2016–2018", "Булган, Сэлэнгэ аймгийн ойн санд ой зохион байгуулалт, хээрийн хэмжилт, судалгаа хийсэн."],
  ["2017–2024", "Булган аймаг болон Улаанбаатар хотод ой нөхөн сэргээж, голын эх хөндийг ойжуулан, хамгаалалтын ойн зурвас байгуулсан."],
  ["2023–2026", "Улаанбаатарын дөрвөн дүүргийн нийтийн эзэмшлийн талбайд цэцэрлэгжүүлэлт, нөхөн тарилт, арчилгаа хийсэн."]
];
