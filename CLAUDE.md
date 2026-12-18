# CLAUDE.md

Context for AI coding agents (Claude Code and similar) working in this repo.
Read this before changing anything; the README explains the *why* behind each rule.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 · Vitest · Netlify.
Node 22 (`.nvmrc`); Next 16 requires Node ≥ 20.9.

## Commands
| Command | Use |
|---|---|
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run lint` | ESLint (flat config — `next lint` no longer exists) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest, run once |
| `npm run build` | Production build (must pass before a PR) |
| `npm run db:setup` | Apply migrations and upsert the catalogue into `DATABASE_URL` |
| `npm run db:generate` | Generate a SQL migration after editing `db/schema.ts` |

A change is done only when `lint`, `typecheck`, `test` and `build` all pass — CI runs the same four on every push and PR.
Copy `.env.example` to `.env.local` for Stripe test keys; without them checkout answers 503 and everything else works.

## Where things live
- `app/` — routes: landing, `products/` (catalog), `products/[slug]/` (SSG detail), `cart/`
- `components/` — UI grouped by area: `layout`, `sections`, `catalog`, `product`, `cart`, `ui`
- `lib/` — **pure logic**: `filters.ts`, `cart.ts`, `checkout.ts`, `format.ts`, `types.ts`; `stripe.ts` is the only server-only module
- `app/api/` — route handlers: `checkout/` (creates the Stripe session), `webhooks/stripe/`
- `db/` — Drizzle schema, migrations, client (Postgres or PGlite) and queries; `catalog.ts` overlays live inventory
- `data/` — `catalog.ts` (11 product lines → 38 variants), `reviews.ts`
- `tests/` — Vitest specs for `lib/`, plus `db.test.ts` against in-memory PGlite

## Rules
1. **Business logic goes in `lib/` as pure functions, with tests.** No React, storage or clock in `lib/`. Components only wire state to these functions.
2. **Money is integer cents** (`priceCents: 1500`). Never floats, never formatted strings. Format only through `lib/format.ts`.
3. **Filters, sort and page live in the URL** (`?category=…&sort=…&page=…`), not in component state.
4. **Tax is computed on the subtotal**, not per line. Business constants (free-shipping threshold, tax rate, max per line) are exported from `lib/cart.ts` — reuse them.
5. **Stored carts are untrusted.** `parseStoredCart` must never throw; `resolveCart` re-validates against the catalog and stock on every read.
6. **Keep SSR and the client identical.** No `Math.random`, `Date.now` or `localStorage` during render; reviews are derived from a hash of the product id.
7. **Tailwind 4 is configured in CSS** (`@theme` in `app/globals.css`). There is no `tailwind.config.js`; use the `brand-*` scale, not raw `orange-*`.
8. **Icons:** `lucide-react` for UI; brand icons are inline SVGs in `components/ui/SocialIcons.tsx`.
9. **Accessibility is not optional:** one `<h1>` per page, `alt` on content images, `aria-label` on icon buttons, keyboard support for tabs, menus and drawers.
10. **Secrets never reach the client.** Stripe is only used through `lib/stripe.ts` (`server-only`, test keys only). Checkout requests carry ids and quantities; prices are recomputed in `lib/checkout.ts`, never trusted from the browser.
11. **Only the webhook proves payment.** The success page may confirm with Stripe, but fulfilment belongs in `app/api/webhooks/stripe`, after signature verification.
12. **Content in code, inventory in the database.** Price and stock come from `getLiveCatalogue()` whenever money is involved. Never edit an applied migration: change `db/schema.ts` and run `npm run db:generate`.
13. **Order recording stays idempotent and transactional** (`recordPaidOrder`). Re-seeding must never reset stock.

## Workflow
- Small, focused commits with Conventional Commit messages: `feat(cart): …`, `fix(netlify): …`, `chore: …`.
- One phase or feature per branch/PR; the PR says what changed, how it was verified, and what (if anything) an AI agent generated.
- Do not add dependencies without a reason written in the PR.
- Update the README's decisions section when a rule above changes.
