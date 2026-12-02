# Design variables

This is the theming CSS-variable reference for the client. It covers global theme colors and message-list theming: message palettes, message-local aliases and wallpaper inputs. Layout, typography, and widget-local variables are outside this reference.

## NeoGram shell theme

The NeoGram authentication and home shell use component-scoped `--neogram-*` custom properties in `src/components/auth/Auth.scss`. Each shell root defines the default NeoGram Neon palette; the `data-neogram-theme="dark"` and `data-neogram-theme="light"` selectors override those same properties locally. The variables inherit only within the NeoGram shell and do not replace Telegram's global theme palette. The document background, `color-scheme`, and browser `theme-color` metadata are set synchronously by the inline initialization in `index.html`, then kept in sync by `src/neogram.ts` when the user changes themes.

| Variable | Purpose | NeoGram Neon | Dark | Light | Scope |
| --- | --- | --- | --- | --- | --- |
| `--neogram-bg` | Shell base and gradient background | `#100b1f` | `#151515` | `#f5f5f7` | `.neogram-auth`, `.neogram-home` |
| `--neogram-surface` | Cards and navigation surface | `rgba(31, 23, 49, 0.78)` | `rgba(38, 38, 38, 0.9)` | `rgba(255, 255, 255, 0.84)` | `.neogram-auth`, `.neogram-home` |
| `--neogram-text` | Primary shell text | `#f7f2ff` | `#f4f4f4` | `#20192a` | `.neogram-auth`, `.neogram-home` |
| `--neogram-muted` | Secondary shell text | `#a79ab8` | `#a3a3a3` | `#746b7e` | `.neogram-auth`, `.neogram-home` |
| `--neogram-accent` | NeoGram accent, selection and icon color | `#bb8cff` | `#9f8aff` | `#7345c8` | `.neogram-auth`, `.neogram-home` |
| `--neogram-border` | Subtle shell boundaries | `rgba(212, 180, 255, 0.2)` | `rgba(255, 255, 255, 0.12)` | `rgba(85, 59, 120, 0.14)` | `.neogram-auth`, `.neogram-home` |

These component variables are not aliases to the Telegram palette. Safe-area insets use the browser-provided `env(safe-area-inset-*)` values directly and are not custom properties.

## Telegram global and message variables

The remaining reference below documents Telegram theme colors and message-list theming. Stylesheet fallbacks come from [variables](src/styles/_variables.scss). Initialization overlays [light/dark base colors](src/styles/themes.json), then the [runtime palette](src/util/theme.ts). Additional groups include peer colors, glass surfaces, message palettes, message-local aliases, compatibility colors and wallpaper inputs.

## Reading the tables

- **Light / Dark** are the initialized built-in theme values with no server theme, using the generic platform defaults. They are not a guarantee about a selected server theme.
- **CSS alias** means the declaration contains a live `var(...)` reference. **CSS-derived** means an expression reads other variables. **No CSS alias** means an independent literal or computed value.
- Custom properties normally inherit from the parent element. The reference column describes dependencies between variables, not just parent-to-child inheritance.

## Global variables

See the existing detailed theme variable reference in Git history or repository design docs; NeoGram's added theme variables are fully enumerated above.

## NeoGram chat surface

The Screen 2 chat list, story ribbon, message bubbles and transaction cards use the existing `--neogram-*` shell palette and do not introduce additional custom properties. Their styles live in `src/components/auth/NeoGramChats.module.scss`; selected rows, story rings and outgoing bubbles derive colors from `--neogram-accent`, while surfaces inherit the current shell theme.

## NeoGram profile and appearance builder

Screen 3 uses the same inherited shell variables without adding custom properties. Profile layouts, four display modes, dual level meters, themed profile banners, payment dialog and the appearance constructor are scoped to `NeoGramProfile.module.scss`. Nature-set particle animations are mounted only with the profile view and paused when the document is hidden; reduced-motion preferences disable the effects. `--neogram-accent`, `--neogram-bg`, `--neogram-surface`, `--neogram-text`, `--neogram-muted`, and `--neogram-border` remain inherited aliases from the active shell theme.
