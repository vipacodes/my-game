# ArenaHub design guide

ArenaHub should feel like a **competitive broadcast desk for games**: energetic where play is happening, calm everywhere that helps players choose, compare, or navigate.

## Visual system

- **Canvas and chrome:** use the existing near-white page canvas (`#F2F3F5`), white surfaces, charcoal (`#191923`) for the global navigation and high-contrast arenas, and quiet neutral borders (`#D8DAE2`).
- **Primary action accent:** use chartreuse (`#D5F26E`) with dark ink (`#171821`) for the main action or selected state. Do not use chartreuse as small text on a light background.
- **Color discipline:** keep UI chrome neutral. Let real game imagery and game-specific play surfaces carry richer colors. Avoid layering unrelated purple, emerald, gold, and glossy gradients on generic cards and controls.
- **Typography:** use Barlow for interface copy and Barlow Condensed for display headings. Keep body copy readable; use compact text only for secondary metadata.
- **Surfaces:** prefer clear borders and restrained shadows over stacked gradients, metallic frames, glows, and bevels. One prominent visual moment per section is enough.
- **Game identity:** the actual game board may use materials and colors that belong to that game. Do not flatten a chessboard, pool table, or puzzle into generic product chrome.

## Layout and interaction

- Design mobile-first. At narrow widths, use stacked cards rather than wide tables that force horizontal scrolling.
- Make all primary controls at least 44px high, label icon-only controls, preserve visible keyboard focus, and keep status meaning available in text rather than color alone.
- Keep headings, labels, and actions consistent across routes. Do not add a new accent color for each component or game category.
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
- Test reduced-motion behavior and ensure no carousel or tab changes itself while a player is reading.
- Run `npm run build`, `npm test`, and targeted lint checks for changed files. Treat the existing repository-wide lint debt separately from a feature-level lint result.
