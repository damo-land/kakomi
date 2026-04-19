/**
 * Glicko-2 rating system implementation.
 *
 * References:
 * - http://www.glicko.net/glicko/glicko2.pdf
 * - Mark Glickman's Glicko-2 paper
 *
 * Rating scale: Glicko-2 internally uses mu/phi (scaled),
 * but we store/display on the Glicko-1 scale (centered at 1500).
 */

const TAU = 0.5; // System constant — constrains volatility change
const EPSILON = 0.000001;
const SCALE = 173.7178; // Glicko-2 scaling factor (400/ln(10))

export interface GlickoPlayer {
  rating: number;     // Glicko-1 scale (e.g. 1500)
  rd: number;         // Rating deviation (e.g. 350)
  volatility: number; // Volatility (e.g. 0.06)
}

export interface GlickoResult {
  opponent: GlickoPlayer;
  score: number; // 1 = win, 0.5 = draw, 0 = loss
}

// Convert from Glicko-1 to Glicko-2 scale
function toGlicko2(rating: number): number {
  return (rating - 1500) / SCALE;
}

function toGlicko2RD(rd: number): number {
  return rd / SCALE;
}

// Convert back to Glicko-1 scale
function fromGlicko2(mu: number): number {
  return mu * SCALE + 1500;
}

function fromGlicko2RD(phi: number): number {
  return phi * SCALE;
}

// g(phi) function
function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

// E(mu, mu_j, phi_j) — expected score
function E(mu: number, muJ: number, phiJ: number): number {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

/**
 * Update a player's rating after one or more games.
 */
export function glicko2Update(
  player: GlickoPlayer,
  results: GlickoResult[],
): GlickoPlayer {
  const mu = toGlicko2(player.rating);
  const phi = toGlicko2RD(player.rd);
  const sigma = player.volatility;

  // Step 1: If no results, just increase RD for rating period
  if (results.length === 0) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return {
      rating: player.rating,
      rd: Math.min(fromGlicko2RD(phiStar), 350),
      volatility: sigma,
    };
  }

  // Step 2: Compute v (estimated variance)
  let vInv = 0;
  for (const result of results) {
    const muJ = toGlicko2(result.opponent.rating);
    const phiJ = toGlicko2RD(result.opponent.rd);
    const gJ = g(phiJ);
    const eJ = E(mu, muJ, phiJ);
    vInv += gJ * gJ * eJ * (1 - eJ);
  }
  const v = 1 / vInv;

  // Step 3: Compute delta
  let deltaSum = 0;
  for (const result of results) {
    const muJ = toGlicko2(result.opponent.rating);
    const phiJ = toGlicko2RD(result.opponent.rd);
    const gJ = g(phiJ);
    const eJ = E(mu, muJ, phiJ);
    deltaSum += gJ * (result.score - eJ);
  }
  const delta = v * deltaSum;

  // Step 4: Compute new volatility using Illinois algorithm
  const a = Math.log(sigma * sigma);
  const phiSq = phi * phi;
  const deltaSq = delta * delta;

  function f(x: number): number {
    const ex = Math.exp(x);
    const num1 = ex * (deltaSq - phiSq - v - ex);
    const denom1 = 2 * (phiSq + v + ex) * (phiSq + v + ex);
    const num2 = x - a;
    const denom2 = TAU * TAU;
    return num1 / denom1 - num2 / denom2;
  }

  let A = a;
  let B: number;

  if (deltaSq > phiSq + v) {
    B = Math.log(deltaSq - phiSq - v);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0) {
      k++;
    }
    B = a - k * TAU;
  }

  let fA = f(A);
  let fB = f(B);

  while (Math.abs(B - A) > EPSILON) {
    const C = A + (A - B) * fA / (fB - fA);
    const fC = f(C);

    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }

    B = C;
    fB = fC;
  }

  const newSigma = Math.exp(A / 2);

  // Step 5: Update rating deviation
  const phiStar = Math.sqrt(phiSq + newSigma * newSigma);

  // Step 6: Update rating and RD
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * deltaSum;

  return {
    rating: fromGlicko2(newMu),
    rd: Math.min(fromGlicko2RD(newPhi), 350), // Cap RD at 350
    volatility: newSigma,
  };
}

/**
 * Get a default new player rating.
 */
export function defaultRating(): GlickoPlayer {
  return {
    rating: 1000,
    rd: 350,
    volatility: 0.06,
  };
}

/**
 * Calculate expected outcome between two players.
 * Returns probability of player 1 winning.
 */
export function expectedScore(player: GlickoPlayer, opponent: GlickoPlayer): number {
  const mu = toGlicko2(player.rating);
  const muJ = toGlicko2(opponent.rating);
  const phiJ = toGlicko2RD(opponent.rd);
  return E(mu, muJ, phiJ);
}
