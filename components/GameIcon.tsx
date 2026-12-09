/**
 * Original genre-signalling icons. These are hand-drawn inline SVG - no
 * third-party game assets, no protected branding. Each one communicates what
 * the game is at a glance.
 */
export function GameIcon({ slug, className = "h-6 w-6" }: { slug: string; className?: string }) {
  switch (slug) {
    case "chess":
      // Crowned king piece on a board square
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M12 2.5l1.6 2.6L12 6.6l-1.6-1.5L12 2.5z" fill="currentColor" />
          <path
            d="M8.5 8h7l-1 3.5h-5L8.5 8z"
            fill="currentColor"
            opacity="0.85"
          />
          <path d="M9.5 12.5h5l1.2 5.5H8.3l1.2-5.5z" fill="currentColor" opacity="0.7" />
          <rect x="6.5" y="18.8" width="11" height="2.7" rx="1" fill="currentColor" />
        </svg>
      );
    case "match3":
      // Three racing gems with speed streaks
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M3 7h6M2 11h5M4 15h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.5" />
          <path d="M15.5 3.2l3.3 3.3-3.3 3.3-3.3-3.3 3.3-3.3z" fill="currentColor" />
          <path d="M15.5 10.4l3.3 3.3-3.3 3.3-3.3-3.3 3.3-3.3z" fill="currentColor" opacity="0.75" />
          <circle cx="19.4" cy="19.6" r="2.6" fill="currentColor" opacity="0.55" />
        </svg>
      );
    case "quiz":
      // Lightning buzzer + question mark
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M13.6 1.8L5.2 13.4h5.3L9.1 22.2l8.6-11.9h-5.4l1.3-8.5z" fill="currentColor" />
          <circle cx="19.4" cy="5.6" r="3.4" fill="currentColor" opacity="0.45" />
          <path
            d="M18.3 4.6c.1-.9.9-1.4 1.7-1.2.8.2 1.2 1 .9 1.7-.2.5-.9.8-1.2 1.2-.1.2-.1.4-.1.6"
            stroke="#0b0d10"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <circle cx="19.6" cy="8.1" r="0.7" fill="#0b0d10" />
        </svg>
      );
    case "pool":
      // The 8-ball with a cue stroke
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="10" cy="13.6" r="7.4" fill="currentColor" />
          <circle cx="10" cy="13.6" r="3.5" fill="#0b0d10" />
          <text
            x="10"
            y="16.4"
            textAnchor="middle"
            fontSize="5.4"
            fontWeight="700"
            fill="currentColor"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            8
          </text>
          <path d="M17.5 3.2l4.3 4.3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
          <path d="M16.2 6.4l2.6-2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.4" />
        </svg>
      );
    case "penalty":
      // Goal frame with a ball on the spot
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M3 4.5h18v9H3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M7.5 4.5v9M12 4.5v9M16.5 4.5v9M3 7.5h18M3 10.5h18" stroke="currentColor" strokeWidth="0.7" opacity="0.4" />
          <circle cx="12" cy="19" r="2.7" fill="currentColor" />
          <path d="M12 17.2l1 0.8-0.4 1.2h-1.2L11 18z" fill="#0b0d10" />
        </svg>
      );
    case "wordfrenzy":
      // Three letter tiles tumbling together
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2.5" y="7" width="8" height="8" rx="1.6" fill="currentColor" opacity="0.95" />
          <rect x="10.5" y="2.8" width="8" height="8" rx="1.6" fill="currentColor" opacity="0.7" />
          <rect x="13.5" y="12.2" width="8" height="8" rx="1.6" fill="currentColor" opacity="0.5" />
          <text x="6.5" y="13.4" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#0B0F14" fontFamily="ui-sans-serif, system-ui, sans-serif">W</text>
          <text x="14.5" y="9.2" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#0B0F14" fontFamily="ui-sans-serif, system-ui, sans-serif">F</text>
          <text x="17.5" y="18.6" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#0B0F14" fontFamily="ui-sans-serif, system-ui, sans-serif">Z</text>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
  }
}
