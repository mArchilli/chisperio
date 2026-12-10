import { Link } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';

const AUTOPLAY_DELAY = 7000;

const SLIDES = [
    {
        id: 'pirotecnia',
        image: '/images/img-hero-efectos.webp',
        mobileImage: '/images/img-hero-efectos-mobile.webp',
        imageAlt: 'Fuegos artificiales y tortas de pirotecnia Chisperío para las fiestas',
        imagePosition: 'object-center',
        layout: 'right',
        title: [
            { text: 'LAS FIESTAS', color: 'text-[#6000ca]' },
            { text: 'YA ESTÁN', color: 'text-[#1c1b1b]' },
            { text: 'POR LLEGAR', color: 'text-[#1c1b1b]' },
        ],
        description: 'En Chisperío ya trajimos fuegos artificiales y pirotecnia. ¡Hacenos tu pedido ahora, antes de que se agoten!',
        buttonLabel: 'Ver fuegos artificiales',
        showLogo: false,
    },
    {
        id: 'detonadores',
        image: '/images/img-hero-maletin.png',
        mobileImage: '/images/img-hero-maletin-mobile.png',
        imageAlt: 'Detonadores inalámbricos Chisperio con chispas para eventos',
        imagePosition: 'object-center md:object-right',
        layout: 'left',
        title: [
            { text: 'PACK DE', color: 'text-[#1c1b1b]' },
            { text: 'DETONADORES', color: 'text-[#6000ca]' },
            { text: 'INALÁMBRICOS', color: 'text-[#6000ca]' },
        ],
        description: 'Comprá packs de 2, 4, 6, 8, 12 o la cantidad que vos quieras. ¡Cuantos más lleves, mejor el precio! A partir de 6 unidades, incluimos un maletín de regalo para transportar tus detonadores.',
        buttonLabel: 'Ver packs',
        showLogo: true,
    },
    {
        id: 'pistolas',
        image: '/images/img-hero-pistolas.png',
        mobileImage: '/images/img-hero-pistolas-mobile.png',
        imageAlt: 'Pistolas AK-47 y bastones tirachispas Chisperio',
        imagePosition: 'object-center md:object-left',
        layout: 'right',
        title: [
            { text: 'Una entrada', color: 'text-[#1c1b1b]' },
            { text: 'que impacta.', color: 'text-[#6000ca]' },
        ],
        description: 'Realzá una entrada o ese instante especial con nuestras pistolas de chispas. Sumá luz, emoción y un impacto visual que todos van a recordar.',
        buttonLabel: 'Ver pistolas',
        showLogo: true,
    },
];

function SlideContent({ slide, index, isActive, catalogHref }) {
    const Heading = index === 0 ? 'h1' : 'h2';
    const isTopLayout = slide.layout === 'top';
    const esPirotecnia = slide.id === 'pirotecnia';

    const containerClassName = esPirotecnia
        ? 'absolute inset-x-0 top-0 flex justify-center px-6 pt-5 sm:pt-9 lg:inset-y-0 lg:left-[61%] lg:right-[5%] lg:items-center lg:px-0 lg:py-8'
        : {
        left: 'absolute inset-x-0 top-0 flex w-full justify-center px-5 pb-16 pt-5 sm:px-8 sm:pt-6 md:bottom-0 md:left-0 md:right-auto md:w-1/2 md:items-center md:justify-start md:px-0 md:py-8 md:pl-16 md:pr-8 lg:pl-20 xl:pl-24',
        right: 'absolute inset-x-0 top-0 flex w-full justify-center px-5 pb-16 pt-5 sm:px-8 sm:pt-6 md:bottom-0 md:left-auto md:right-0 md:w-1/2 md:items-center md:justify-end md:px-0 md:py-8 md:pl-8 md:pr-20 lg:pr-28 xl:pr-36',
        top: 'absolute inset-x-0 top-0 flex w-full justify-center px-5 pb-16 pt-5 sm:px-8 sm:pt-6 md:px-16 md:pt-7 lg:pt-9',
    }[slide.layout];

    const contentClassName = esPirotecnia
        ? 'flex w-full max-w-lg flex-col items-center text-center lg:max-w-none lg:items-start lg:text-left'
        : {
        left: 'flex w-full max-w-3xl flex-col items-center text-center md:items-start md:text-left',
        right: 'flex w-full max-w-3xl flex-col items-center text-center md:items-end md:text-right',
        top: 'flex w-full max-w-6xl flex-col items-center text-center',
    }[slide.layout];

    const headingClassName = isTopLayout
        ? 'w-full text-[clamp(1.75rem,8.2vw,2.15rem)] font-black uppercase leading-[0.96] tracking-tight md:text-[clamp(2rem,4.2vw,4.75rem)]'
        : esPirotecnia
            ? 'w-full text-[clamp(2.5rem,11.2vw,4rem)] font-black uppercase leading-[0.94] tracking-tight lg:text-[clamp(2.75rem,4.6vw,6rem)]'
            : slide.id === 'detonadores'
                ? 'w-full text-[clamp(2rem,10vw,3.25rem)] font-black uppercase leading-[0.95] tracking-tight md:text-[clamp(2.3rem,4.6vw,6rem)]'
                : 'w-full text-[clamp(2.1rem,11vw,2.9rem)] font-black uppercase leading-[0.95] tracking-tight [text-wrap:balance] md:text-[clamp(3.25rem,4.2vw,5.5rem)]';

    const descriptionClassName = isTopLayout
        ? 'mt-4 w-full max-w-[22rem] text-[0.95rem] font-medium leading-relaxed text-[#3a3344] sm:max-w-4xl sm:text-base md:mt-4 md:text-base lg:text-lg'
        : esPirotecnia
            ? 'mt-4 w-full max-w-[22rem] text-base font-medium leading-relaxed text-[#3a3344] lg:mt-5 lg:max-w-full lg:text-[clamp(0.875rem,1.3vw,1.125rem)]'
            : slide.id === 'detonadores'
                ? 'mt-3 w-full max-w-[22rem] text-[0.95rem] font-medium leading-relaxed text-[#3a3344] sm:text-base md:mt-6 md:max-w-[26rem] md:text-xl'
                : 'mt-4 w-full max-w-[22rem] text-[0.95rem] font-medium leading-relaxed text-[#3a3344] sm:max-w-xl sm:text-base md:mt-5 md:max-w-2xl md:text-base lg:text-lg';

    const buttonClassName = esPirotecnia
        ? 'mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[#6000ca] px-7 py-3.5 text-sm font-extrabold uppercase tracking-[0.06em] text-white shadow-lg shadow-[#6000ca]/20 transition-all hover:bg-[#4f00a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-4 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 md:mt-6 md:px-8 md:py-4 lg:bg-[#128c4a] lg:shadow-[#128c4a]/20 lg:hover:bg-[#0f753e] lg:focus-visible:ring-[#128c4a]'
        : isTopLayout
        ? 'mt-5 inline-flex items-center justify-center rounded-full bg-[#6000ca] px-9 py-4 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-[#6000ca]/25 transition-all hover:bg-[#4f00a8] hover:shadow-xl active:scale-95 md:mt-5 md:px-10 md:py-4 md:text-base'
        : slide.id === 'detonadores'
            ? 'mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-[#6000ca] px-10 py-4 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-[#6000ca]/25 transition-all hover:bg-[#4f00a8] hover:shadow-xl active:scale-95 md:mt-8 md:px-12 md:py-5 md:text-lg'
            : slide.id === 'pistolas'
                ? 'mt-5 inline-flex items-center justify-center rounded-full bg-[#6000ca] px-10 py-4 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-[#6000ca]/25 transition-all hover:bg-[#4f00a8] hover:shadow-xl active:scale-95 md:mt-8 md:px-12 md:py-5 md:text-lg'
                : 'mt-4 inline-flex items-center justify-center rounded-full bg-[#6000ca] px-8 py-3 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-[#6000ca]/25 transition-all hover:bg-[#4f00a8] hover:shadow-xl active:scale-95 sm:text-sm md:mt-8 md:px-12 md:py-5 md:text-lg';

    return (
        <div className={containerClassName}>
            <div className={contentClassName}>
                <Heading className={headingClassName}>
                    {slide.title.map((line, lineIndex) => (
                        <span
                            key={line.text}
                            className={`${lineIndex > 0 ? 'mt-1 ' : ''}block ${line.color}`}
                        >
                            {line.text}
                        </span>
                    ))}
                </Heading>

                <p className={descriptionClassName}>
                    {slide.description}
                </p>

                <Link
                    href={catalogHref}
                    className={buttonClassName}
                    tabIndex={isActive ? 0 : -1}
                >
                    {slide.buttonLabel}
                </Link>

                {slide.showLogo && (
                    <img
                        src="/images/logo-chisperio.png"
                        alt="Chisperio"
                        className="hidden h-auto md:mt-7 md:block md:w-52"
                    />
                )}
            </div>
        </div>
    );
}

function DirectionIcon({ direction }) {
    const path = direction === 'previous' ? 'M15 18l-6-6 6-6' : 'M9 6l6 6-6 6';

    return (
        <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d={path} />
        </svg>
    );
}

export default function HeroSection({ categorias = [] }) {
    const subcategorias = categorias
        .flatMap((categoria) => (categoria.subcategorias ?? []).map((subcategoria) => ({
            categoria: categoria.id,
            subcategoria: subcategoria.id,
            nombre: subcategoria.nombre,
        })));
    const filteredCatalogHref = (term) => {
        const subcategoria = subcategorias.find((item) => item.nombre.toLowerCase().includes(term));
        return `${route('tienda.index', subcategoria
            ? { categoria: subcategoria.categoria, subcategoria: subcategoria.subcategoria }
            : { q: term })}#productos`;
    };
    const catalogHrefs = {
        pirotecnia: route('pirotecnia.index'),
        detonadores: filteredCatalogHref('detonador'),
        pistolas: filteredCatalogHref('pistola'),
    };
    const carouselRef = useRef(null);
    const [activeSlide, setActiveSlide] = useState(0);
    const [autoplayPaused, setAutoplayPaused] = useState(false);
    const [isInteracting, setIsInteracting] = useState(false);

    const scrollToSlide = useCallback((requestedIndex, behavior = 'smooth') => {
        const nextIndex = (requestedIndex + SLIDES.length) % SLIDES.length;
        const carousel = carouselRef.current;

        if (!carousel) {
            return;
        }

        carousel.scrollTo({
            left: carousel.clientWidth * nextIndex,
            behavior,
        });
        setActiveSlide(nextIndex);
    }, []);

    useEffect(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

        if (reducedMotion.matches) {
            setAutoplayPaused(true);
        }

        const handleMotionPreference = (event) => {
            setAutoplayPaused(event.matches);
        };

        reducedMotion.addEventListener('change', handleMotionPreference);

        return () => {
            reducedMotion.removeEventListener('change', handleMotionPreference);
        };
    }, []);

    useEffect(() => {
        if (autoplayPaused || isInteracting) {
            return undefined;
        }

        const timeout = window.setTimeout(() => {
            scrollToSlide(activeSlide + 1);
        }, AUTOPLAY_DELAY);

        return () => {
            window.clearTimeout(timeout);
        };
    }, [activeSlide, autoplayPaused, isInteracting, scrollToSlide]);

    useEffect(() => {
        const handleResize = () => {
            scrollToSlide(activeSlide, 'auto');
        };

        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
        };
    }, [activeSlide, scrollToSlide]);

    const handleScroll = () => {
        const carousel = carouselRef.current;

        if (!carousel || carousel.clientWidth === 0) {
            return;
        }

        const nextIndex = Math.round(carousel.scrollLeft / carousel.clientWidth);

        if (nextIndex >= 0 && nextIndex < SLIDES.length) {
            setActiveSlide(nextIndex);
        }
    };

    const handleKeyDown = (event) => {
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            scrollToSlide(activeSlide - 1);
        }

        if (event.key === 'ArrowRight') {
            event.preventDefault();
            scrollToSlide(activeSlide + 1);
        }
    };

    const handleBlur = (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsInteracting(false);
        }
    };

    return (
        <section
            id="inicio"
            className="relative h-[calc(100svh-7rem)] min-h-[640px] w-full overflow-hidden border-b-2 border-[#6000ca] bg-[#f7f6fb] md:h-[calc(100vh-7.75rem)] md:min-h-0"
            role="region"
            aria-roledescription="carrusel"
            aria-label="Promociones destacadas"
            onMouseEnter={() => setIsInteracting(true)}
            onMouseLeave={() => setIsInteracting(false)}
            onFocusCapture={() => setIsInteracting(true)}
            onBlurCapture={handleBlur}
            onKeyDown={handleKeyDown}
        >
            <div
                ref={carouselRef}
                className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto scroll-smooth motion-reduce:scroll-auto"
                onScroll={handleScroll}
            >
                {SLIDES.map((slide, index) => (
                    <article
                        key={slide.id}
                        className={`relative h-full w-full min-w-0 shrink-0 basis-full snap-start snap-always overflow-hidden ${slide.id === 'pirotecnia' ? 'bg-white' : 'bg-[#f7f6fb]'}`}
                        role="group"
                        aria-roledescription="diapositiva"
                        aria-label={`${index + 1} de ${SLIDES.length}`}
                        aria-hidden={activeSlide !== index}
                    >
                        <picture className="block h-full w-full">
                            <source media={slide.id === 'pirotecnia' ? '(max-width: 1023px)' : '(max-width: 767px)'} srcSet={slide.mobileImage} />
                            <img
                                src={slide.image}
                                alt={slide.imageAlt}
                                className={`block h-full w-full object-cover ${slide.id === 'pirotecnia' ? 'lg:object-contain' : ''} ${slide.imagePosition}`}
                                loading={index === 0 ? 'eager' : 'lazy'}
                                // React 18 no reconoce `fetchPriority` en camelCase (recién lo soporta
                                // React 19); en minúscula pasa directo como atributo HTML.
                                fetchpriority={index === 0 ? 'high' : 'auto'}
                                draggable={false}
                            />
                        </picture>

                        <SlideContent slide={slide} index={index} isActive={activeSlide === index} catalogHref={catalogHrefs[slide.id]} />
                    </article>
                ))}
            </div>

            <button
                type="button"
                onClick={() => scrollToSlide(activeSlide - 1)}
                className="absolute left-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#6000ca]/15 bg-white/85 text-[#6000ca] shadow-lg backdrop-blur-sm transition-all hover:scale-105 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 md:flex"
                aria-label="Mostrar banner anterior"
            >
                <DirectionIcon direction="previous" />
            </button>

            <button
                type="button"
                onClick={() => scrollToSlide(activeSlide + 1)}
                className="absolute right-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#6000ca]/15 bg-white/85 text-[#6000ca] shadow-lg backdrop-blur-sm transition-all hover:scale-105 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 md:flex"
                aria-label="Mostrar banner siguiente"
            >
                <DirectionIcon direction="next" />
            </button>

            <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#6000ca]/10 bg-white/85 px-3 py-2 shadow-lg backdrop-blur-sm md:bottom-5">
                {SLIDES.map((slide, index) => (
                    <button
                        key={slide.id}
                        type="button"
                        onClick={() => scrollToSlide(index)}
                        className={`h-2 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 ${
                            activeSlide === index
                                ? 'w-7 bg-[#6000ca]'
                                : 'w-2 bg-[#4b4356]/35 hover:bg-[#6000ca]/60'
                        }`}
                        aria-label={`Mostrar banner ${index + 1}: ${slide.title.map((line) => line.text).join(' ')}`}
                        aria-current={activeSlide === index ? 'true' : undefined}
                    />
                ))}

                <span className="mx-0.5 h-4 w-px bg-[#6000ca]/15" aria-hidden="true" />

                <button
                    type="button"
                    onClick={() => setAutoplayPaused((paused) => !paused)}
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[#6000ca] transition-colors hover:bg-[#6000ca]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2"
                    aria-label={autoplayPaused ? 'Reproducir carrusel' : 'Pausar carrusel'}
                    aria-pressed={autoplayPaused}
                >
                    {autoplayPaused ? (
                        <svg aria-hidden="true" className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M6.3 3.8a1 1 0 011.5-.86l8.2 5.2a1 1 0 010 1.72l-8.2 5.2a1 1 0 01-1.5-.86V3.8z" />
                        </svg>
                    ) : (
                        <svg aria-hidden="true" className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M5.75 3.5A1.25 1.25 0 017 4.75v10.5a1.25 1.25 0 01-2.5 0V4.75A1.25 1.25 0 015.75 3.5zm8.5 0a1.25 1.25 0 011.25 1.25v10.5a1.25 1.25 0 01-2.5 0V4.75a1.25 1.25 0 011.25-1.25z" />
                        </svg>
                    )}
                </button>
            </div>
        </section>
    );
}
