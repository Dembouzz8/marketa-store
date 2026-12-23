export function MuseAwning({ light = false }: { light?: boolean }) {
  return (
    <svg className={`muse-awning ${light ? "muse-awning-light" : ""}`} viewBox="0 0 76 20" aria-hidden="true">
      <path className="muse-awning-green" d="M8 2h10l-4 12H2zM28 2h10v12H26zM48 2h10l4 12H50z" />
      <path className="muse-awning-gold" d="M18 2h10l-2 12H14zM38 2h10l2 12H38zM58 2h10l6 12H62z" />
      {[8, 20, 32, 44, 56, 68].map((cx, index) => (
        <circle key={cx} className={index % 2 ? "muse-awning-gold" : "muse-awning-green"} cx={cx} cy="14" r="6" />
      ))}
    </svg>
  )
}
