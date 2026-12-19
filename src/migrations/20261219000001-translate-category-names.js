'use strict';

// Armenian and Russian category names were seeded with the English text.
// Only rows still holding the English name are changed, so names already
// edited in the admin panel are kept.

// [table, slug, en, hy, ru]
const NAMES = [
  ['categories', 'attractions', 'Attractions', 'Տեսարժան վայրեր', 'Достопримечательности'],
  ['categories', 'hotels', 'Hotels', 'Հյուրանոցներ', 'Отели'],
  ['categories', 'eat', 'Eat', 'Սնունդ', 'Еда'],
  ['categories', 'tourism', 'Tourism', 'Տուրիզմ', 'Туризм'],
  ['categories', 'vacation-spots', 'Vacation spots', 'Հանգստի վայրեր', 'Места отдыха'],
  ['categories', 'entertainment', 'Entertainment', 'Զվարճանք', 'Развлечения'],
  ['categories', 'transport', 'Transport', 'Տրանսպորտ', 'Транспорт'],
  ['categories', 'refills', 'Refills', 'Լիցքավորման կայաններ', 'Заправки'],
  ['categories', 'store', 'Store', 'Խանութներ', 'Магазины'],
  ['categories', 'services', 'Services', 'Ծառայություններ', 'Услуги'],
  ['categories', 'production', 'Production', 'Արտադրություն', 'Производство'],
  ['categories', 'medicine', 'Medicine', 'Բժշկություն', 'Медицина'],
  ['sub_categories', 'supermarkets', 'Supermarkets', 'Սուպերմարկետներ', 'Супермаркеты'],
  ['sub_categories', 'grocery', 'Grocery', 'Մթերային խանութներ', 'Продукты'],
  ['sub_categories', 'coffee', 'Coffee', 'Սուրճ', 'Кофе'],
  ['sub_categories', 'beer', 'Beer', 'Գարեջուր', 'Пиво'],
  ['sub_categories', 'sweets', 'Sweets', 'Քաղցրավենիք', 'Сладости'],
  ['sub_categories', 'shop', 'Shop', 'Խանութ', 'Магазин'],
  ['sub_categories', 'hardware', 'Hardware', 'Շինանյութ և գործիքներ', 'Хозтовары'],
  ['sub_categories', 'furniture', 'Furniture', 'Կահույք', 'Мебель'],
  ['sub_categories', 'electronics', 'Electronics', 'Էլեկտրոնիկա', 'Электроника'],
  ['sub_categories', 'cosmetics-and-perfumes', 'Cosmetics and perfumes', 'Կոսմետիկա և օծանելիք', 'Косметика и парфюмерия'],
  ['sub_categories', 'for-baby', 'For baby', 'Մանկական ապրանքներ', 'Товары для детей'],
  ['sub_categories', 'jewelry-and-accessories', 'Jewelry and accessories', 'Զարդեր և աքսեսուարներ', 'Украшения и аксессуары'],
  ['sub_categories', 'flowers', 'Flowers', 'Ծաղիկներ', 'Цветы'],
];

const TRANSLATIONS = {
  categories: ['category_translations', 'category_id'],
  sub_categories: ['sub_category_translations', 'sub_category_id'],
};

async function rename(queryInterface, revert) {
  await queryInterface.sequelize.transaction(async (transaction) => {
    for (const [table, slug, en, hy, ru] of NAMES) {
      const [translations, foreignKey] = TRANSLATIONS[table];
      for (const [language, name] of [
        ['hy', hy],
        ['ru', ru],
      ]) {
        await queryInterface.sequelize.query(
          `UPDATE "${translations}" AS t SET name = :to
             FROM "${table}" AS c
            WHERE t."${foreignKey}" = c.id AND c.slug = :slug
              AND t.language = :language AND t.name = :from`,
          {
            replacements: {
              slug,
              language,
              from: revert ? name : en,
              to: revert ? en : name,
            },
            transaction,
          },
        );
      }
    }
  });
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: (queryInterface) => rename(queryInterface, false),
  down: (queryInterface) => rename(queryInterface, true),
};
