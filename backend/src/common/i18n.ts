export const LOCALES = ['uz', 'uz-Cyrl', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];
export type Localized = Record<Locale, string>;

export function parseLocale(header: string | undefined): Locale {
  if (!header) return 'uz';
  const first = header.split(',')[0].trim().toLowerCase();
  if (first.startsWith('ru')) return 'ru';
  if (first.startsWith('uz-cyrl') || first === 'uz_cyrl') return 'uz-Cyrl';
  return 'uz';
}

const messages = {
  AUTH_REQUIRED: { uz: 'Tizimga kirish kerak', 'uz-Cyrl': 'Тизимга кириш керак', ru: 'Нужно войти в систему' },
  TOKEN_INVALID: { uz: "Kirish tokeni yaroqsiz. Qayta kiring", 'uz-Cyrl': 'Кириш токени яроқсиз. Қайта киринг', ru: 'Недействительный токен. Войдите заново' },
  TOKEN_EXPIRED: { uz: 'Kirish tokeni muddati tugagan', 'uz-Cyrl': 'Кириш токени муддати тугаган', ru: 'Срок действия токена истёк' },
  GOOGLE_TOKEN_INVALID: {
    uz: "Google orqali kirish tasdiqlanmadi. Qayta urinib ko'ring",
    'uz-Cyrl': 'Google орқали кириш тасдиқланмади. Қайта уриниб кўринг',
    ru: 'Вход через Google не подтверждён. Попробуйте ещё раз',
  },
  CREDENTIALS_INVALID: { uz: "Email yoki parol noto'g'ri", 'uz-Cyrl': 'Email ёки пароль нотўғри', ru: 'Неверный email или пароль' },
  USER_BLOCKED: { uz: 'Hisobingiz bloklangan', 'uz-Cyrl': 'Ҳисобингиз блокланган', ru: 'Ваш аккаунт заблокирован' },
  FORBIDDEN: { uz: "Bu amalga ruxsat yo'q", 'uz-Cyrl': 'Бу амалга рухсат йўқ', ru: 'Нет доступа к этому действию' },
  ONBOARDING_REQUIRED: {
    uz: 'Avval hisob turini tanlang: tadbirkor yoki yuridik shaxs',
    'uz-Cyrl': 'Аввал ҳисоб турини танланг: тадбиркор ёки юридик шахс',
    ru: 'Сначала выберите тип аккаунта: предприниматель или юридическое лицо',
  },
  ALREADY_ONBOARDED: { uz: 'Hisob turi allaqachon tanlangan', 'uz-Cyrl': 'Ҳисоб тури аллақачон танланган', ru: 'Тип аккаунта уже выбран' },
  ORGANIZATION_REQUIRED: {
    uz: "Yuridik shaxs uchun tashkilot nomi va STIR kerak",
    'uz-Cyrl': 'Юридик шахс учун ташкилот номи ва СТИР керак',
    ru: 'Для юридического лица нужны название организации и ИНН',
  },
  STIR_INVALID: { uz: "STIR 9 ta raqamdan iborat bo'lishi kerak", 'uz-Cyrl': 'СТИР 9 та рақамдан иборат бўлиши керак', ru: 'ИНН должен состоять из 9 цифр' },
  STIR_TAKEN: {
    uz: "Bu STIR bilan tashkilot allaqachon ro'yxatdan o'tgan",
    'uz-Cyrl': 'Бу СТИР билан ташкилот аллақачон рўйхатдан ўтган',
    ru: 'Организация с таким ИНН уже зарегистрирована',
  },
  USE_ADMIN_PANEL: {
    uz: 'Bu hisob administratorga tegishli. Admin panel orqali kiring',
    'uz-Cyrl': 'Бу ҳисоб администраторга тегишли. Админ панел орқали киринг',
    ru: 'Это аккаунт администратора. Войдите через админ-панель',
  },
  MONOPOLY_STATUS_UNCHANGED: {
    uz: 'Tashkilot allaqachon shu holatda',
    'uz-Cyrl': 'Ташкилот аллақачон шу ҳолатда',
    ru: 'Организация уже в этом статусе',
  },
  ACCOUNT_CONFLICT: {
    uz: "Bu email boshqa Google hisobiga bog'langan. Avvalgi Google hisobingiz bilan kiring",
    'uz-Cyrl': 'Бу email бошқа Google ҳисобига боғланган. Аввалги Google ҳисобингиз билан киринг',
    ru: 'Этот email привязан к другому аккаунту Google. Войдите прежним аккаунтом Google',
  },
  USER_NOT_FOUND: { uz: 'Foydalanuvchi topilmadi', 'uz-Cyrl': 'Фойдаланувчи топилмади', ru: 'Пользователь не найден' },
  ORGANIZATION_NOT_FOUND: { uz: 'Tashkilot topilmadi', 'uz-Cyrl': 'Ташкилот топилмади', ru: 'Организация не найдена' },
  PRODUCT_NOT_FOUND: { uz: 'Mahsulot topilmadi', 'uz-Cyrl': 'Маҳсулот топилмади', ru: 'Товар не найден' },
  MONITORED_PRODUCT_NOT_FOUND: { uz: 'Kuzatuvdagi mahsulot topilmadi', 'uz-Cyrl': 'Кузатувдаги маҳсулот топилмади', ru: 'Товар в мониторинге не найден' },
  MONOPOLIST_NOT_FOUND: { uz: 'Monopolist topilmadi', 'uz-Cyrl': 'Монополист топилмади', ru: 'Монополист не найден' },
  COST_NOT_FOUND: { uz: 'Xarajat topilmadi', 'uz-Cyrl': 'Харажат топилмади', ru: 'Расход не найден' },
  JOB_NOT_FOUND: { uz: 'Vazifa topilmadi', 'uz-Cyrl': 'Вазифа топилмади', ru: 'Задача не найдена' },
  VALIDATION_ERROR: {
    uz: "Kiritilgan ma'lumot noto'g'ri",
    'uz-Cyrl': 'Киритилган маълумот нотўғри',
    ru: 'Неверные данные',
  },
  RATES_TOO_HIGH: {
    uz: "Soliq, komissiya va marja yig'indisi 100% dan kam bo'lishi kerak",
    'uz-Cyrl': 'Солиқ, комиссия ва маржа йиғиндиси 100% дан кам бўлиши керак',
    ru: 'Сумма налога, комиссии и маржи должна быть меньше 100%',
  },
  RATE_LIMITED: {
    uz: "Juda ko'p so'rov. Birozdan keyin urinib ko'ring",
    'uz-Cyrl': 'Жуда кўп сўров. Бироздан кейин уриниб кўринг',
    ru: 'Слишком много запросов. Попробуйте чуть позже',
  },
  AI_UNAVAILABLE: {
    uz: "AI xizmati hozir javob bermayapti. Qayta urinib ko'ring",
    'uz-Cyrl': 'AI хизмати ҳозир жавоб бермаяпти. Қайта уриниб кўринг',
    ru: 'AI-сервис сейчас не отвечает. Попробуйте ещё раз',
  },
  MARKET_NOT_READY: {
    uz: 'Avval xarajatlarni kiritib, tasdiqlang',
    'uz-Cyrl': 'Аввал харажатларни киритиб, тасдиқланг',
    ru: 'Сначала введите и подтвердите расходы',
  },
  FILE_REQUIRED: { uz: 'Fayl yuborilmadi', 'uz-Cyrl': 'Файл юборилмади', ru: 'Файл не отправлен' },
  FILE_TYPE_NOT_ALLOWED: {
    uz: 'Faqat xlsx, csv, pdf, jpg yoki png fayl yuklash mumkin',
    'uz-Cyrl': 'Фақат xlsx, csv, pdf, jpg ёки png файл юклаш мумкин',
    ru: 'Можно загрузить только xlsx, csv, pdf, jpg или png',
  },
  FILE_TOO_LARGE: {
    uz: 'Fayl hajmi 10 MB dan oshmasligi kerak',
    'uz-Cyrl': 'Файл ҳажми 10 МБ дан ошмаслиги керак',
    ru: 'Размер файла не должен превышать 10 МБ',
  },
  NOT_FOUND: { uz: 'Topilmadi', 'uz-Cyrl': 'Топилмади', ru: 'Не найдено' },
  INTERNAL_ERROR: { uz: 'Server xatosi', 'uz-Cyrl': 'Сервер хатоси', ru: 'Ошибка сервера' },

  // Calculation / report warnings
  NO_COSTS: {
    uz: 'Hali birorta xarajat tasdiqlanmagan',
    'uz-Cyrl': 'Ҳали бирорта харажат тасдиқланмаган',
    ru: 'Пока не подтверждён ни один расход',
  },
  NO_LABOR_COST: {
    uz: "O'z mehnatingiz narxi kiritilmagan",
    'uz-Cyrl': 'Ўз меҳнатингиз нархи киритилмаган',
    ru: 'Не учтена стоимость вашего труда',
  },
  NO_LOGISTICS_COST: {
    uz: 'Logistika (yetkazib berish) xarajati kiritilmagan',
    'uz-Cyrl': 'Логистика (етказиб бериш) харажати киритилмаган',
    ru: 'Не учтены расходы на логистику (доставку)',
  },
  NO_MONTHLY_VOLUME: {
    uz: "Oylik hajm kiritilmagan, doimiy xarajatlar donaga bo'linmadi",
    'uz-Cyrl': 'Ойлик ҳажм киритилмаган, доимий харажатлар донага бўлинмади',
    ru: 'Не указан месячный объём, постоянные расходы не распределены на единицу',
  },
  PRICE_BELOW_COST: {
    uz: 'Bu narxda zararga ishlaysiz',
    'uz-Cyrl': 'Бу нархда зарарга ишлайсиз',
    ru: 'При такой цене вы работаете в убыток',
  },
  COST_ABOVE_MARKET: {
    uz: "Tannarxingiz bozordagi o'rtacha narxdan yuqori",
    'uz-Cyrl': 'Таннархингиз бозордаги ўртача нархдан юқори',
    ru: 'Ваша себестоимость выше средней рыночной цены',
  },
  MARKET_INSUFFICIENT: {
    uz: "Bu mahsulot bo'yicha yetarli bozor narxi topilmadi",
    'uz-Cyrl': 'Бу маҳсулот бўйича етарли бозор нархи топилмади',
    ru: 'По этому товару не найдено достаточно рыночных цен',
  },

  // Labels
  SCENARIO_CHEAP: { uz: 'Arzon', 'uz-Cyrl': 'Арзон', ru: 'Дешевле' },
  SCENARIO_RECOMMENDED: { uz: 'Tavsiya', 'uz-Cyrl': 'Тавсия', ru: 'Рекомендуем' },
  SCENARIO_MARKET: { uz: "Bozor o'rtachasi", 'uz-Cyrl': 'Бозор ўртачаси', ru: 'Средняя по рынку' },
  SCENARIO_PREMIUM: { uz: 'Premium', 'uz-Cyrl': 'Премиум', ru: 'Премиум' },
  YOU: { uz: 'Siz', 'uz-Cyrl': 'Сиз', ru: 'Вы' },
  UNIT_DEFAULT: { uz: 'dona', 'uz-Cyrl': 'дона', ru: 'шт.' },
  CAT_material: { uz: 'Xomashyo', 'uz-Cyrl': 'Хомашё', ru: 'Сырьё' },
  CAT_packaging: { uz: 'Qadoq', 'uz-Cyrl': 'Қадоқ', ru: 'Упаковка' },
  CAT_labor: { uz: 'Mehnat', 'uz-Cyrl': 'Меҳнат', ru: 'Труд' },
  CAT_logistics: { uz: 'Logistika', 'uz-Cyrl': 'Логистика', ru: 'Логистика' },
  CAT_rent: { uz: 'Ijara', 'uz-Cyrl': 'Ижара', ru: 'Аренда' },
  CAT_utilities: { uz: 'Kommunal', 'uz-Cyrl': 'Коммунал', ru: 'Коммунальные' },
  CAT_marketing: { uz: 'Reklama', 'uz-Cyrl': 'Реклама', ru: 'Реклама' },
  CAT_equipment: { uz: 'Uskunalar', 'uz-Cyrl': 'Ускуналар', ru: 'Оборудование' },
  CAT_tax: { uz: 'Soliq', 'uz-Cyrl': 'Солиқ', ru: 'Налоги' },
  CAT_commission: { uz: 'Komissiya', 'uz-Cyrl': 'Комиссия', ru: 'Комиссии' },
  CAT_other: { uz: 'Boshqa', 'uz-Cyrl': 'Бошқа', ru: 'Прочее' },

  // Job steps
  STEP_QUEUED: { uz: 'Navbatda', 'uz-Cyrl': 'Навбатда', ru: 'В очереди' },
  STEP_SEARCHING: {
    uz: 'Manbalardan narxlar qidirilmoqda',
    'uz-Cyrl': 'Манбалардан нархлар қидирилмоқда',
    ru: 'Ищем цены в источниках',
  },
  STEP_EXTRACTING: {
    uz: "E'lonlardan narxlar ajratilmoqda",
    'uz-Cyrl': 'Эълонлардан нархлар ажратилмоқда',
    ru: 'Извлекаем цены из объявлений',
  },
  STEP_MATCHING: {
    uz: 'Narxlar solishtirilmoqda',
    'uz-Cyrl': 'Нархлар солиштирилмоқда',
    ru: 'Сравниваем цены',
  },
  STEP_DONE: { uz: 'Tayyor', 'uz-Cyrl': 'Тайёр', ru: 'Готово' },
  STEP_READING_FILE: { uz: "Fayl o'qilmoqda", 'uz-Cyrl': 'Файл ўқилмоқда', ru: 'Читаем файл' },

  GREETING: {
    uz: 'Assalomu alaykum! Men SmartPrice AI man. Qaysi mahsulot narxini hisoblaymiz?',
    'uz-Cyrl': 'Ассалому алайкум! Мен SmartPrice AI ман. Қайси маҳсулот нархини ҳисоблаймиз?',
    ru: 'Здравствуйте! Я SmartPrice AI. Цену какого товара посчитаем?',
  },
} satisfies Record<string, Localized>;

export type MessageKey = keyof typeof messages;

export function t(key: MessageKey, locale: Locale): string {
  return messages[key][locale];
}

export function hasMessage(key: string): key is MessageKey {
  return key in messages;
}
