import type { Course } from './types';

export type CatalogSection = 'buy' | 'free';

export interface CatalogItem {
    id: string;
    section: CatalogSection;
    title: string;
    text: string;
    meta: string;
    badge?: string;
    ownedSlugs: string[];
    url: string | null;
    button: string;
    comingSoon: boolean;
}

export const CATALOG_ITEMS: CatalogItem[] = [
    {
        id: 'biz',
        section: 'buy',
        title: 'Васту для бизнеса',
        text: 'Курс в записи. Два тарифа: самостоятельно или с поддержкой в чате. Доступ к урокам 6 месяцев.',
        meta: 'от 35 000 ₽',
        ownedSlugs: ['vastu-2', 'vastu-2-vip'],
        url: 'https://biz.annaromeovastu.com/?utm_source=lk&utm_medium=catalog&utm_campaign=kursy_anny',
        button: 'Подробнее',
        comingSoon: false,
    },
    {
        id: 'design',
        section: 'buy',
        title: 'Васту-дизайн',
        text: 'Курс-поток с Анной. Набор на новый поток скоро: запишитесь в лист ожидания, и мы первыми пришлём дату.',
        meta: '',
        badge: 'Набор закрыт',
        ownedSlugs: ['vastu-design-2026', 'vastu-design-2026-pro', 'vastu-design-2027', 'vastu-design-2027-pro'],
        url: 'https://t.me/annaromeo_vastu_bot?start=waitlist_vd',
        button: 'Записаться в лист ожидания',
        comingSoon: false,
    },
    {
        id: 'son',
        section: 'buy',
        title: 'Сон. Васту. Дизайн',
        text: 'Спальня и сон по Васту: урок Анны, Васту-карта вашей спальни и неделя практики с Анной в чате.',
        meta: '3–12 января · 9 900 ₽',
        ownedSlugs: ['son-2027'],
        url: 'https://kurs.annaromeovastu.com/son/?utm_source=lk&utm_medium=catalog&utm_campaign=kursy_anny',
        button: 'Подробнее и запись',
        comingSoon: false,
    },
    {
        id: 'karta',
        section: 'free',
        title: 'Конструктор Васту-карты',
        text: 'Постройте Васту-карту своей квартиры по плану.',
        meta: '',
        ownedSlugs: [],
        url: 'https://karta.annaromeovastu.com/?utm_source=lk&utm_medium=catalog&utm_campaign=kursy_anny',
        button: 'Открыть конструктор',
        comingSoon: false,
    },
    {
        id: 'lesson',
        section: 'free',
        title: 'Бесплатный урок: ваш офис работает против вас?',
        text: 'Открытый урок Анны о том, какие зоны проверить в рабочем пространстве.',
        meta: '',
        ownedSlugs: [],
        url: 'https://www.youtube.com/watch?v=hu2JKNMR87c',
        button: 'Смотреть урок',
        comingSoon: false,
    },
    {
        id: 'colors',
        section: 'free',
        title: 'Тест цвета',
        text: 'Узнайте, какие цвета поддерживают именно вас.',
        meta: '',
        ownedSlugs: [],
        url: 'https://test.annaromeovastu.com/?utm_source=lk&utm_medium=catalog&utm_campaign=kursy_anny',
        button: 'Пройти тест',
        comingSoon: false,
    },
];

export function findOwnedCourse<T extends Pick<Course, 'id' | 'slug'>>(
    item: CatalogItem,
    courses: T[],
): T | undefined {
    if (item.ownedSlugs.length === 0) return undefined;
    return courses.find((course) => item.ownedSlugs.includes(course.slug));
}

export function getDashboardStripItems(
    courses: Pick<Course, 'slug'>[],
    limit = 3,
): CatalogItem[] {
    const ownedSlugs = new Set(courses.map((course) => course.slug));
    const buyNotOwned = CATALOG_ITEMS.filter(
        (item) =>
            item.section === 'buy' &&
            !item.ownedSlugs.some((slug) => ownedSlugs.has(slug)),
    );
    const freeItems = CATALOG_ITEMS.filter((item) => item.section === 'free');
    return [...buyNotOwned, ...freeItems].slice(0, limit);
}
