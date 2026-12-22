# Loading and navigation UX

## Navigation

`NavigationProgress` is mounted once in the root layout inside Suspense because it reads `useSearchParams()`. A document capture-phase listener starts progress before Next.js Link handlers can prevent the browser default. It ignores modifier clicks, downloads, external destinations, and same-URL clicks. `usePathname()` plus `useSearchParams()` completes progress after pathname or query state commits; `popstate` starts it for back and forward. Repeated navigations reuse the same indicator. A safety timeout clears interrupted/failed transitions. App Router has no universal navigation-start event, so direct future `router.push()` calls that do not originate from a clicked link are not detected at start; route commits still clear an active indicator. Wrap future programmatic navigation in a small app helper that starts progress, or add an explicit progress context. Browser tab loading UI is controlled by the browser and cannot be changed by the application.

Internal application navigation should use `next/link` or `useRouter` from `next/navigation`; external destinations may use normal browser navigation. No internal full document navigation was found in the audited app code.

## Skeletons and route loading

Reusable shapes live in `features/loading/skeletons.tsx`. They are decorative and hidden from assistive technology; each loading region exposes one concise status and `aria-busy`. The home skeleton mirrors hero, stats, latest cards, and CTA; listing mirrors the seven filters, results summary, 12 cards, and pagination; detail mirrors breadcrumbs, header/status, image gallery, report facts, map, and sidebar. Each page’s local Suspense boundary uses the same page-specific skeleton as its route fallback, so it does not mask that layout with a generic message. The new report page keeps a localized form-shaped fallback. Admin pages currently do not have async route-level skeletons; add one when an admin segment needs a streaming fallback.

Use the closest shape from the skeleton module, or add a page-shaped component there and export it from that segment's `loading.tsx` and any page-local Suspense boundary. Match the rendered card count, filter controls, image ratios, metadata hierarchy, and responsive grid. Keep stable image aspect ratios and use CSS animation that respects reduced motion.

## Images, forms, and uploads

Report images currently use same-origin API URLs and native lazy loading. Upload requests use `fetch` and the server storage adapter does not expose byte progress, so the report form reports the current photo as uploading without fabricated percentages. Successful uploads are stored on each photo; failures report an error and restore the submit button. The form values remain mounted after failure.

## Accessibility and limitations

The topbar is decorative and pointer-transparent. Skeletons do not create repeated screen-reader announcements. Reduced-motion users get static skeletons and immediate transitions. App Router pathname observation cannot expose precise route failure events, so a bounded timeout clears pending progress in exceptional cases. This app has no separate upload retry control; a failed submission can be retried from the form and already uploaded photos are retained.
