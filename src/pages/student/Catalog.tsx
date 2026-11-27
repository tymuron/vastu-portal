import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, ExternalLink } from 'lucide-react';
import { useCourseContext } from '../../contexts/CourseContext';
import { fileLinksInText } from '../../lib/supabase';
import { CATALOG_ITEMS, CatalogItem, findOwnedCourse } from '../../lib/catalog';

const stripHtml = (html: string) => {
    const tmp = document.createElement('DIV');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
};

export default function Catalog() {
    const navigate = useNavigate();
    const { courses, activeCourseId, setActiveCourseId } = useCourseContext();

    const buyItems = CATALOG_ITEMS.filter((item) => item.section === 'buy');
    const freeItems = CATALOG_ITEMS.filter((item) => item.section === 'free');

    const handleOpenCourse = (courseId: string) => {
        setActiveCourseId(courseId);
        navigate('/student');
    };

    const renderCatalogCard = (item: CatalogItem) => {
        const ownedCourse = item.section === 'buy' ? findOwnedCourse(item, courses) : undefined;
        const isDisabled = !ownedCourse && (item.url === null || item.comingSoon);

        return (
            <article
                key={item.id}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col min-w-0"
            >
                {item.badge && !ownedCourse && (
                    <div className="mb-3">
                        <span className="inline-block px-3 py-1 rounded-lg bg-vastu-light text-vastu-dark text-sm font-medium">
                            {item.badge}
                        </span>
                    </div>
                )}

                <h3 className="font-serif text-xl text-vastu-dark mb-2 break-words">
                    {item.title}
                </h3>

                <p className="text-sm text-vastu-text-light leading-relaxed break-words">
                    {item.text}
                </p>

                {item.meta && !ownedCourse && (
                    <p className="mt-4 text-sm font-medium text-vastu-dark break-words">
                        {item.meta}
                    </p>
                )}

                <div className="mt-auto pt-5">
                    {ownedCourse ? (
                        <button
                            type="button"
                            onClick={() => handleOpenCourse(ownedCourse.id)}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-vastu-dark text-vastu-light text-sm font-medium hover:opacity-90 transition-opacity"
                        >
                            <span>Открыть</span>
                            <ArrowRight size={16} className="shrink-0" />
                        </button>
                    ) : isDisabled ? (
                        <button
                            type="button"
                            disabled
                            className="w-full inline-flex items-center justify-center px-4 py-3 rounded-xl bg-gray-100 text-gray-500 text-sm font-medium cursor-not-allowed text-center"
                        >
                            {item.button}
                        </button>
                    ) : (
                        <a
                            href={item.url ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={
                                item.section === 'buy'
                                    ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-vastu-dark text-vastu-light text-sm font-medium hover:opacity-90 transition-opacity text-center'
                                    : 'w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-vastu-light text-vastu-dark border border-vastu-gold/50 text-sm font-medium hover:bg-vastu-gold/25 transition-colors text-center'
                            }
                        >
                            <span>{item.button}</span>
                            <ExternalLink size={15} className="shrink-0" />
                        </a>
                    )}
                </div>
            </article>
        );
    };

    return (
        <div className="space-y-10 animate-fade-in max-w-5xl">
            <header>
                <h1 className="font-serif text-3xl md:text-4xl text-vastu-dark">
                    Курсы Анны Ромео
                </h1>
            </header>

            {courses.length > 0 && (
                <section aria-labelledby="catalog-my-courses">
                    <h2
                        id="catalog-my-courses"
                        className="font-serif text-2xl text-vastu-dark mb-4"
                    >
                        Мои курсы
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                        {courses.map((course) => {
                            const isActive = course.id === activeCourseId;
                            const description = course.description
                                ? fileLinksInText(stripHtml(course.description))
                                : '';
                            return (
                                <article
                                    key={course.id}
                                    className={
                                        'bg-white rounded-2xl border shadow-sm p-6 flex flex-col min-w-0 ' +
                                        (isActive ? 'border-vastu-gold/70' : 'border-gray-100')
                                    }
                                >
                                    <div className="flex items-start justify-between gap-3 mb-4">
                                        <div className="w-11 h-11 rounded-xl bg-vastu-light flex items-center justify-center text-vastu-dark shrink-0">
                                            <BookOpen size={20} />
                                        </div>
                                        {isActive && (
                                            <span className="inline-block px-2.5 py-1 rounded-lg bg-vastu-light text-vastu-dark text-sm font-medium">
                                                Активный
                                            </span>
                                        )}
                                    </div>

                                    <h3 className="font-serif text-xl text-vastu-dark mb-2 break-words">
                                        {course.title}
                                    </h3>

                                    {description && (
                                        <p className="text-sm text-vastu-text-light leading-relaxed break-words">
                                            {description}
                                        </p>
                                    )}

                                    <div className="mt-auto pt-5">
                                        <button
                                            type="button"
                                            onClick={() => handleOpenCourse(course.id)}
                                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-vastu-dark text-vastu-light text-sm font-medium hover:opacity-90 transition-opacity"
                                        >
                                            <span>Открыть</span>
                                            <ArrowRight size={16} className="shrink-0" />
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            )}

            <section aria-labelledby="catalog-buy">
                <h2
                    id="catalog-buy"
                    className="font-serif text-2xl text-vastu-dark mb-4"
                >
                    Можно купить
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {buyItems.map(renderCatalogCard)}
                </div>
            </section>

            <section aria-labelledby="catalog-free">
                <h2
                    id="catalog-free"
                    className="font-serif text-2xl text-vastu-dark mb-4"
                >
                    Бесплатно
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {freeItems.map(renderCatalogCard)}
                </div>
            </section>
        </div>
    );
}
