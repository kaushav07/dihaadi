import type { LandmarkIcon } from "../map/landmarks";

/**
 * Little toy drawings for the diorama map's landmarks, in map units, standing on (0, 0) and
 * about 26 units tall. Windows marked `mb-win` light up at night.
 */
const K = { stroke: "#000", "stroke-width": 2, "stroke-linejoin": "round" } as const;

export function LandmarkArt({ icon }: { icon: LandmarkIcon }) {
  switch (icon) {
    case "gate":
      return (
        <>
          <rect x={-11} y={-22} width={22} height={22} fill="#e9c9a0" {...K} />
          <path d="M-5 0v-11a5 5 0 0 1 10 0V0" fill="#3b2a1a" />
          <rect x={-13} y={-26} width={26} height={5} fill="#d9b07c" {...K} />
          <rect x={-6} y={-16} width={12} height={3} class="mb-win" />
        </>
      );
    case "fort":
      return (
        <>
          <rect x={-16} y={-14} width={32} height={14} fill="#c0442c" {...K} />
          {[-12, 0, 12].map((a) => (
            <path key={a} d={`M${a - 4} -14q4-8 8 0z`} fill="#f2e6d0" stroke="#000" stroke-width={1.5} />
          ))}
          <rect x={-3} y={-8} width={6} height={8} fill="#3b1a10" />
        </>
      );
    case "minar":
      return (
        <>
          <path d="M-6 0l2-34h8l2 34z" fill="#c86b3c" {...K} />
          {[-9, -18, -27].map((y) => (
            <rect key={y} x={-6} y={y} width={12} height={2.5} fill="#f2d3a0" />
          ))}
        </>
      );
    case "lotus":
      return (
        <>
          {[-24, -12, 0, 12, 24].map((a) => (
            <path
              key={a}
              d="M0 0q-8-12 0-22q8 10 0 22z"
              fill="#fdfdf5"
              stroke="#000"
              stroke-width={1.5}
              transform={`rotate(${a})`}
            />
          ))}
        </>
      );
    case "temple":
      return (
        <>
          <rect x={-14} y={-10} width={28} height={10} fill="#f0b27a" {...K} />
          <path d="M-8 -10a8 8 0 0 1 16 0z" fill="#f6c88f" {...K} />
          <rect x={-1} y={-24} width={2} height={6} fill="#000" />
          <rect x={-10} y={-7} width={20} height={2.5} class="mb-win" />
        </>
      );
    case "tomb":
      return (
        <>
          <rect x={-12} y={-9} width={24} height={9} fill="#c0442c" {...K} />
          <path d="M-7 -9a7 8 0 0 1 14 0z" fill="#f2e6d0" {...K} />
        </>
      );
    case "towers":
      return (
        <>
          {(
            [
              [-13, 30],
              [-4, 40],
              [6, 26],
            ] as const
          ).map(([a, h]) => (
            <g key={a}>
              <rect x={a} y={-h} width={9} height={h} fill="#8fd3ff" {...K} />
              {Array.from({ length: Math.floor((h - 6) / 6) }, (_, i) => (
                <rect key={i} x={a + 2} y={-h + 5 + i * 6} width={5} height={2} class="mb-win" />
              ))}
            </g>
          ))}
        </>
      );
    case "mall":
      return (
        <>
          <rect x={-16} y={-16} width={32} height={16} rx={2} fill="#ff8fb3" {...K} />
          <rect x={-16} y={-20} width={32} height={5} fill="#ff3d81" {...K} />
          <rect x={-12} y={-11} width={24} height={3} class="mb-win" />
          <rect x={-4} y={-7} width={8} height={7} fill="#3b1a2a" />
        </>
      );
    case "park":
      return (
        <>
          <ellipse cx={0} cy={-4} rx={16} ry={7} fill="#49b6d6" {...K} />
          <circle cx={-10} cy={-12} r={5} fill="#3f8f3a" {...K} />
          <circle cx={9} cy={-13} r={6} fill="#5fa44f" {...K} />
          <circle cx={4} cy={-6} r={2.2} fill="#fff" />
        </>
      );
    case "track":
      return (
        <>
          <path d="M-16 -4c0-10 10-14 16-8s16 2 16 8-10 8-16 4-16 6-16-4z" fill="none" stroke="#000" stroke-width={6} />
          <path
            d="M-16 -4c0-10 10-14 16-8s16 2 16 8-10 8-16 4-16 6-16-4z"
            fill="none"
            stroke="#e8e2d0"
            stroke-width={3}
          />
          <path d="M14 -22v14" stroke="#000" stroke-width={2} />
          <path d="M14 -22h8v5h-8z" fill="#fff" stroke="#000" stroke-width={1.5} />
        </>
      );
  }
}
