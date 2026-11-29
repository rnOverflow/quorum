/** Animated system diagram. Pure SVG + SMIL, so it needs no client JS and can't hydration-mismatch. */
const Node = ({ x, y, w = 150, h = 74, title, sub, tone }: { x: number; y: number; w?: number; h?: number; title: string; sub: string; tone: string }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="14" fill="#10131b" stroke={tone} strokeOpacity=".55" />
    <rect x={x} y={y} width={w} height="4" rx="2" fill={tone} opacity=".9" />
    <text x={x + w / 2} y={y + 33} textAnchor="middle" fill="#eef1f7" fontSize="13.5" fontWeight="600">{title}</text>
    <text x={x + w / 2} y={y + 52} textAnchor="middle" fill="#8d96ab" fontSize="10.5">{sub}</text>
  </g>
);
const Packet = ({ path, dur, begin = 0, color }: { path: string; dur: number; begin?: number; color: string }) => (
  <circle r="4.5" fill={color}><animateMotion dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite" path={path} /><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.85;1" dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite" /></circle>
);

export function Architecture() {
  const fwd = 'M 190 135 L 270 135', mid = 'M 420 135 L 520 135', db = 'M 670 135 L 750 135';
  const rt = 'M 825 172 C 825 300, 595 300, 595 172', rt2 = 'M 595 172 C 595 330, 115 330, 115 172';
  return (
    <svg viewBox="0 0 930 370" className="w-full" role="img" aria-label="Architecture: browser, Vercel, Supabase API, Postgres, with realtime broadcast flowing back">
      <defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#ffffff" fillOpacity=".06" /></pattern></defs>
      <rect width="930" height="370" fill="url(#dots)" rx="16" />
      {[fwd, mid, db].map((p) => <path key={p} d={p} stroke="#2b3243" strokeWidth="2" strokeDasharray="4 5" fill="none" />)}
      <path d={rt} stroke="#3ee6b0" strokeOpacity=".35" strokeWidth="2" fill="none" strokeDasharray="4 5" /><path d={rt2} stroke="#3ee6b0" strokeOpacity=".35" strokeWidth="2" fill="none" strokeDasharray="4 5" />
      <Node x={40} y={98} title="Browser" sub="React · Motion · drag-to-book" tone="#7c6cff" />
      <Node x={270} y={98} title="Vercel" sub="Next.js · middleware · /api/lab" tone="#e5e7eb" w={150} />
      <Node x={520} y={98} title="Supabase API" sub="Auth · PostgREST · Realtime" tone="#3ecf8e" />
      <Node x={750} y={98} title="Postgres 16" sub="constraints · RLS · RPCs" tone="#38bdf8" w={150} />
      {[0, 0.9, 1.8].map((b) => <Packet key={b} path={fwd} dur={1.6} begin={b} color="#7c6cff" />)}
      {[0.3, 1.2, 2.1].map((b) => <Packet key={b} path={mid} dur={1.6} begin={b} color="#7c6cff" />)}
      {[0.6, 1.5, 2.4].map((b) => <Packet key={b} path={db} dur={1.6} begin={b} color="#7c6cff" />)}
      {[0, 2].map((b) => <Packet key={b} path={rt} dur={3.2} begin={b} color="#3ee6b0" />)}{[1, 3].map((b) => <Packet key={b} path={rt2} dur={3.2} begin={b} color="#3ee6b0" />)}
      <text x="230" y="118" textAnchor="middle" fill="#667088" fontSize="10">HTTPS</text>
      <text x="470" y="118" textAnchor="middle" fill="#667088" fontSize="10">rpc()</text>
      <text x="710" y="118" textAnchor="middle" fill="#667088" fontSize="10">SQL</text>
      <text x="470" y="318" textAnchor="middle" fill="#3ee6b0" fontSize="11">trigger → realtime.send() → broadcast “avail:YYYY-MM-DD” → every open browser</text>
      <g fontSize="10" fill="#8d96ab"><circle cx="48" cy="352" r="4" fill="#7c6cff" /><text x="58" y="356">write path</text><circle cx="140" cy="352" r="4" fill="#3ee6b0" /><text x="150" y="356">live updates (fan-out)</text></g>
    </svg>
  );
}
