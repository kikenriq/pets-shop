import Link from 'next/link';
import { ArrowRight, Truck } from 'lucide-react';

/**
 * The hero artwork is composed with the subject on the right and roughly the
 * left half left empty, so the copy sits straight on it — no scrim, which is
 * what the previous version needed and what flattened the image.
 *
 * Two crops of the same scene are shipped: 16:9 for wide screens and 4:3 for
 * everything narrower, chosen with <picture> so only one is ever downloaded.
 * On a phone neither crop leaves room for text beside the dog, so the art
 * drops below the copy as a rounded card instead of fighting it.
 */
export default function Hero() {
  return (
    <section className="relative isolate flex flex-col overflow-hidden bg-brand-500 pt-20 md:block md:min-h-[32rem] lg:min-h-[40rem]">
      <picture className="order-2 mx-[4%] mb-10 block aspect-[4/5] overflow-hidden rounded-3xl shadow-xl sm:aspect-[4/3] md:absolute md:inset-0 md:z-0 md:m-0 md:aspect-auto md:rounded-none md:shadow-none">
        <source
          media="(min-width: 1280px)"
          srcSet="/images/hero-wide-1600.webp 1600w, /images/hero-wide-2560.webp 2560w"
          sizes="100vw"
        />
        <img
          src="/images/hero-tall-1600.webp"
          srcSet="/images/hero-tall-1000.webp 1000w, /images/hero-tall-1600.webp 1600w"
          sizes="100vw"
          alt="A corgi licking its nose beside a bowl of kibble"
          fetchPriority="high"
          decoding="async"
          className="size-full object-cover object-right"
        />
      </picture>

      <div className="relative z-10 order-1 mx-auto flex w-[92%] max-w-7xl items-center py-10 md:min-h-[32rem] lg:min-h-[40rem]">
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
            <Link
              href="/products"
              className="group inline-flex items-center gap-2 rounded-full bg-ink px-8 py-3.5 font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-ink-soft"
            >
              Shop now
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/products?sale=1"
              className="inline-flex items-center rounded-full border-2 border-ink px-8 py-3.5 font-bold text-ink transition-colors duration-200 hover:bg-ink hover:text-white"
            >
              Up to 40% off
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
