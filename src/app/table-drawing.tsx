/** A table seen from above. Stands in for a Venue's photo. */
export function TableDrawing({ isSnooker }: { isSnooker: boolean }) {
  return (
    <svg viewBox="0 0 320 180" aria-hidden className="block w-full rounded-lg bg-baize-pale">
      <rect x="40" y="30" width="240" height="120" rx="8" className="fill-baize-deep" />
      <rect x="49" y="39" width="222" height="102" className="fill-baize" />
      {[50, 160, 270].flatMap((x) =>
        [40, 140].map((y) => (
          <circle key={`${x} ${y}`} cx={x} cy={y} r="6" className="fill-ink" />
        )),
      )}
      <g className="fill-none stroke-baize-soft" strokeWidth="1.5">
        <path d="M95 39v102" />
        {isSnooker && <path d="M95 73a17 17 0 0 0 0 34" />}
      </g>
    </svg>
  );
}
