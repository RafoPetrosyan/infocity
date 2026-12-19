'use strict';

/**
 * Full fake-data seeder (users, places, events + everything attached to them).
 *
 * WORKS ON ANY DATABASE: it only talks to the connection sequelize-cli gives it,
 * which is built from config/config.js -> .env (DB_HOST, DB_NAME, ...). Run it
 * locally with your local .env, or on the server with the server .env — nothing
 * in this file is environment specific.
 *
 *   yarn seed:run -- src/seeders/20261218000000-create-full-fake-data.js
 *   # or: npx sequelize-cli db:seed --seed 20261218000000-create-full-fake-data.js
 *   # undo:
 *   npx sequelize-cli db:seed:undo --seed 20261218000000-create-full-fake-data.js
 *
 * What it creates (all linked together, all with images):
 *   users (+avatar) · places (+logo/cover/gallery, translations en/hy/ru, working
 *   times, sections, items with images & gallery) · events (+cover/gallery,
 *   translations, goings) · reviews (+images, replies, likes, emotions) ·
 *   entity_emotion_counts · user_follows
 *
 * Adaptive behaviour:
 *   - Reads cities / categories / sub-categories / emotions / event categories
 *     that already exist in the target DB and links to them (event categories are
 *     created if the DB has none). Missing optional data is skipped, not fatal.
 *   - Inspects each table's real columns first and silently drops fields the
 *     target schema doesn't have (local vs server migrations may differ), and
 *     skips tables that don't exist.
 *   - Everything runs in ONE transaction: it either fully succeeds or leaves the
 *     DB untouched.
 *   - Every row it creates is tagged (users: @infocity-seed.test emails, places:
 *     "seed-place-" slugs, events: "seed-event-" slugs) so `down` removes exactly
 *     the seeded data and nothing else. It never touches pre-existing rows.
 *
 * Images are absolute https URLs (picsum.photos for photos, i.pravatar.cc for
 * avatars). The API serves absolute URLs as-is (resolvePublicImageUrl), so no
 * Google Cloud Storage credentials or local /uploads files are needed.
 *
 * Tunables (env vars, all optional):
 *   SEED_USERS (default 30) · SEED_PLACES (default 120) · SEED_EVENTS (default 60)
 *   SEED_PASSWORD (default "password123", password of every seeded user)
 */

const bcrypt = require('bcryptjs');
const slugify = require('slugify');

const USER_EMAIL_DOMAIN = 'infocity-seed.test';
const PLACE_SLUG_PREFIX = 'seed-place-';
const EVENT_SLUG_PREFIX = 'seed-event-';

const intEnv = (name, def) => {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n >= 0 ? n : def;
};

/* ----------------------------------------------------------------------------
 * Content pools (en / hy / ru)
 * -------------------------------------------------------------------------- */

const PLACE_KINDS = [
  { en: 'Restaurant', hy: 'Ռեստորան', ru: 'Ресторан' },
  { en: 'Café', hy: 'Սրճարան', ru: 'Кафе' },
  { en: 'Coffee House', hy: 'Սրճատուն', ru: 'Кофейня' },
  { en: 'Bistro', hy: 'Բիստրո', ru: 'Бистро' },
  { en: 'Wine Bar', hy: 'Գինու բար', ru: 'Винный бар' },
  { en: 'Pub', hy: 'Փաբ', ru: 'Паб' },
  { en: 'Hotel', hy: 'Հյուրանոց', ru: 'Отель' },
  { en: 'Guest House', hy: 'Հյուրատուն', ru: 'Гостевой дом' },
  { en: 'Boutique', hy: 'Բուտիկ', ru: 'Бутик' },
  { en: 'Gallery', hy: 'Պատկերասրահ', ru: 'Галерея' },
  { en: 'Spa', hy: 'Սպա', ru: 'Спа' },
  { en: 'Bakery', hy: 'Հացատուն', ru: 'Пекарня' },
  { en: 'Lounge', hy: 'Լաունջ', ru: 'Лаундж' },
  { en: 'Club', hy: 'Ակումբ', ru: 'Клуб' },
];

const PROPER_NAMES = [
  { en: 'Ararat', hy: 'Արարատ', ru: 'Арарат' },
  { en: 'Sevan', hy: 'Սևան', ru: 'Севан' },
  { en: 'Masis', hy: 'Մասիս', ru: 'Масис' },
  { en: 'Aragats', hy: 'Արագած', ru: 'Арагац' },
  { en: 'Dilijan', hy: 'Դիլիջան', ru: 'Дилижан' },
  { en: 'Garni', hy: 'Գառնի', ru: 'Гарни' },
  { en: 'Noy', hy: 'Նոյ', ru: 'Ной' },
  { en: 'Tufenkian', hy: 'Թուֆենկյան', ru: 'Туфенкян' },
  { en: 'Kilikia', hy: 'Կիլիկիա', ru: 'Киликия' },
  { en: 'Zvartnots', hy: 'Զվարթնոց', ru: 'Звартноц' },
  { en: 'Lusine', hy: 'Լուսինե', ru: 'Люсине' },
  { en: 'Nairi', hy: 'Նաիրի', ru: 'Наири' },
  { en: 'Armenia', hy: 'Հայաստան', ru: 'Армения' },
  { en: 'Cascade', hy: 'Կասկադ', ru: 'Каскад' },
  { en: 'Vernissage', hy: 'Վերնիսաժ', ru: 'Вернисаж' },
  { en: 'Sunrise', hy: 'Արևածագ', ru: 'Рассвет' },
  { en: 'Old Town', hy: 'Հին քաղաք', ru: 'Старый город' },
  { en: 'Granat', hy: 'Նուռ', ru: 'Гранат' },
];

const PLACE_DESCRIPTIONS = [
  {
    en: 'A wonderful place with excellent service and a great atmosphere.',
    hy: 'Հիանալի վայր գերազանց սպասարկմամբ և հրաշալի մթնոլորտով։',
    ru: 'Прекрасное место с отличным обслуживанием и замечательной атмосферой.',
  },
  {
    en: 'Modern comfort meets traditional Armenian hospitality.',
    hy: 'Ժամանակակից հարմարավետություն և ավանդական հայկական հյուրընկալություն։',
    ru: 'Современный комфорт и традиционное армянское гостеприимство.',
  },
  {
    en: 'Your perfect destination for memorable moments with friends and family.',
    hy: 'Ձեր իդեալական վայրը անմոռանալի պահերի համար ընկերների և ընտանիքի հետ։',
    ru: 'Идеальное место для незабываемых моментов с друзьями и семьёй.',
  },
  {
    en: 'Quality, taste and attention to every detail since day one.',
    hy: 'Որակ, համ և ուշադրություն յուրաքանչյուր մանրուքի նկատմամբ։',
    ru: 'Качество, вкус и внимание к каждой детали с первого дня.',
  },
];

const PLACE_ABOUT = [
  {
    en: 'We are located in the heart of the city and welcome guests every day. Our team is dedicated to making every visit special, with carefully selected products and a cozy interior.',
    hy: 'Մենք գտնվում ենք քաղաքի սրտում և ամեն օր ընդունում ենք հյուրերի։ Մեր թիմը ջանք է թափում, որ յուրաքանչյուր այց լինի առանձնահատուկ։',
    ru: 'Мы находимся в самом сердце города и ждём гостей каждый день. Наша команда делает каждый визит особенным: тщательно подобранные продукты и уютный интерьер.',
  },
  {
    en: 'A family-run place with a story. Come for the atmosphere, stay for the people. Reservations are welcome for groups and special occasions.',
    hy: 'Ընտանեկան վայր՝ իր պատմությամբ։ Եկեք մթնոլորտի համար, մնացեք մարդկանց համար։ Խմբերի և հատուկ առիթների համար ընդունվում են ամրագրումներ։',
    ru: 'Семейное заведение со своей историей. Приходите за атмосферой, оставайтесь ради людей. Для групп и особых случаев принимаем бронирование.',
  },
];

const SECTION_TITLES = [
  { en: 'Starters', hy: 'Նախաճաշեր', ru: 'Закуски' },
  { en: 'Main Dishes', hy: 'Հիմնական ուտեստներ', ru: 'Основные блюда' },
  { en: 'Desserts', hy: 'Աղանդեր', ru: 'Десерты' },
  { en: 'Drinks', hy: 'Ըմպելիքներ', ru: 'Напитки' },
  { en: 'Specials', hy: 'Հատուկ առաջարկներ', ru: 'Специальные предложения' },
  { en: 'Services', hy: 'Ծառայություններ', ru: 'Услуги' },
];

const ITEM_TITLES = [
  { en: 'Khorovats Platter', hy: 'Խորոված ափսե', ru: 'Ассорти хоровац' },
  { en: 'Dolma', hy: 'Տոլմա', ru: 'Долма' },
  { en: 'Lahmajo', hy: 'Լահմաջո', ru: 'Лахмаджо' },
  { en: 'Ghapama', hy: 'Ղափամա', ru: 'Гапама' },
  { en: 'Greek Salad', hy: 'Հունական աղցան', ru: 'Греческий салат' },
  { en: 'Mushroom Soup', hy: 'Սնկով ապուր', ru: 'Грибной суп' },
  { en: 'Grilled Trout', hy: 'Գրիլած իշխան', ru: 'Форель на гриле' },
  { en: 'Beef Steak', hy: 'Տավարի սթեյք', ru: 'Стейк из говядины' },
  { en: 'Gata', hy: 'Գաթա', ru: 'Гата' },
  { en: 'Baklava', hy: 'Փախլավա', ru: 'Пахлава' },
  { en: 'Cheesecake', hy: 'Չիզքեյք', ru: 'Чизкейк' },
  { en: 'Espresso', hy: 'Էսպրեսո', ru: 'Эспрессо' },
  { en: 'Armenian Coffee', hy: 'Հայկական սուրճ', ru: 'Кофе по-армянски' },
  { en: 'Tan', hy: 'Թան', ru: 'Тан' },
  { en: 'Apricot Lemonade', hy: 'Ծիրանի լիմոնադ', ru: 'Абрикосовый лимонад' },
  {
    en: 'Red Wine (glass)',
    hy: 'Կարմիր գինի (բաժակ)',
    ru: 'Красное вино (бокал)',
  },
  { en: 'Massage 60 min', hy: 'Մերսում 60 րոպե', ru: 'Массаж 60 минут' },
  { en: 'Double Room', hy: 'Երկտեղանոց համար', ru: 'Двухместный номер' },
];

const ITEM_DESCRIPTIONS = [
  {
    en: 'Prepared fresh every day from local ingredients.',
    hy: 'Պատրաստվում է ամեն օր թարմ տեղական մթերքներից։',
    ru: 'Готовится каждый день из свежих местных продуктов.',
  },
  {
    en: 'A favourite among our regular guests.',
    hy: 'Մեր մշտական հյուրերի սիրելին։',
    ru: 'Любимое блюдо наших постоянных гостей.',
  },
  {
    en: 'Traditional recipe with a modern twist.',
    hy: 'Ավանդական բաղադրատոմս ժամանակակից մոտեցմամբ։',
    ru: 'Традиционный рецепт с современным акцентом.',
  },
];

const EVENT_CATEGORIES = [
  { slug: 'concert', en: 'Concert', hy: 'Համերգ', ru: 'Концерт' },
  { slug: 'festival', en: 'Festival', hy: 'Փառատոն', ru: 'Фестиваль' },
  { slug: 'workshop', en: 'Workshop', hy: 'Վարպետաց դաս', ru: 'Мастер-класс' },
  { slug: 'exhibition', en: 'Exhibition', hy: 'Ցուցահանդես', ru: 'Выставка' },
  {
    slug: 'food-and-drink',
    en: 'Food & Drink',
    hy: 'Սնունդ և խմիչք',
    ru: 'Еда и напитки',
  },
  { slug: 'party', en: 'Party', hy: 'Երեկույթ', ru: 'Вечеринка' },
];

const EVENT_NAMES = [
  { en: 'Jazz Night', hy: 'Ջազի երեկո', ru: 'Джазовый вечер' },
  { en: 'Wine Tasting', hy: 'Գինու համտես', ru: 'Дегустация вина' },
  { en: 'Stand-up Evening', hy: 'Սթենդափ երեկո', ru: 'Стендап-вечер' },
  {
    en: 'Pottery Workshop',
    hy: 'Խեցեգործության դաս',
    ru: 'Мастер-класс по керамике',
  },
  { en: 'Art Exhibition', hy: 'Արվեստի ցուցահանդես', ru: 'Выставка искусства' },
  {
    en: 'Street Food Festival',
    hy: 'Փողոցային սննդի փառատոն',
    ru: 'Фестиваль уличной еды',
  },
  {
    en: 'Open Air Concert',
    hy: 'Բացօթյա համերգ',
    ru: 'Концерт под открытым небом',
  },
  {
    en: 'Cooking Masterclass',
    hy: 'Խոհարարական վարպետաց դաս',
    ru: 'Кулинарный мастер-класс',
  },
  {
    en: 'Board Games Night',
    hy: 'Սեղանի խաղերի երեկո',
    ru: 'Вечер настольных игр',
  },
  { en: 'Live Music Session', hy: 'Կենդանի երաժշտություն', ru: 'Живая музыка' },
  { en: 'Photography Walk', hy: 'Լուսանկարչական զբոսանք', ru: 'Фотопрогулка' },
  {
    en: 'Book Club Meetup',
    hy: 'Գրքի ակումբի հանդիպում',
    ru: 'Встреча книжного клуба',
  },
];

const EVENT_DESCRIPTIONS = [
  {
    en: 'Join us for an unforgettable evening full of great atmosphere and people.',
    hy: 'Միացեք մեզ անմոռանալի երեկոյի՝ հիանալի մթնոլորտով և մարդկանցով։',
    ru: 'Присоединяйтесь к нам на незабываемый вечер с отличной атмосферой.',
  },
  {
    en: 'A must-attend event for everyone who loves good company and new experiences.',
    hy: 'Պարտադիր այցելության միջոցառում բոլոր նրանց համար, ովքեր սիրում են լավ ընկերակցություն։',
    ru: 'Событие, которое стоит посетить всем, кто любит хорошую компанию и новые впечатления.',
  },
];

const REVIEW_TEXTS = [
  'Amazing place! The atmosphere is wonderful and the staff are very friendly. Will definitely come back.',
  'Really enjoyed our time here. Great quality and fair prices.',
  'Nice and cozy, perfect for a quiet evening. Highly recommend.',
  'Good, but a bit crowded on weekends. Book in advance.',
  'One of the best spots in the city. Everything was perfect from start to finish.',
  'Decent experience overall. The service could be faster, but the food was great.',
  'Loved the interior and the music. A great place to meet friends.',
  'Բարձր մակարդակ, հիանալի սպասարկում և համեղ ուտեստներ։ Խորհուրդ եմ տալիս։',
  'Շատ հաճելի մթնոլորտ է, անպայման կգամ նորից։',
  'Лучшее место в городе! Очень вежливый персонал и приятная атмосфера.',
  'Отличное место, всё понравилось. Обязательно вернёмся ещё.',
  'Хорошо, но в выходные бывает многолюдно.',
];

const REPLY_TEXTS = [
  'Thank you so much for your kind words! We look forward to seeing you again.',
  'Thanks for the feedback — we are always working to get better!',
  'Շնորհակալություն արձագանքի համար, սպասում ենք Ձեզ նորից։',
  'Спасибо за отзыв! Будем рады видеть вас снова.',
];

const FIRST_NAMES = [
  'Anna',
  'Armen',
  'Narek',
  'Mariam',
  'Davit',
  'Lilit',
  'Hayk',
  'Elina',
  'Tigran',
  'Sona',
  'Gor',
  'Nare',
  'Arman',
  'Ani',
  'Levon',
  'Mane',
  'Vahe',
  'Ruzan',
  'Karen',
  'Lusine',
];
const LAST_NAMES = [
  'Petrosyan',
  'Grigoryan',
  'Hakobyan',
  'Sargsyan',
  'Avetisyan',
  'Harutyunyan',
  'Mkrtchyan',
  'Vardanyan',
  'Gevorgyan',
  'Khachatryan',
  'Melkonyan',
  'Danielyan',
];

/* ----------------------------------------------------------------------------
 * Small helpers
 * -------------------------------------------------------------------------- */

const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
const int = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const chance = (p) => Math.random() < p;
const LANGS = ['en', 'hy', 'ru'];

/** Pick `n` distinct random elements (n is clamped to arr.length). */
const pickMany = (arr, n) => {
  const copy = [...arr];
  const out = [];
  const count = Math.min(n, copy.length);
  for (let i = 0; i < count; i++) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  return out;
};

const daysFromNow = (days) => new Date(Date.now() + days * 86400000);
const pastDate = (maxDaysAgo) => daysFromNow(-int(0, maxDaysAgo));

// Deterministic-per-seed photos, so every entity gets its own image.
const photo = (seed, w, h) =>
  `https://picsum.photos/seed/${encodeURIComponent(seed)}/${w}/${h}`;
const avatar = (key) =>
  `https://i.pravatar.cc/300?u=${encodeURIComponent(key)}`;

const armeniaPoint = () => ({
  latitude: parseFloat((40.0 + Math.random() * 1.5).toFixed(8)),
  longitude: parseFloat((43.5 + Math.random() * 2.5).toFixed(8)),
});
// Yerevan-centred point, so seeded data clusters somewhere visible on a map.
const yerevanPoint = () => ({
  latitude: parseFloat((40.14 + Math.random() * 0.1).toFixed(8)),
  longitude: parseFloat((44.45 + Math.random() * 0.1).toFixed(8)),
});

/* ----------------------------------------------------------------------------
 * Schema-adaptive DB access
 * -------------------------------------------------------------------------- */

function createDb(queryInterface, Sequelize) {
  const sequelize = queryInterface.sequelize;
  const columnCache = new Map();

  // Column names of a table, or null when the table does not exist in this DB.
  const columnsOf = async (table) => {
    if (!columnCache.has(table)) {
      try {
        const desc = await queryInterface.describeTable(table);
        columnCache.set(table, new Set(Object.keys(desc)));
      } catch {
        columnCache.set(table, null);
      }
    }
    return columnCache.get(table);
  };

  // SELECT from a table, returning [] when the table doesn't exist. (Checked up
  // front: a failed query would abort the whole Postgres transaction.)
  const selectFrom = async (table, sql, transaction) => {
    if (!(await columnsOf(table))) return [];
    return sequelize.query(sql, {
      type: Sequelize.QueryTypes.SELECT,
      transaction,
    });
  };

  // Insert rows keeping only columns that exist in the target table. Returns the
  // RETURNING rows (id, plus slug when the table has it) in insertion order.
  const insert = async (table, rows, transaction) => {
    if (!rows.length) return [];
    const cols = await columnsOf(table);
    if (!cols) {
      console.warn(`  ! table "${table}" does not exist here - skipped`);
      return [];
    }
    const filtered = rows.map((row) => {
      const out = {};
      for (const key of Object.keys(row))
        if (cols.has(key)) out[key] = row[key];
      return out;
    });
    const returning = ['id', 'slug'].filter((c) => cols.has(c));
    const result = [];
    const CHUNK = 1000;
    for (let i = 0; i < filtered.length; i += CHUNK) {
      const res = await queryInterface.bulkInsert(
        table,
        filtered.slice(i, i + CHUNK),
        { transaction, returning: returning.length ? returning : false },
      );
      if (Array.isArray(res)) result.push(...res);
    }
    return result;
  };

  // Run a statement only if every listed table exists (used by `down`).
  const execIfTables = async (tables, sql, transaction) => {
    for (const t of tables) if (!(await columnsOf(t))) return;
    await sequelize.query(sql, { transaction });
  };

  return { columnsOf, selectFrom, insert, execIfTables, sequelize };
}

/* ----------------------------------------------------------------------------
 * UP
 * -------------------------------------------------------------------------- */

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const db = createDb(queryInterface, Sequelize);
    const { sequelize } = db;

    const USERS = intEnv('SEED_USERS', 30);
    const PLACES = intEnv('SEED_PLACES', 120);
    const EVENTS = intEnv('SEED_EVENTS', 60);
    const runId = Date.now().toString(36);

    const dbName = sequelize.config.database;
    const dbHost = sequelize.config.host;
    console.log(`\n=== Full fake data seeder ===`);
    console.log(`Target database: ${dbName} @ ${dbHost}`);
    console.log(
      `Creating: ${USERS} users, ${PLACES} places, ${EVENTS} events\n`,
    );

    if (USERS < 1) throw new Error('SEED_USERS must be at least 1');

    const password = await bcrypt.hash(
      process.env.SEED_PASSWORD || 'password123',
      10,
    );

    await sequelize.transaction(async (t) => {
      /* ---------- 1. Reference data that already lives in the target DB ---------- */
      const cityIds = (
        await db.selectFrom('cities', 'SELECT id FROM cities', t)
      ).map((r) => r.id);
      const categories = await db.selectFrom(
        'categories',
        'SELECT id FROM categories',
        t,
      );
      const subRows = await db.selectFrom(
        'sub_categories',
        'SELECT id, category_id FROM sub_categories',
        t,
      );
      const emotionIds = (
        await db.selectFrom('emotions', 'SELECT id FROM emotions', t)
      ).map((r) => r.id);

      const categoryIds = categories.map((c) => c.id);
      const subsByCategory = {};
      for (const s of subRows)
        (subsByCategory[s.category_id] ||= []).push(s.id);

      console.log(
        `Found: ${cityIds.length} cities, ${categoryIds.length} categories, ${subRows.length} sub-categories, ${emotionIds.length} emotions`,
      );
      if (!cityIds.length)
        console.warn(
          '  ! no cities - places/users get city_id = NULL (run the cities seeder first)',
        );
      if (!categoryIds.length)
        console.warn(
          '  ! no categories - places get category_id = NULL (run the categories seeder first)',
        );
      if (!emotionIds.length)
        console.warn(
          '  ! no emotions - emotion data skipped (run the emotions seeder first)',
        );

      // Event categories: reuse existing, create a default set only when empty.
      let eventCategoryIds = (
        await db.selectFrom(
          'event_categories',
          'SELECT id FROM event_categories',
          t,
        )
      ).map((r) => r.id);
      if (
        !eventCategoryIds.length &&
        (await db.columnsOf('event_categories'))
      ) {
        const now = new Date();
        const created = await db.insert(
          'event_categories',
          EVENT_CATEGORIES.map((c, i) => ({
            slug: c.slug,
            order: i + 1,
            is_active: true,
            createdAt: now,
            updatedAt: now,
          })),
          t,
        );
        const translations = [];
        created.forEach((row, i) => {
          for (const lang of LANGS) {
            translations.push({
              event_category_id: row.id,
              language: lang,
              name: EVENT_CATEGORIES[i][lang],
            });
          }
        });
        await db.insert('event_category_translations', translations, t);
        eventCategoryIds = created.map((r) => r.id);
        console.log(`Created ${created.length} default event categories`);
      }

      /* ------------------------------- 2. Users ------------------------------- */
      const userRows = [];
      for (let i = 1; i <= USERS; i++) {
        const email = `seed.user${i}.${runId}@${USER_EMAIL_DOMAIN}`;
        const pt = yerevanPoint();
        userRows.push({
          first_name: rnd(FIRST_NAMES),
          last_name: rnd(LAST_NAMES),
          email,
          password,
          avatar: avatar(email),
          phone_number: `+3749${int(1000000, 9999999)}`,
          phone_verified: true,
          email_verified: true,
          login_type: 'email',
          role: 'user',
          locale: rnd(LANGS),
          latitude: pt.latitude,
          longitude: pt.longitude,
          city_id: cityIds.length ? rnd(cityIds) : null,
          createdAt: pastDate(180),
          updatedAt: new Date(),
        });
      }
      const users = await db.insert('users', userRows, t);
      const userIds = users.map((u) => u.id);
      console.log(`Users: ${userIds.length}`);

      /* ------------------------------- 3. Places ------------------------------ */
      const placeRows = [];
      const placeMeta = []; // parallel to placeRows: names used for translations
      for (let i = 1; i <= PLACES; i++) {
        const kind = rnd(PLACE_KINDS);
        const proper = rnd(PROPER_NAMES);
        const names = {};
        for (const l of LANGS) names[l] = `${kind[l]} ${proper[l]}`;
        const slug = `${PLACE_SLUG_PREFIX}${i}-${runId}-${slugify(`${kind.en} ${proper.en}`, { lower: true, strict: true })}`;
        const pt = chance(0.8) ? yerevanPoint() : armeniaPoint();
        const categoryId = categoryIds.length ? rnd(categoryIds) : null;
        const subs = categoryId ? subsByCategory[categoryId] : null;

        placeRows.push({
          slug,
          logo: photo(`${slug}-logo`, 300, 300),
          image: photo(`${slug}-cover`, 600, 400),
          image_original: photo(`${slug}-cover`, 1600, 1067),
          latitude: pt.latitude,
          longitude: pt.longitude,
          location: Sequelize.fn(
            'ST_SetSRID',
            Sequelize.fn('ST_MakePoint', pt.longitude, pt.latitude),
            4326,
          ),
          address: `${int(1, 120)} ${rnd(['Abovyan', 'Tumanyan', 'Mashtots', 'Baghramyan', 'Pushkin', 'Sayat-Nova', 'Komitas'])} St.`,
          city_id: cityIds.length ? rnd(cityIds) : null,
          category_id: categoryId,
          sub_category_id: subs && subs.length ? rnd(subs) : null,
          user_id: rnd(userIds),
          email: chance(0.7) ? `info.${i}.${runId}@${USER_EMAIL_DOMAIN}` : null,
          phone_number: chance(0.8)
            ? `+3741${int(0, 9)}${int(100000, 999999)}`
            : null,
          social_links: chance(0.7)
            ? JSON.stringify([
                { platform: 'facebook', url: `https://facebook.com/${slug}` },
                { platform: 'instagram', url: `https://instagram.com/${slug}` },
              ])
            : null,
          createdAt: pastDate(150),
          updatedAt: new Date(),
        });
        placeMeta.push({ names });
      }
      const places = await db.insert('places', placeRows, t);
      const placeIdBySlug = new Map(places.map((p) => [p.slug, p.id]));
      // [{ id, slug, names, lat, lng, userId }]
      const placeList = placeRows.map((row, i) => ({
        id: placeIdBySlug.get(row.slug),
        slug: row.slug,
        names: placeMeta[i].names,
        latitude: row.latitude,
        longitude: row.longitude,
        userId: row.user_id,
      }));
      console.log(`Places: ${placeList.length}`);

      // Translations
      const placeTranslations = [];
      for (const p of placeList) {
        const desc = rnd(PLACE_DESCRIPTIONS);
        const about = rnd(PLACE_ABOUT);
        for (const l of LANGS) {
          placeTranslations.push({
            place_id: p.id,
            language: l,
            name: p.names[l],
            description: desc[l],
            about: about[l],
          });
        }
      }
      await db.insert('place_translations', placeTranslations, t);

      // Gallery (3-6 photos each)
      const placeImages = [];
      for (const p of placeList) {
        const n = int(3, 6);
        for (let k = 0; k < n; k++) {
          placeImages.push({
            place_id: p.id,
            type: 'image',
            original: photo(`${p.slug}-g${k}`, 1600, 1067),
            thumbnail: photo(`${p.slug}-g${k}`, 400, 267),
          });
        }
      }
      await db.insert('place_images', placeImages, t);

      // Working times (all 7 weekdays)
      const WEEKDAYS = [
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday',
      ];
      const workingTimes = [];
      for (const p of placeList) {
        const open = rnd(['08:00:00', '09:00:00', '10:00:00', '11:00:00']);
        const close = rnd(['20:00:00', '22:00:00', '23:00:00', '00:00:00']);
        const hasBreak = chance(0.3);
        const closedDay = chance(0.25) ? rnd(WEEKDAYS) : null;
        for (const day of WEEKDAYS) {
          const working = day !== closedDay;
          workingTimes.push({
            place_id: p.id,
            weekday: day,
            start_time: working ? open : null,
            end_time: working ? close : null,
            is_working_day: working,
            breaks:
              working && hasBreak
                ? JSON.stringify([{ start: '14:00', end: '15:00' }])
                : null,
          });
        }
      }
      await db.insert('place_working_times', workingTimes, t);

      // Sections (2-4 per place)
      const sectionRows = [];
      const sectionMeta = [];
      for (const p of placeList) {
        const titles = pickMany(SECTION_TITLES, int(2, 4));
        titles.forEach((title, idx) => {
          sectionRows.push({
            place_id: p.id,
            is_active: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          sectionMeta.push({ place: p, title, idx });
        });
      }
      const sections = await db.insert('place_sections', sectionRows, t);
      const sectionTranslations = [];
      sections.forEach((s, i) => {
        const { title } = sectionMeta[i];
        for (const l of LANGS) {
          sectionTranslations.push({
            place_section_id: s.id,
            language: l,
            title: title[l],
            description: null,
          });
        }
      });
      await db.insert('place_section_translations', sectionTranslations, t);

      // Items (3-6 per section) with images
      const itemRows = [];
      const itemMeta = [];
      sections.forEach((s, i) => {
        const { place } = sectionMeta[i];
        const n = int(3, 6);
        const titles = pickMany(ITEM_TITLES, n);
        titles.forEach((title, k) => {
          const key = `${place.slug}-s${i}-i${k}`;
          itemRows.push({
            place_id: place.id,
            place_section_id: s.id,
            image: photo(key, 400, 300),
            image_original: photo(key, 1200, 900),
            price: int(5, 150) * 100,
            currency: 'AMD',
            is_available: chance(0.92),
            order: k,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          itemMeta.push({ title, key });
        });
      });
      const items = await db.insert('items', itemRows, t);
      const itemTranslations = [];
      const itemImages = [];
      items.forEach((it, i) => {
        const { title, key } = itemMeta[i];
        const desc = rnd(ITEM_DESCRIPTIONS);
        for (const l of LANGS) {
          itemTranslations.push({
            item_id: it.id,
            language: l,
            title: title[l],
            description: desc[l],
          });
        }
        const extra = int(0, 2);
        for (let k = 0; k < extra; k++) {
          itemImages.push({
            item_id: it.id,
            type: 'image',
            original: photo(`${key}-g${k}`, 1200, 900),
            thumbnail: photo(`${key}-g${k}`, 400, 300),
          });
        }
      });
      await db.insert('item_translations', itemTranslations, t);
      await db.insert('item_images', itemImages, t);
      console.log(`Sections: ${sections.length}, items: ${items.length}`);

      /* ------------------------------- 4. Events ------------------------------ */
      const eventRows = [];
      const eventMeta = [];
      if (placeList.length) {
        for (let i = 1; i <= EVENTS; i++) {
          const place = rnd(placeList);
          const name = rnd(EVENT_NAMES);
          const slug = `${EVENT_SLUG_PREFIX}${i}-${runId}-${slugify(name.en, { lower: true, strict: true })}`;
          // ~25% past events, the rest upcoming.
          const start = chance(0.25)
            ? daysFromNow(-int(2, 60))
            : daysFromNow(int(1, 120));
          start.setHours(int(10, 21), rnd([0, 15, 30, 45]), 0, 0);
          const end = new Date(start.getTime() + int(2, 8) * 3600000);
          const lat = place.latitude + (Math.random() - 0.5) * 0.002;
          const lng = place.longitude + (Math.random() - 0.5) * 0.002;
          const free = chance(0.3);

          eventRows.push({
            slug,
            image: photo(`${slug}-cover`, 600, 400),
            image_original: photo(`${slug}-cover`, 1600, 1067),
            start_date: start,
            end_date: end,
            latitude: lat,
            longitude: lng,
            location: Sequelize.fn(
              'ST_SetSRID',
              Sequelize.fn('ST_MakePoint', lng, lat),
              4326,
            ),
            address: `Near ${place.names.en}`,
            email: chance(0.5)
              ? `event.${i}.${runId}@${USER_EMAIL_DOMAIN}`
              : null,
            phone_number: chance(0.5) ? `+3749${int(1000000, 9999999)}` : null,
            price: free ? 0 : int(1, 40) * 500,
            max_attendees: chance(0.6) ? int(20, 400) : null,
            is_active: true,
            is_featured: chance(0.15),
            place_id: place.id,
            user_id: place.userId,
            event_category_id: eventCategoryIds.length
              ? rnd(eventCategoryIds)
              : null,
            createdAt: pastDate(60),
            updatedAt: new Date(),
          });
          eventMeta.push({ name, slug });
        }
      }
      const events = await db.insert('events', eventRows, t);
      const eventIdBySlug = new Map(events.map((e) => [e.slug, e.id]));
      const eventList = eventRows.map((row, i) => ({
        id: eventIdBySlug.get(row.slug),
        slug: row.slug,
        name: eventMeta[i].name,
      }));

      const eventTranslations = [];
      const eventImages = [];
      const eventGoings = [];
      for (const ev of eventList) {
        const desc = rnd(EVENT_DESCRIPTIONS);
        for (const l of LANGS) {
          eventTranslations.push({
            event_id: ev.id,
            language: l,
            name: ev.name[l],
            description: desc[l],
            about: `${ev.name[l]}. ${desc[l]}`,
          });
        }
        const n = int(2, 4);
        for (let k = 0; k < n; k++) {
          eventImages.push({
            event_id: ev.id,
            type: 'image',
            original: photo(`${ev.slug}-g${k}`, 1600, 1067),
            thumbnail: photo(`${ev.slug}-g${k}`, 400, 267),
          });
        }
        const now = new Date();
        for (const uid of pickMany(
          userIds,
          int(0, Math.min(15, userIds.length)),
        )) {
          eventGoings.push({
            user_id: uid,
            event_id: ev.id,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
      await db.insert('event_translations', eventTranslations, t);
      await db.insert('event_images', eventImages, t);
      await db.insert('event_goings', eventGoings, t);
      console.log(`Events: ${eventList.length}`);

      /* ----------------------------- 5. Reviews etc. ---------------------------- */
      const entities = [
        ...placeList.map((p) => ({
          type: 'place',
          id: p.id,
          ownerId: p.userId,
          max: 6,
        })),
        ...eventList.map((e) => ({
          type: 'event',
          id: e.id,
          ownerId: null,
          max: 3,
        })),
      ];

      const reviewRows = [];
      const reviewMeta = [];
      for (const ent of entities) {
        const n = int(0, ent.max);
        for (const uid of pickMany(userIds, n)) {
          reviewRows.push({
            text: rnd(REVIEW_TEXTS),
            entity_id: ent.id,
            entity_type: ent.type,
            status: chance(0.92) ? 'public' : 'private',
            user_id: uid,
            createdAt: pastDate(120),
            updatedAt: new Date(),
          });
          reviewMeta.push(ent);
        }
      }
      const reviews = await db.insert('reviews', reviewRows, t);
      console.log(`Reviews: ${reviews.length}`);

      const reviewImages = [];
      const reviewEmotions = [];
      const replyRows = [];
      const replyMeta = [];
      const emotionTally = new Map(); // "type:id" -> Map(emotionId -> count)
      const tally = (type, id, emotionId, count = 1) => {
        const key = `${type}:${id}`;
        if (!emotionTally.has(key)) emotionTally.set(key, new Map());
        const m = emotionTally.get(key);
        m.set(emotionId, (m.get(emotionId) || 0) + count);
      };

      reviews.forEach((r, i) => {
        const ent = reviewMeta[i];
        if (chance(0.35)) {
          for (let k = 0; k < int(1, 3); k++) {
            reviewImages.push({
              review_id: r.id,
              original: photo(`review-${runId}-${r.id}-${k}`, 1200, 900),
              thumbnail: photo(`review-${runId}-${r.id}-${k}`, 400, 300),
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
        }
        if (emotionIds.length) {
          for (const eid of pickMany(emotionIds, int(1, 2))) {
            reviewEmotions.push({ review_id: r.id, emotion_id: eid });
            tally(ent.type, ent.id, eid);
          }
        }
        // 0-2 replies: first one from the place owner when there is one.
        if (chance(0.4)) {
          const replies = int(1, 2);
          for (let k = 0; k < replies; k++) {
            replyRows.push({
              text: rnd(REPLY_TEXTS),
              review_id: r.id,
              user_id: k === 0 && ent.ownerId ? ent.ownerId : rnd(userIds),
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
        }
      });
      await db.insert('review_images', reviewImages, t);
      await db.insert('review_emotions', reviewEmotions, t);
      const replies = await db.insert('review_replies', replyRows, t);

      // Likes: on reviews and on replies (one like per user per target).
      const likeRows = [];
      for (const r of reviews) {
        for (const uid of pickMany(userIds, int(0, 5))) {
          likeRows.push({
            user_id: uid,
            review_id: r.id,
            reply_id: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }
      for (const rp of replies) {
        for (const uid of pickMany(userIds, int(0, 2))) {
          likeRows.push({
            user_id: uid,
            review_id: null,
            reply_id: rp.id,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }
      await db.insert('review_likes', likeRows, t);
      console.log(
        `Review replies: ${replies.length}, likes: ${likeRows.length}`,
      );

      // Emotion counts: review-derived tallies + a small baseline so every card shows something.
      const emotionCountRows = [];
      if (emotionIds.length) {
        const now = new Date();
        for (const ent of entities) {
          const m = emotionTally.get(`${ent.type}:${ent.id}`) || new Map();
          for (const eid of pickMany(emotionIds, int(1, 3))) {
            m.set(eid, (m.get(eid) || 0) + int(1, 30));
          }
          for (const [eid, count] of m) {
            emotionCountRows.push({
              entity_type: ent.type,
              entity_id: ent.id,
              emotion_id: eid,
              count,
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      }
      await db.insert('entity_emotion_counts', emotionCountRows, t);

      /* ------------------------------- 6. Follows ------------------------------ */
      const followRows = [];
      const now = new Date();
      for (const uid of userIds) {
        for (const p of pickMany(placeList, int(3, 10))) {
          followRows.push({
            user_id: uid,
            entity_id: p.id,
            entity_type: 'place',
            createdAt: now,
            updatedAt: now,
          });
        }
        for (const e of pickMany(eventList, int(0, 5))) {
          followRows.push({
            user_id: uid,
            entity_id: e.id,
            entity_type: 'event',
            createdAt: now,
            updatedAt: now,
          });
        }
      }
      await db.insert('user_follows', followRows, t);
      console.log(`Follows: ${followRows.length}`);
    });

    console.log(
      `\n✅ Done. Seeded users log in with password "${process.env.SEED_PASSWORD || 'password123'}" (emails end with @${USER_EMAIL_DOMAIN}).`,
    );
    console.log(
      '   Undo with: npx sequelize-cli db:seed:undo --seed 20261218000000-create-full-fake-data.js\n',
    );
  },

  /* --------------------------------------------------------------------------
   * DOWN — removes only rows created by this seeder (tagged by email / slug).
   * ------------------------------------------------------------------------ */
  down: async (queryInterface, Sequelize) => {
    const db = createDb(queryInterface, Sequelize);
    const { sequelize } = db;

    console.log(
      `\nRemoving seeded fake data from ${sequelize.config.database} @ ${sequelize.config.host} ...`,
    );

    const U = `(SELECT id FROM users WHERE email LIKE '%@${USER_EMAIL_DOMAIN}')`;
    const P = `(SELECT id FROM places WHERE slug LIKE '${PLACE_SLUG_PREFIX}%')`;
    const E = `(SELECT id FROM events WHERE slug LIKE '${EVENT_SLUG_PREFIX}%')`;
    const R = `(SELECT id FROM reviews WHERE user_id IN ${U}
                 OR (entity_type = 'place' AND entity_id IN ${P})
                 OR (entity_type = 'event' AND entity_id IN ${E}))`;
    const RR = `(SELECT id FROM review_replies WHERE review_id IN ${R} OR user_id IN ${U})`;
    const IT = `(SELECT id FROM items WHERE place_id IN ${P})`;
    const SEC = `(SELECT id FROM place_sections WHERE place_id IN ${P})`;

    await sequelize.transaction(async (t) => {
      const run = (tables, sql) => db.execIfTables(tables, sql, t);

      await run(
        ['review_likes', 'review_replies', 'reviews'],
        `DELETE FROM review_likes WHERE user_id IN ${U} OR review_id IN ${R} OR reply_id IN ${RR}`,
      );
      await run(
        ['review_replies', 'reviews'],
        `DELETE FROM review_replies WHERE id IN ${RR}`,
      );
      await run(
        ['review_emotions', 'reviews'],
        `DELETE FROM review_emotions WHERE review_id IN ${R}`,
      );
      await run(
        ['review_images', 'reviews'],
        `DELETE FROM review_images WHERE review_id IN ${R}`,
      );
      await run(['reviews'], `DELETE FROM reviews WHERE id IN ${R}`);

      await run(
        ['entity_emotion_counts'],
        `DELETE FROM entity_emotion_counts WHERE (entity_type = 'place' AND entity_id IN ${P}) OR (entity_type = 'event' AND entity_id IN ${E})`,
      );
      await run(
        ['user_follows'],
        `DELETE FROM user_follows WHERE user_id IN ${U} OR (entity_type = 'place' AND entity_id IN ${P}) OR (entity_type = 'event' AND entity_id IN ${E})`,
      );

      await run(
        ['event_goings'],
        `DELETE FROM event_goings WHERE event_id IN ${E} OR user_id IN ${U}`,
      );
      await run(
        ['event_invitations'],
        `DELETE FROM event_invitations WHERE event_id IN ${E}`,
      );
      await run(
        ['event_images'],
        `DELETE FROM event_images WHERE event_id IN ${E}`,
      );
      await run(
        ['event_translations'],
        `DELETE FROM event_translations WHERE event_id IN ${E}`,
      );
      await run(['events'], `DELETE FROM events WHERE id IN ${E}`);

      await run(
        ['item_images'],
        `DELETE FROM item_images WHERE item_id IN ${IT}`,
      );
      await run(
        ['item_translations'],
        `DELETE FROM item_translations WHERE item_id IN ${IT}`,
      );
      await run(['items'], `DELETE FROM items WHERE place_id IN ${P}`);
      await run(
        ['place_section_translations'],
        `DELETE FROM place_section_translations WHERE place_section_id IN ${SEC}`,
      );
      await run(
        ['place_sections'],
        `DELETE FROM place_sections WHERE place_id IN ${P}`,
      );
      await run(
        ['place_working_times'],
        `DELETE FROM place_working_times WHERE place_id IN ${P}`,
      );
      await run(
        ['place_images'],
        `DELETE FROM place_images WHERE place_id IN ${P}`,
      );
      await run(
        ['place_translations'],
        `DELETE FROM place_translations WHERE place_id IN ${P}`,
      );
      await run(['places'], `DELETE FROM places WHERE id IN ${P}`);

      await run(
        ['users'],
        `DELETE FROM users WHERE email LIKE '%@${USER_EMAIL_DOMAIN}'`,
      );
    });

    console.log('✅ Seeded fake data removed.\n');
  },
};

// yarn seed:run -- src/seeders/20261218000000-create-full-fake-data.js
