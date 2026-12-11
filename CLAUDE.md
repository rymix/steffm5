# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

STEF.FM is a Next.js web app: an immersive, retro hardware-styled music player for Mixcloud mixes. It is a single
application (not a library), deployed as a Next.js standalone server to Azure Web App.

## Essential Commands

- `npm run dev` - Start the dev server (Turbopack) on http://localhost:3000
- `npm run build` - Production build, then `post-build.js` copies `.next/static` and `public/` into `.next/standalone`
- `npm start` - Serve a production build
- `npm run typecheck` - TypeScript check (`tsc --noEmit`)
- `npm run lint` / `npm run lint:fix` - ESLint (flat config in `eslint.config.mjs`)
- `npm run format` / `npm run format:check` - Prettier
- `npm run stylelint` - Lint styled-components CSS
- `npm test` - Jest test suite
- `npm run check` - typecheck + lint + format check + tests (what CI runs before building)

Requires Node.js 22.13+ (CI uses Node 24). Use npm, not yarn: `package-lock.json` is the lockfile.

Note: `next build` no longer runs ESLint (removed in Next 16), so run `npm run lint` separately.

## Stack

- **Next.js 16** with the **Pages Router** (`pages/`), Turbopack, `output: "standalone"` (`next.config.ts`)
- **React 19**, **TypeScript 6** (strict)
- **styled-components 6** for all styling, with SSR via `pages/_document.tsx` and the SWC `compiler.styledComponents`
  transform. Use transient `$props` for styling-only props.
- **@mui/icons-material** for icons only (no other MUI components are used; `@mui/material` and Emotion are its peers)
- **fuse.js** for fuzzy search in `pages/api/search.ts`
- **Jest 30** + ts-jest + jsdom + Testing Library (`tests/`)

TypeScript 7 is not yet usable here: typescript-eslint, ts-jest and Next's tooling support TS < 6.1 / < 7.

## Architecture

### Directory layout
- `pages/` - `index.tsx` (main app), `player.tsx`, `_app.tsx` (providers), `_document.tsx` (styled-components SSR)
- `pages/api/` - read-only JSON API routes over the data in `db/`
- `db/` - JSON data files (`mixes.json`, `categories.json`, `backgrounds.json`, `backgroundCategories.json`) loaded
  by `db/index.ts`. Read-only; there is no database server. Files are read via `process.cwd()`, and Next's output
  tracing copies them into the standalone build.
- `components/` - grouped as `display/`, `layout/`, `modals/`, `pages/`, `player/`, `shared/`, `ui/`, `windows/`
- `contexts/` - React Context providers: `mixcloud`, `theme`, `modal`, `overlay`, plus `windowManager.tsx`.
  Most are built with `utils/contextFactory.tsx`.
- `hooks/` - custom hooks (dragging, keyboard controls, persisted state, wallpapers, track detection, etc.)
- `utils/`, `constants/` - helpers, theme colours, z-index scale
- `public/` - static assets, including self-hosted games (Tetris, Minesweeper, Solitaire, JSSpeccy ZX Spectrum
  emulator) embedded in draggable iframe windows

### Import paths
Absolute imports such as `components/...`, `contexts/...`, `hooks/...`, `utils/...`, `constants/...` and `db` are
defined in `tsconfig.json` `paths` (there is no `baseUrl`). New top-level folders must be added there **and** to
`jest.moduleNameMapper` in `package.json`.

### State
React Context only (no Zustand/Redux). User preferences persist to localStorage via `hooks/usePersistedState.ts` and
the theme context.

### React rules
- Call hooks unconditionally, before any early `return` (enforced by `react-hooks/rules-of-hooks`).
- For optional context, use a non-throwing hook (see `useOptionalWindowManager`) rather than try/catch around a hook.
- React 19: `useRef` requires an initial value, and `RefObject<T>` props should be typed `RefObject<T | null>`.

## Theme System

### Theme Modes
The application supports three theme modes:
- **light** - All UI elements use light theme
- **dark** - All UI elements use dark theme
- **mixed** - Panels/display use dark theme, modals/menus use light theme

Default mode is `mixed`. Theme preference is persisted in localStorage.

### Theme Helper Functions (`utils/themeHelpers.ts`)

**getPanelThemeMode(themeMode: ThemeMode): "light" | "dark"**
- Returns theme mode for main panels (mix/track display areas)
- Returns `"light"` only when theme is `"light"`
- Returns `"dark"` for both `"dark"` and `"mixed"` modes
- Use for: DisplayDevice, HomePage mobile screens, track lists

**getModalThemeMode(themeMode: ThemeMode): "light" | "dark"**
- Returns theme mode for modals and menus
- Returns `"light"` when theme is `"mixed"` or `"light"`
- Returns `"dark"` only when theme is `"dark"`
- Use for: BurgerMenu, modal dialogs

**getCategoryName(categoryCode: string): string**
- Maps category codes to display names
- Mappings:
  - `""` → "All Mixes"
  - `"aidm"` → "Adventures in Decent Music"
  - `"mpos"` → "My Pair of Shoes"
  - `"cocksoup"` → "Cock Soup"
  - `"special"` → "Special"
  - `"fav"` → "Favourites"
- Returns the code itself if not found in mapping

### Theme Implementation Guidelines

**Components that should ALWAYS use light mode (never themed):**
- MainPlayer wood panels and metal surfaces
- All dials (Volume, Category)
- Dial labels and text
- Button labels
- Metal control panels
- Logo plates and text

**Components that use theme:**
- DisplayDevice screen and content
- HomePage mobile screens
- BurgerMenu background and items
- Track lists and mix information cards
- Scrollbars

**Using transient props:**
Always use `$themeMode` (with dollar sign) to prevent React DOM warnings:
```typescript
interface ThemeProps {
  $themeMode: "light" | "dark";
}

const StyledComponent = styled.div<ThemeProps>`
  background: ${props => props.$themeMode === "dark" ? "#1a1a1a" : "#f5f5f5"};
`;

// Usage:
<StyledComponent $themeMode={panelThemeMode} />
```

### Category System

Categories are selected via the Category dial on MainPlayer. The dial has 6 positions:
- Position 0: "All" → `""` (empty string)
- Position 1: "Adv" → `"aidm"`
- Position 2: "Shoes" → `"mpos"`
- Position 3: "Cock" → `"cocksoup"`
- Position 4: "Spec" → `"special"`
- Position 5: "Fav" → `"fav"`

When displaying category names in UI, always use `getCategoryName(category)` to show full names.

## UI Component Patterns

### LED Indicators

**Play/Pause Button LED:**
- Green (solid) when playing
- Red (slowly flashing, 2s cycle) when paused/stopped
- Implemented in `components/ui/PlaybackButtons/styles.ts`

**Other Button LEDs:**
- Red when momentarily active (button press)
- Dark (#3a0000) when inactive

**Implementation Note:**
When using keyframes in styled-components v4+, must wrap with `css` helper:
```typescript
import styled, { css, keyframes } from "styled-components";

const myAnimation = keyframes`...`;

const Component = styled.div`
  ${props => props.animate && css`
    animation: ${myAnimation} 1s ease;
  `}
`;
```

### Responsive Design

Mobile breakpoint: `@media (max-width: 1024px)`

**CompactPlayer (mobile view):**
- Larger font sizes (20px vs 14px)
- Increased padding (16px vs 8px)
- Taller display area for better readability

**HomePage Mobile Layout:**
- Collapsible info panel with toggle
- Full-width mix cards
- Themed scrollable track list
- CompactControls at bottom

### Mix Information Display

Always show these fields when available:
- DJ name (`user.name`)
- Category (use `getCategoryName()`)
- Duration
- Release Date
- Upload date (`created_time`)
- Audio length (in minutes)
- Play count
- Tags (comma-separated)
- Notes

## Context and State Management

### Mixcloud Context
- `useMixcloud()` hook provides state and actions
- `state.isPlaying` - current playback state
- `state.position` - current position in seconds
- `state.duration` - total duration in seconds
- `state.filters.category` - current category filter
- `actions.getCurrentMix()` - get current mix data
- `actions.toggle()` - play/pause
- `actions.next()` / `actions.previous()` - navigation
- `actions.updateFilter()` / `actions.applyFilters()` - filtering

### Theme Context
- `useTheme()` hook provides theme state and actions
- `theme.state.mode` - current theme mode ("light" | "dark" | "mixed")
- `theme.actions.setTheme(mode)` - change theme mode
- Theme persisted to localStorage with key `"stef-fm-theme"`