import { createDeck, deal, shuffle } from './deck';
import { evaluateHand3, evaluateHand5, compareEvaluations } from './poker';
import { validateArrangement } from './validation';
import { calculateRoundScores } from './scoring';
import { Card, Player, PlayerArrangement, Suit, Value } from './types';

const S: Record<string, Suit> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const V: Record<string, Value> = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
const hand = (s: string): Card[] => s.split(' ').map((id) => ({ id, value: V[id[0]], suit: S[id[1]] }));

describe('deck', () => {
  it('has 52 unique cards', () => {
    const d = createDeck();
    expect(d).toHaveLength(52);
    expect(new Set(d.map((c) => c.id)).size).toBe(52);
  });
  it('deals 13 distinct cards per player without overlap', () => {
    const hands = deal(4);
    expect(hands.every((h) => h.length === 13)).toBe(true);
    expect(new Set(hands.flat().map((c) => c.id)).size).toBe(52);
  });
  it('shuffle keeps elements and does not mutate input', () => {
    const a = [1, 2, 3, 4, 5];
    const b = shuffle(a);
    expect(a).toEqual([1, 2, 3, 4, 5]);
    expect([...b].sort()).toEqual(a);
  });
});

describe('evaluateHand5', () => {
  it.each([
    ['royal-flush', 'As Ks Qs Js Ts'],
    ['straight-flush', '9h 8h 7h 6h 5h'],
    ['four-of-a-kind', '9s 9h 9d 9c 2s'],
    ['full-house', '3s 3h 3d 8c 8s'],
    ['flush', 'As 9s 7s 4s 2s'],
    ['straight', '9s 8h 7d 6c 5s'],
    ['three-of-a-kind', '7s 7h 7d Kc 2s'],
    ['two-pair', 'Js Jh 4d 4c As'],
    ['pair', 'Qs Qh 8d 4c 2s'],
    ['high-card', 'As Kh 8d 4c 2s'],
  ])('detects %s', (rank, cards) => {
    expect(evaluateHand5(hand(cards)).rank).toBe(rank);
  });
  it('treats A-2-3-4-5 as a straight with 5 high', () => {
    const e = evaluateHand5(hand('As 2h 3d 4c 5s'));
    expect(e.rank).toBe('straight');
    expect(e.tiebreaker).toEqual([5]);
  });
  it('steel wheel is a straight flush, not royal', () => {
    expect(evaluateHand5(hand('As 2s 3s 4s 5s')).rank).toBe('straight-flush');
  });
  it('does not treat Q-K-A-2-3 as a straight', () => {
    expect(evaluateHand5(hand('Qs Kh As 2d 3c')).rank).toBe('high-card');
  });
  it('rejects wrong card count', () => {
    expect(() => evaluateHand5(hand('As Ks'))).toThrow();
    expect(() => evaluateHand3(hand('As Ks'))).toThrow();
  });
});

describe('compareEvaluations', () => {
  const cmp = (a: string, b: string) => compareEvaluations(evaluateHand5(hand(a)), evaluateHand5(hand(b)));
  it('higher rank wins', () => expect(cmp('9s 9h 9d 9c 2s', '3s 3h 3d 8c 8s')).toBeGreaterThan(0));
  it('wheel straight loses to 6-high straight', () => expect(cmp('As 2h 3d 4c 5s', '2s 3h 4d 5c 6s')).toBeLessThan(0));
  it('kickers break pair ties', () => expect(cmp('Qs Qh Ad 4c 2s', 'Qd Qc Kd 4h 2h')).toBeGreaterThan(0));
  it('two pair compares higher pair first', () => expect(cmp('Ks Kh 2d 2c 3s', 'Qs Qh Jd Jc As')).toBeGreaterThan(0));
  it('identical ranks tie regardless of suit', () => expect(cmp('As Kh 8d 4c 2s', 'Ad Kc 8h 4s 2d')).toBe(0));
  it('three-card pair beats high card', () => {
    expect(compareEvaluations(evaluateHand3(hand('2s 2h 3d')), evaluateHand3(hand('As Kh Qd')))).toBeGreaterThan(0);
  });
});

const arr = (top: string, middle: string, bottom: string): PlayerArrangement => ({ top: hand(top), middle: hand(middle), bottom: hand(bottom) });

describe('validateArrangement', () => {
  it('accepts bottom >= middle >= top', () => {
    expect(validateArrangement(arr('2s 2h 5d', '3s 3h 3d 8c 9s', 'As Ks Qs Js Ts')).valid).toBe(true);
  });
  it('rejects bottom weaker than middle', () => {
    expect(validateArrangement(arr('2s 3h 5d', 'As Ks Qs Js Ts', '3s 3h 4d 8c 9s')).valid).toBe(false);
  });
  it('rejects middle weaker than top', () => {
    expect(validateArrangement(arr('Ks Kh 5d', '2s 3h 4d 8c 9s', '3s 3h 3d 8c 9s')).valid).toBe(false);
  });
  it('rejects wrong row sizes', () => {
    expect(validateArrangement({ top: hand('2s 3h'), middle: hand('2s 3h 4d 8c 9s'), bottom: hand('2s 3h 4d 8c 9s') }).error).toMatch(/atas/);
  });
});

const player = (id: number, a: PlayerArrangement | null): Player => ({ id, name: `p${id}`, isAI: false, hand: [], arrangement: a, score: 0, totalScore: 0 });

describe('calculateRoundScores', () => {
  const strong = arr('Ks Kh 5d', 'As Ah Ad 8c 9s', 'Ts Th Td Tc 2s');
  const weak = arr('2s 3h 5d', '3s 4h 6d 8c Js', '4s 5h 7d 9c Qs');
  it('scoop gives +6 to winner and -6 to loser (plus bonuses)', () => {
    const [a, b] = calculateRoundScores([player(0, weak), player(1, strong)]);
    expect(a + b).toBe(4); // zero-sum row score + four-of-a-kind bottom bonus (+4) for strong
    expect(b).toBeGreaterThan(a);
  });
  it('is zero-sum when no bonus hands exist', () => {
    const x = arr('2s 3h 5d', '3s 3h 4d 8c Js', '9s 9h 7d 4c Qs');
    const y = arr('2d 3c 6d', '4s 4h 6d 8c Js', '9d 9c 8d 4h Kc');
    const s = calculateRoundScores([player(0, x), player(1, y)]);
    expect(s[0] + s[1]).toBe(0);
  });
  it('ignores players without an arrangement', () => {
    expect(calculateRoundScores([player(0, weak), player(1, null)])).toEqual([0, 0]);
  });
  it('awards royal flush bottom bonus', () => {
    const r = arr('As 3h 5d', '3s 3h 4d 8c Js', 'As Ks Qs Js Ts');
    const [a, b] = calculateRoundScores([player(0, r), player(1, weak)]);
    expect(a).toBe(6 + 5); // scoop (3 rows + 3) + royal flush bottom
    expect(b).toBe(-6);
  });
});
