# @judexlabs/quire-theme

Router-agnostic default documentation theme, accessible UI primitives, and typed slot system for Quire.

## What It Provides

- **Navigation Contract:** `QuireNavigationProvider`, `QuireLink`, and subpath-safe routing decoupled from any specific framework router.
- **Theme & Motion:** Neutral OKLCH design tokens (`@judexlabs/quire-theme/styles.css`), `Light` / `Dark` / `System` color mode provider, zero-flash `createThemeInitScript()`, and reduced-motion support.
- **MDX & UI Components:** Built-in `Aside`, `Badge`, `Card`, `CardGrid`, `Steps`, `Tabs`, `TabItem`, code blocks, and Pagefind `SearchDialog`.
- **Slot Architecture:** Nine typed layout slots (`HeaderBrand`, `HeaderActions`, `HeaderExtra`, `SidebarTop`, `SidebarBottom`, `DocHeaderBefore`, `DocFooterAfter`, `Footer`, `NotFound`).

## Requirements

- Node.js `>= 24.0.0`
- `react >= 19.0.0` and `react-dom >= 19.0.0`

## License

MIT
