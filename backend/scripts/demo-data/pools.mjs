/**
 * Static fake-data pools. Everything here is invented: names are common given
 * names + family names combined at random, store/brand names are made up, bank
 * account numbers are random digit strings, phone numbers are random.
 */

/** [id, code, nameAr, nameEn, nameRu, phoneCode, currency, rate(local per USD), timezone, utcOffsetH, orderWeight, fees{del,rto,cc}, margin{merchantProfit,systemFee,autoUplift}] */
export const COUNTRIES = [
  { id: 1, code: 'SA', ar: 'المملكة العربية السعودية', en: 'Saudi Arabia', ru: 'Саудовская Аравия', phone: '966', cur: 'SAR', rate: 3.75, tz: 'Asia/Riyadh', off: 3, w: 52, fees: { del: 25, rto: 12, cc: 10 }, margin: [20, 8, 12], nat: 9, mobile: ['50', '53', '54', '55', '56', '58', '59'] },
  { id: 2, code: 'AE', ar: 'الإمارات العربية المتحدة', en: 'United Arab Emirates', ru: 'ОАЭ', phone: '971', cur: 'AED', rate: 3.6725, tz: 'Asia/Dubai', off: 4, w: 20, fees: { del: 20, rto: 10, cc: 8 }, margin: [18, 7, 10], nat: 9, mobile: ['50', '52', '54', '55', '56', '58'] },
  { id: 3, code: 'KW', ar: 'الكويت', en: 'Kuwait', ru: 'Кувейт', phone: '965', cur: 'KWD', rate: 0.307, tz: 'Asia/Kuwait', off: 3, w: 9, fees: { del: 2.5, rto: 1.5, cc: 1.2 }, margin: [2.5, 1, 1.5], nat: 8, mobile: ['5', '6', '9'] },
  { id: 4, code: 'BH', ar: 'البحرين', en: 'Bahrain', ru: 'Бахрейн', phone: '973', cur: 'BHD', rate: 0.376, tz: 'Asia/Bahrain', off: 3, w: 4, fees: { del: 2, rto: 1, cc: 0.8 }, margin: [2, 0.8, 1.2], nat: 8, mobile: ['3'] },
  { id: 5, code: 'QA', ar: 'قطر', en: 'Qatar', ru: 'Катар', phone: '974', cur: 'QAR', rate: 3.64, tz: 'Asia/Qatar', off: 3, w: 8, fees: { del: 22, rto: 12, cc: 9 }, margin: [18, 7, 10], nat: 8, mobile: ['3', '5', '6', '7'] },
  { id: 6, code: 'OM', ar: 'عُمان', en: 'Oman', ru: 'Оман', phone: '968', cur: 'OMR', rate: 0.385, tz: 'Asia/Muscat', off: 4, w: 0, fees: { del: 2.2, rto: 1.2, cc: 1 }, margin: [2, 0.8, 1.2], nat: 8, mobile: ['9'] },
  { id: 7, code: 'EG', ar: 'مصر', en: 'Egypt', ru: 'Египет', phone: '20', cur: 'EGP', rate: 48.6, tz: 'Africa/Cairo', off: 2, w: 7, fees: { del: 55, rto: 30, cc: 25 }, margin: [60, 25, 35], nat: 10, mobile: ['10', '11', '12', '15'] },
  { id: 8, code: 'JO', ar: 'الأردن', en: 'Jordan', ru: 'Иордания', phone: '962', cur: 'JOD', rate: 0.709, tz: 'Asia/Amman', off: 3, w: 0, fees: { del: 2.5, rto: 1.3, cc: 1 }, margin: [2.5, 1, 1.5], nat: 9, mobile: ['77', '78', '79'] },
  { id: 9, code: 'IQ', ar: 'العراق', en: 'Iraq', ru: 'Ирак', phone: '964', cur: 'IQD', rate: 1310, tz: 'Asia/Baghdad', off: 3, w: 0, fees: { del: 5000, rto: 2500, cc: 2000 }, margin: [6000, 2500, 3500], nat: 10, mobile: ['770', '771', '780'] },
];

/** Cities/areas for countries the repo's geo seed (019) does not cover: SA, BH, QA come from it. */
export const EXTRA_GEO = {
  2: [
    ['Dubai', 'دبي', 30, ['Deira', 'Al Barsha', 'Jumeirah', 'Business Bay', 'Dubai Marina', 'Al Qusais'], ['ديرة', 'البرشاء', 'جميرا', 'الخليج التجاري', 'دبي مارينا', 'القصيص']],
    ['Abu Dhabi', 'أبوظبي', 22, ['Khalidiyah', 'Mussafah', 'Al Reem Island', 'Mohammed Bin Zayed City'], ['الخالدية', 'مصفح', 'جزيرة الريم', 'مدينة محمد بن زايد']],
    ['Sharjah', 'الشارقة', 20, ['Al Nahda', 'Al Majaz', 'Muwaileh', 'Al Taawun'], ['النهدة', 'المجاز', 'مويلح', 'التعاون']],
    ['Ajman', 'عجمان', 8, ['Al Nuaimiya', 'Al Rashidiya', 'Al Jurf'], ['النعيمية', 'الراشدية', 'الجرف']],
    ['Al Ain', 'العين', 8, ['Al Jimi', 'Al Mutawaa', 'Zakher'], ['الجيمي', 'المطوع', 'زاخر']],
    ['Ras Al Khaimah', 'رأس الخيمة', 5, ['Al Nakheel', 'Al Hamra', 'Julfar'], ['النخيل', 'الحمرا', 'جلفار']],
  ],
  3: [
    ['Kuwait City', 'مدينة الكويت', 15, ['Sharq', 'Dasman', 'Qibla'], ['شرق', 'دسمان', 'القبلة']],
    ['Hawalli', 'حولي', 22, ['Salmiya', 'Jabriya', 'Rumaithiya'], ['السالمية', 'الجابرية', 'الرميثية']],
    ['Farwaniya', 'الفروانية', 20, ['Khaitan', 'Jleeb Al-Shuyoukh', 'Ardiya'], ['خيطان', 'جليب الشيوخ', 'العارضية']],
    ['Ahmadi', 'الأحمدي', 18, ['Fahaheel', 'Mangaf', 'Abu Halifa'], ['الفحيحيل', 'المنقف', 'أبو حليفة']],
    ['Jahra', 'الجهراء', 12, ['Saad Al Abdullah', 'Naeem'], ['سعد العبدالله', 'النعيم']],
  ],
  4: [
    ['Manama', 'المنامة', 24, ['Juffair', 'Seef', 'Adliya', 'Hoora'], ['الجفير', 'السيف', 'العدلية', 'الحورة']],
    ['Riffa', 'الرفاع', 18, ['East Riffa', 'West Riffa', 'Hajiyat'], ['الرفاع الشرقي', 'الرفاع الغربي', 'الحجيات']],
    ['Muharraq', 'المحرق', 15, ['Busaiteen', 'Hidd', 'Arad'], ['البسيتين', 'الحد', 'عراد']],
    ['Hamad Town', 'مدينة حمد', 10, ['Round 3', 'Round 7'], ['دوار ٣', 'دوار ٧']],
    ['Isa Town', 'مدينة عيسى', 8, ['Block 8', 'Block 9'], ['مجمع ٨', 'مجمع ٩']],
  ],
  5: [
    ['Doha', 'الدوحة', 30, ['West Bay', 'Al Sadd', 'The Pearl', 'Al Waab', 'Bin Mahmoud'], ['الخليج الغربي', 'السد', 'اللؤلؤة', 'الوعب', 'بن محمود']],
    ['Al Rayyan', 'الريان', 22, ['Muaither', 'Al Gharrafa', 'Umm Al Seneem'], ['معيذر', 'الغرافة', 'أم السنيم']],
    ['Al Wakrah', 'الوكرة', 12, ['Al Wukair', 'Mesaieed'], ['الوكير', 'مسيعيد']],
    ['Umm Salal', 'أم صلال', 8, ['Umm Salal Mohammed', 'Al Kharaitiyat'], ['أم صلال محمد', 'الخريطيات']],
    ['Al Khor', 'الخور', 6, ['Al Khor City', 'Al Thakhira'], ['مدينة الخور', 'الذخيرة']],
  ],
  7: [
    ['Cairo', 'القاهرة', 32, ['Nasr City', 'Maadi', 'Heliopolis', 'Shubra', 'New Cairo'], ['مدينة نصر', 'المعادي', 'مصر الجديدة', 'شبرا', 'القاهرة الجديدة']],
    ['Giza', 'الجيزة', 22, ['Dokki', 'Haram', 'Faisal', '6th of October'], ['الدقي', 'الهرم', 'فيصل', 'السادس من أكتوبر']],
    ['Alexandria', 'الإسكندرية', 18, ['Smouha', 'Sidi Gaber', 'Montaza'], ['سموحة', 'سيدي جابر', 'المنتزه']],
    ['Mansoura', 'المنصورة', 7, ['Toriel', 'El Gomhoreya'], ['توريل', 'الجمهورية']],
    ['Tanta', 'طنطا', 6, ['El Gharbia', 'Sigar'], ['الغربية', 'السيجر']],
    ['Asyut', 'أسيوط', 5, ['Al Walidiyah', 'Nagaa Al Arab'], ['الوليدية', 'نجع العرب']],
  ],
};

/** Weights for the big cities in the repo's SA/BH/QA geo seed (matched case-insensitively on name_en). */
export const CITY_WEIGHT_HINTS = [
  [/^riyadh$/i, 24], [/^jeddah$/i, 17], [/^dammam$/i, 8], [/^makkah$/i, 7], [/^medina$/i, 6], [/^al khobar$/i, 5],
  [/^taif$/i, 3], [/^abha$/i, 2.5], [/^buraydah$/i, 2.5], [/^tabuk$/i, 2], [/^al jubail$/i, 2], [/^hail$/i, 2],
  [/^al hofuf$/i, 2], [/^khamis mushait$/i, 2], [/^yanbu$/i, 1.5], [/^najran$/i, 1.5], [/^jazan$/i, 1.5], [/^al qatif$/i, 1.5], [/^al-kharj$/i, 1.5],
];

export const STREETS = [
  'King Fahd Road', 'Prince Sultan Street', 'Al Olaya Street', 'Tahlia Street', 'King Abdullah Road', 'Al Malaz Street',
  'Othman bin Affan Road', 'Sheikh Zayed Road', 'Al Wasl Road', 'Corniche Road', 'Airport Road', 'Al Khaleej Street',
  'Prince Mohammed bin Abdulaziz Street', 'Al Nahda Street', 'University Road', 'Salah Salem Street', 'Al Hegaz Street',
];
export const DELIVERY_NOTES = [
  'Call before delivery', 'Leave with the security guard', 'Deliver after 6 PM', 'Friday delivery only',
  'Gate code 4421', 'Please call, the building is hard to find', 'Second floor, apartment 4', 'WhatsApp me the courier location',
];

/** [en, ar] pairs. */
export const GULF_MALE = [['Abdullah', 'عبدالله'], ['Mohammed', 'محمد'], ['Ahmed', 'أحمد'], ['Khalid', 'خالد'], ['Fahad', 'فهد'], ['Faisal', 'فيصل'], ['Saud', 'سعود'], ['Nasser', 'ناصر'], ['Turki', 'تركي'], ['Sultan', 'سلطان'], ['Bandar', 'بندر'], ['Omar', 'عمر'], ['Yousef', 'يوسف'], ['Majed', 'ماجد'], ['Saeed', 'سعيد'], ['Hamad', 'حمد'], ['Rashed', 'راشد'], ['Salman', 'سلمان'], ['Ali', 'علي'], ['Hassan', 'حسن'], ['Ibrahim', 'إبراهيم'], ['Mansour', 'منصور'], ['Waleed', 'وليد'], ['Talal', 'طلال'], ['Adel', 'عادل'], ['Mishal', 'مشعل'], ['Badr', 'بدر'], ['Ziyad', 'زياد']];
export const GULF_FEMALE = [['Noura', 'نورة'], ['Sara', 'سارة'], ['Lama', 'لمى'], ['Reem', 'ريم'], ['Hessa', 'حصة'], ['Maha', 'مها'], ['Aisha', 'عائشة'], ['Wafa', 'وفاء'], ['Munira', 'منيرة'], ['Fatimah', 'فاطمة'], ['Amal', 'أمل'], ['Layla', 'ليلى'], ['Ghada', 'غادة'], ['Hind', 'هند'], ['Dana', 'دانة'], ['Joud', 'جود'], ['Shaikha', 'شيخة'], ['Mariam', 'مريم'], ['Latifa', 'لطيفة'], ['Abeer', 'عبير'], ['Rana', 'رنا'], ['Dalal', 'دلال']];
export const GULF_LAST = [['Al-Otaibi', 'العتيبي'], ['Al-Qahtani', 'القحطاني'], ['Al-Harbi', 'الحربي'], ['Al-Zahrani', 'الزهراني'], ['Al-Dosari', 'الدوسري'], ['Al-Ghamdi', 'الغامدي'], ['Al-Shehri', 'الشهري'], ['Al-Mutairi', 'المطيري'], ['Al-Subaie', 'السبيعي'], ['Al-Anazi', 'العنزي'], ['Al-Malki', 'المالكي'], ['Al-Amri', 'العمري'], ['Al-Rashidi', 'الرشيدي'], ['Al-Qurashi', 'القرشي'], ['Al-Shammari', 'الشمري'], ['Al-Yami', 'اليامي'], ['Al-Balushi', 'البلوشي'], ['Al-Mansoori', 'المنصوري'], ['Al-Kuwari', 'الكواري'], ['Al-Hajri', 'الهاجري'], ['Al-Marri', 'المري'], ['Al-Khaldi', 'الخالدي']];
export const EG_MALE = [['Mahmoud', 'محمود'], ['Mostafa', 'مصطفى'], ['Karim', 'كريم'], ['Hossam', 'حسام'], ['Amr', 'عمرو'], ['Tarek', 'طارق'], ['Youssef', 'يوسف'], ['Mohamed', 'محمد'], ['Ahmed', 'أحمد'], ['Ali', 'علي'], ['Islam', 'إسلام'], ['Ramy', 'رامي']];
export const EG_FEMALE = [['Nour', 'نور'], ['Mona', 'منى'], ['Heba', 'هبة'], ['Dina', 'دينا'], ['Salma', 'سلمى'], ['Yasmin', 'ياسمين'], ['Rania', 'رانيا'], ['Nada', 'ندى'], ['Aya', 'آية'], ['Mai', 'مي']];
export const EG_LAST = [['Hassan', 'حسن'], ['Abdelrahman', 'عبدالرحمن'], ['Salem', 'سالم'], ['Fouad', 'فؤاد'], ['Mansour', 'منصور'], ['Ibrahim', 'إبراهيم'], ['Soliman', 'سليمان'], ['ElSayed', 'السيد'], ['Gamal', 'جمال'], ['Abdelaziz', 'عبدالعزيز'], ['Farouk', 'فاروق'], ['Shawky', 'شوقي']];

/** Merchant store names (invented). */
export const STORES = [
  'Zahra Gifts', 'Nova Gadgets', 'Desert Rose Beauty', 'Al Noor Electronics', 'Kids Planet Store', 'FitZone Arabia', 'HomeNest',
  'Gulf Trendz', 'Oasis Cart', 'PetPal Gulf', 'Bella Boutique', 'TechBay Store', 'Savvy Shopper', 'Falcon Deals',
];

export const BANKS = {
  SA: ['Al Rajhi Bank', 'Saudi National Bank', 'Riyad Bank', 'Banque Saudi Fransi'],
  AE: ['Emirates NBD', 'Abu Dhabi Commercial Bank', 'Mashreq Bank'],
  KW: ['Kuwait Finance House', 'National Bank of Kuwait'],
  QA: ['Qatar National Bank', 'Commercial Bank of Qatar'],
  EG: ['Commercial International Bank', 'Banque Misr'],
  BH: ['National Bank of Bahrain'],
};

/**
 * Catalog: [titleEn, titleAr, categoryId, costUsd, popularity, varieties?]
 * categoryId follows migration 003 (1 Electronics … 10 Pet Supplies).
 */
export const PRODUCTS = [
  ['Mini Portable Blender', 'خلاط محمول صغير', 3, 7.5, 9, ['Pink', 'White', 'Green']],
  ['Electric Lunch Box', 'علبة غداء كهربائية', 3, 9, 4],
  ['Smart Watch Series 7', 'ساعة ذكية الإصدار 7', 1, 14, 10, ['Black', 'Silver', 'Rose Gold']],
  ['Wireless Earbuds Pro', 'سماعات لاسلكية برو', 1, 9.5, 10, ['White', 'Black']],
  ['LED Strip Lights 5m', 'شريط إضاءة LED 5 متر', 1, 4.2, 7],
  ['Posture Corrector Belt', 'حزام تصحيح القوام', 9, 4.8, 6, ['M', 'L', 'XL']],
  ['Magnetic Phone Car Mount', 'حامل جوال مغناطيسي للسيارة', 8, 3.2, 6],
  ['Car Vacuum Cleaner', 'مكنسة سيارة محمولة', 8, 11, 5],
  ['Electric Neck Massager', 'مدلك رقبة كهربائي', 9, 12.5, 7],
  ['Hair Straightener Brush', 'فرشاة فرد الشعر', 4, 10, 8, ['Black', 'Pink']],
  ['Vitamin C Face Serum', 'سيروم فيتامين سي للوجه', 4, 3.8, 8],
  ['Rechargeable Hair Trimmer', 'ماكينة حلاقة قابلة للشحن', 4, 8.4, 6],
  ['Baby Bottle Warmer', 'سخان رضاعة', 5, 10.5, 3],
  ['Kids Drawing Tablet', 'لوح رسم للأطفال', 5, 5.9, 5, ['8.5 inch', '10 inch']],
  ['Yoga Mat Non-Slip', 'سجادة يوغا', 6, 6.5, 4, ['Purple', 'Blue', 'Black']],
  ['Resistance Bands Set', 'مجموعة أحزمة مقاومة', 6, 4.5, 4],
  ['Adjustable Dumbbell Pair', 'دمبل قابل للتعديل', 6, 18, 2],
  ['Desk Organizer Set', 'منظم مكتب', 7, 5.5, 3],
  ['Wireless Charging Pad', 'شاحن لاسلكي', 1, 4.9, 6],
  ['Smart Home Camera 1080p', 'كاميرا منزلية ذكية', 1, 13, 5],
  ['Portable Mini Fan', 'مروحة صغيرة محمولة', 3, 3.6, 5, ['White', 'Blue']],
  ['Electric Salt & Pepper Grinder', 'مطحنة ملح وفلفل كهربائية', 3, 6.2, 3],
  ['Silicone Kitchen Tool Set', 'طقم أدوات مطبخ سيليكون', 3, 7.2, 4],
  ['Pet Hair Remover Roller', 'فرشاة إزالة شعر الحيوانات', 10, 3.1, 3],
  ['Automatic Pet Feeder', 'موزع طعام آلي للحيوانات', 10, 21, 2],
  ['Dog Chew Toy Set', 'طقم ألعاب للكلاب', 10, 4.4, 2],
  ['Leather Wallet for Men', 'محفظة جلد رجالية', 2, 6.9, 5, ['Brown', 'Black']],
  ['Women Crossbody Bag', 'حقيبة نسائية كروس', 2, 11.5, 5, ['Beige', 'Black', 'Red']],
  ['Sports Running Shoes', 'حذاء رياضي للجري', 2, 16, 4, ['40', '41', '42', '43', '44']],
  ['Polarized Sunglasses', 'نظارة شمسية مستقطبة', 2, 5.4, 5],
  ['Digital Kitchen Scale', 'ميزان مطبخ رقمي', 3, 4.7, 3],
  ['Foot Spa Massager', 'جهاز مساج للقدمين', 9, 24, 2],
  ['Fitness Smart Band', 'سوار ذكي للياقة', 1, 8.9, 8, ['Black', 'Blue']],
  ['Waterproof Bluetooth Speaker', 'مكبر صوت بلوتوث مقاوم للماء', 1, 10.8, 7],
  ['Electric Kettle 1.8L', 'غلاية كهربائية', 3, 12.7, 3],
  ['Facial Cleansing Brush', 'فرشاة تنظيف الوجه', 4, 7.7, 5],
];

/** Merchant-owned (wholesale) products: [titleEn, titleAr, categoryId, costUsd, ownerIndexInWholesaleMerchants] */
export const WHOLESALE_PRODUCTS = [
  ['Premium Oud Perfume 50ml', 'عطر عود فاخر ٥٠ مل', 4, 9, 0],
  ['Arabic Coffee Set', 'طقم قهوة عربية', 3, 15, 0],
  ['Travel Prayer Mat', 'سجادة صلاة للسفر', 2, 3.5, 1],
  ['Classic Black Abaya', 'عباية سوداء كلاسيك', 2, 17, 1],
  ['Date Gift Box', 'علبة هدايا تمور', 3, 11, 2],
  ['Sidr Honey 500g', 'عسل سدر ٥٠٠ جم', 9, 14, 2],
];

export const CANCEL_REASON_WEIGHTS = [
  [55, 10], [57, 14], [58, 14], [59, 8], [60, 5], [61, 12], [62, 5], [65, 3], [66, 4], [67, 8], [69, 4], [71, 4], [72, 3], [73, 2], [77, 4],
];
