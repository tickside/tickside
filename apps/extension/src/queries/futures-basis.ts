/** How a spread's sign reads (the mapping itself is core's `domain/futures`). */
/** 正價差 when futures trade above spot, 逆價差 below. */
export function basisLabel(points: number): '正價差' | '逆價差' | '平價' {
  if (points > 0) return '正價差'
  return points < 0 ? '逆價差' : '平價'
}
