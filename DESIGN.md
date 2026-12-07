# ArenaHub design guide

ArenaHub is a **members' games club printed like a tournament programme**: chalk paper, felt green, ink, brass, and one signal lime. Calm and editorial where players choose, dense and precise where play is happening.

## Visual system

- **Canvas and chrome:** warm chalk paper (`#f2efe6`) page, off-white programme sheets (`#fffdf8`), ink text (`#14171c`), and quiet paper borders (`#d6cfbe`). The sticky header is paper with a 3px felt-green rule (`#10382b`); it is not a dark navigation bar.
- **Brand accents:** felt green (`#10382b` / `#1a5240`) is the primary action and selected state. Signal lime (`#c9f04b`) is reserved for matchpoint calls to action and live status. Brass (`#c2944a`, soft `#f0dfb8`) marks entry fees and rewards. Clay (`#c9553a`) marks destructive or error states.
- **Colour discipline:** chrome stays paper, ink and green. Let game imagery and game-specific play surfaces carry richer colour. Do not add a new accent per component or game category.
- **Typography:** DM Serif Display (`font-display`) for headlines only, Barlow (`font-sans`) for interface copy, Barlow Condensed (`font-data` / `.club-stat`) for numerals, clocks and scores. Use `.club-kicker` (sentence case, short lime bar) instead of ALL-CAPS eyebrows.
- **Surfaces:** `.club-card` for programme sheets, `.club-panel` for the dark felt hero and closing calls to action, `.club-rule` for section hairlines. Prefer clear borders and restrained shadows over stacked gradients, metallic frames, glows and bevels. One prominent visual moment per section is enough.
- **Game identity:** the actual game board may use materials and colours that belong to that game. Do not flatten a chessboard, pool table or puzzle into generic product chrome.

## Components

- `.club-solid` — ink primary button.
- `.club-matchpoint` — lime matchpoint button, one per section at most.
- `.club-ghost` — quiet outline action.
- `.club-field` — paper-tinted form input with green focus ring.
- `.club-stat` — condensed tabular numerals.
- `.club-enter` / `.club-enter-late` — one orchestrated page entrance, disabled by `prefers-reduced-motion`.

## Layout and interaction

- Design mobile-first. At narrow widths, use stacked cards rather than wide tables that force horizontal scrolling.
- Make all primary controls at least 44px high, label icon-only controls, preserve visible keyboard focus, and keep status meaning available in text rather than colour alone.
- Keep headings, labels and actions consistent across routes.
- Motion should explain a state change, stay brief for frequent interactions, and respect `prefers-reduced-motion`. Do not auto-advance content that a player may be reading.
- Keep existing platform capabilities unless a change is deliberate. If a design guideline conflicts with a product feature (for example, a promotional carousel), preserve the feature in the least distracting accessible form and surface the trade-off for review.

## Dashboard hierarchy

1. Player context and wallet status.
2. One clear featured game or event, with user-controlled navigation if there are multiple.
3. The game launcher and the next useful action.
4. Open tournaments and rooms, with useful filters and concise empty states.

Avoid empty promotional placeholders in the player-facing interface. Show sponsored content when a real, clearly labelled campaign is configured.

## Quality checks

- Review at approximately 390px and 1440px widths; confirm there is no accidental page-level horizontal overflow.
- Check a keyboard-only path through navigation, filters, game actions, and featured content.
- Test reduced-motion behaviour and ensure no carousel or tab changes itself while a player is reading.
- Run `npm run build`, `npm test`, and targeted lint checks for changed files. Treat the existing repository-wide lint debt separately from a feature-level lint result.
