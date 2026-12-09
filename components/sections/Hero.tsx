import Link from 'next/link';
import { ArrowRight, Truck } from 'lucide-react';

/**
 * The artwork reserves the left half of the frame for copy, so the copy sits
 * straight on it — no scrim, which is what the old hero needed and what
 * flattened the image.
 *
 * Three crops of the same scene ship as WebP, picked with <picture> media
 * queries so exactly one is ever downloaded. The portrait one is not a crop
 * but a recomposition: on a phone, any vertical slice of the 16:9 either
 * shows the dog with nowhere for the headline or leaves room with no dog, so
 * the art is anchored to the bottom and its own background is extended
 * upward. The top rows of the source are flat to within a unit or two, so
 * the extension is the artwork's gradient continued, not invented.
 */
export default function Hero() {
  return (
    <section className="relative isolate flex min-h-[48rem] items-start overflow-hidden bg-brand-500 pt-24 sm:min-h-[44rem] sm:items-center md:min-h-[32rem] md:pt-20 lg:min-h-[40rem]">
      <picture className="absolute inset-0 -z-10 block">
        <source
          media="(min-width: 1280px)"
          srcSet="/images/hero-wide-1600.webp 1600w, /images/hero-wide-2560.webp 2560w"
          sizes="100vw"
        />
        <source
          media="(min-width: 768px)"
          srcSet="/images/hero-tall-1000.webp 1000w, /images/hero-tall-1600.webp 1600w"
          sizes="100vw"
        />
        <img
          src="/images/hero-portrait-1200.webp"
          srcSet="/images/hero-portrait-800.webp 800w, /images/hero-portrait-1200.webp 1200w"
          sizes="100vw"
          alt="A corgi licking its nose beside a bowl of kibble"
          fetchPriority="high"
          decoding="async"
          className="size-full object-cover object-right"
        />
      </picture>

      <div className="mx-auto w-[92%] max-w-7xl py-10">
        <div className="max-w-md lg:max-w-lg">
          <p className="inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-white">
            <Truck className="size-3.5" aria-hidden="true" />
            Free shipping over $50
          </p>

          <h1 className="mt-5 font-display text-5xl leading-[0.95] tracking-wide text-white sm:text-6xl lg:text-7xl">
            High Quality
            <span className="mt-1 block">Pet Food</span>
          </h1>

          {/*
            Ink rather than white: white on this orange lands at about 3:1,
            which carries a large display headline but not a line of body copy.
          */}
          <p className="mt-5 max-w-sm text-lg font-semibold text-ink">
            Food, toys and care for dogs, cats, birds and fish.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            {/* px-6 below sm: at 375px the two pills overflowed the row and
                the second wrapped down onto the dog's ear. */}
            <Link
              href="/products"
              className="group inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3.5 font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-ink-soft sm:px-8"
            >
              Shop now
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/products?sale=1"
              className="inline-flex items-center rounded-full border-2 border-ink px-6 py-3.5 font-bold text-ink transition-colors duration-200 hover:bg-ink hover:text-white sm:px-8"
            >
              Up to 40% off
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
