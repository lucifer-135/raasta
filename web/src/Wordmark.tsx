/** The app's name. Its R is a road: the straight part is under water, so the yellow route goes round. */
export const Wordmark = () => (
  <p className="mark">
    <span className="wordmark" role="img" aria-label="Raasta">
      {/* The same R as in public/icon.svg, without the tile. */}
      <svg viewBox="16.5 8 34.7 48">
        <path className="route" d="M26 8h10a15.5 15.5 0 0 1 4.8 30.24L51.2 56H39.4L29 39V29h7a5.5 5.5 0 0 0 0-11H26z" />
        <path className="road" d="M16.5 8h10v32h-10z" />
        <path className="flood" d="M16.5 39.5c2.5 0 2.5-2.8 5-2.8s2.5 2.8 5 2.8V56h-10z" />
      </svg>
      <span>aasta</span>
    </span>
    <span lang="hi">रास्ता</span>
  </p>
)
