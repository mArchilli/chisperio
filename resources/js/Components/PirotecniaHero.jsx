export default function PirotecniaHero() {
    return (
        <section className="relative isolate overflow-hidden border-b border-[#6000ca]/10 bg-[#1c1b1b]">
            <picture className="absolute inset-0 -z-10">
                <source media="(max-width: 767px)" srcSet="/images/banner-catalogo-mobile.png" />
                <img
                    src="/images/banner-catalogo-desktop.png"
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover object-center"
                    fetchpriority="high"
                    draggable={false}
                />
            </picture>
            <div
                className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/60 to-black/40 md:bg-gradient-to-r md:from-black/85 md:via-black/55 md:to-black/15"
                aria-hidden="true"
            />
            <div className="flex min-h-[340px] flex-col justify-end px-3 py-9 sm:px-4 md:min-h-[380px] md:py-11 xl:py-12">
                <div className="max-w-4xl">
                    <h1 className="text-[clamp(2rem,6.5vw,4.75rem)] font-black uppercase leading-[0.94] tracking-tight text-white">
                        Catálogo de <span className="text-[#8f32ff] [text-shadow:0_2px_28px_rgba(143,50,255,0.6)]">fuegos artificiales</span>
                    </h1>
                </div>
            </div>
        </section>
    );
}
