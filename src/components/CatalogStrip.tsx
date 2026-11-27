import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useCourseContext } from '../contexts/CourseContext';
import { getDashboardStripItems } from '../lib/catalog';
import { cn } from '../lib/utils';

export default function CatalogStrip({ className = '' }: { className?: string }) {
    const { courses } = useCourseContext();
    const items = getDashboardStripItems(courses, 3);

    if (items.length === 0) return null;

    return (
        <Link
            to="/student/catalog"
            aria-label="Ещё у Анны — перейти к каталогу курсов"
            className={cn(
                'group block bg-white rounded-2xl border border-gray-100 hover:border-vastu-gold/60 shadow-sm hover:shadow transition-all px-4 py-3.5 md:px-5 md:py-4',
                className,
            )}
        >
            <div className="flex items-center justify-between gap-3 mb-3">
                <span className="font-serif text-lg md:text-xl text-vastu-dark">
                    Ещё у Анны
                </span>
                <span className="inline-flex items-center gap-1 text-sm text-vastu-dark/70 group-hover:text-vastu-dark transition-colors shrink-0">
                    <span>Все курсы</span>
                    <ChevronRight
                        size={16}
                        className="text-vastu-gold group-hover:translate-x-0.5 transition-transform"
                    />
                </span>
            </div>

            <div className="flex gap-2.5 overflow-x-auto snap-x -mx-1 px-1 pb-1 md:grid md:grid-cols-3 md:overflow-visible md:mx-0 md:px-0 md:pb-0">
                {items.map((item) => {
                    const subtitle =
                        item.meta ||
                        item.badge ||
                        (item.section === 'free' ? 'Бесплатно' : '');

                    return (
                        <div
                            key={item.id}
                            className="snap-start shrink-0 w-[78%] max-w-[260px] md:w-auto md:max-w-none md:shrink rounded-xl bg-[#F4F2ED]/80 border border-transparent group-hover:border-vastu-gold/30 px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0 transition-colors"
                        >
                            <div className="min-w-0">
                                <div className="font-serif text-base font-medium text-[#422326] leading-snug break-words">
                                    {item.title}
                                </div>
                                {subtitle && (
                                    <div className="text-sm text-vastu-text-light mt-0.5 break-words">
                                        {subtitle}
                                    </div>
                                )}
                            </div>
                            <ChevronRight
                                size={16}
                                className="text-[#422326]/35 group-hover:text-[#422326] shrink-0 transition-colors"
                            />
                        </div>
                    );
                })}
            </div>
        </Link>
    );
}
