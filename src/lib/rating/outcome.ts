/**
 * Result of one pairing in a finished online game, from `a`'s side:
 * 1 = a beat b, 0.5 = draw, 0 = a lost to b.
 *
 * The recorded `winner` is the authority, because the game decides it with
 * rules the scores alone don't show:
 *  - level scores go to the largest single territory (tiebreak), and
 *  - a resignation hands the win to the remaining player(s), whatever the score.
 * `final_scores` already include handicap.
 *
 * Between two players who both lost, the scores decide, with one exception:
 * a player who outscored the winner can only have resigned (the winner always
 * has the top score among players still in the game), so they rank below
 * everyone who stayed. The one blind spot is a resignation in the middle of a
 * turn (moved, no wall yet), where stored scores can lag the board by a move.
 *
 * With no seat recorded as winner ('draw', null, or anything unexpected) this
 * falls back to comparing scores, which was the old behaviour.
 */
export function pairOutcome(
  a: string,
  b: string,
  winner: string | null | undefined,
  scores: Record<string, number>,
  players: string[],
): 1 | 0.5 | 0 {
  const sa = scores[a] ?? 0;
  const sb = scores[b] ?? 0;
  const byScore = (): 1 | 0.5 | 0 => (sa > sb ? 1 : sa < sb ? 0 : 0.5);

  if (!winner || !players.includes(winner)) return byScore();
  if (a === winner) return 1;
  if (b === winner) return 0;

  const sw = scores[winner] ?? 0;
  const aResigned = sa > sw;
  const bResigned = sb > sw;
  if (aResigned && !bResigned) return 0;
  if (bResigned && !aResigned) return 1;
  return byScore();
}
