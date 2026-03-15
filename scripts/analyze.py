#!/usr/bin/env python3
"""
Analyze AI vs AI game logs produced by simulate.ts.
Usage: python3 scripts/analyze.py scripts/output/<game>.json
"""

import json
import sys
import os

try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False
    print("WARNING: matplotlib not available, skipping chart generation")


def load_game(path):
    with open(path) as f:
        return json.load(f)


def detect_bad_moves(turns, players):
    """Flag turns where something went wrong."""
    bad_moves = []
    prev_scores = {p: 0 for p in players}
    prev_eval = {p: 0.0 for p in players}

    for turn in turns:
        player = turn['player']
        scores_after = turn['scoresAfter']
        eval_after = turn['evalAfter']['total']

        issues = []

        # Territory decreased for the active player
        score_delta = scores_after[player] - prev_scores.get(player, 0)
        if score_delta < 0:
            issues.append(f"territory dropped by {abs(score_delta)}")

        # Eval score dropped significantly
        eval_delta = turn.get('evalDelta', 0)
        if eval_delta < -5:
            issues.append(f"eval dropped by {abs(eval_delta):.1f}")

        # Regional control decreased in a region they dominated
        for region in turn.get('regions', []):
            control = region.get('control', {})
            player_control = control.get(player, 0)
            if player_control > 0.3 and region['size'] >= 3:
                # Check if this is a "near complete" region losing control
                other_max = max((v for k, v in control.items() if k != player), default=0)
                if other_max > player_control * 0.5:
                    issues.append(f"contested region (size={region['size']}, control={player_control:.2f} vs {other_max:.2f})")

        if issues:
            bad_moves.append({
                'turn': turn['turn'],
                'player': player,
                'issues': issues,
                'action': turn['action'],
                'evalBefore': turn['evalBefore'],
                'evalAfter': turn['evalAfter'],
                'evalDelta': eval_delta,
                'scoresBefore': turn['scoresBefore'],
                'scoresAfter': scores_after,
                'board': turn.get('board', ''),
            })

        prev_scores = dict(scores_after)
        prev_eval[player] = eval_after

    return bad_moves


def print_report(game, bad_moves):
    """Print text analysis to stdout."""
    meta = game['meta']
    turns = game['turns']
    players = meta['players']
    total = meta['totalTurns']

    print("=" * 60)
    print(f"GAME ANALYSIS: {meta['boardSize']}x{meta['boardSize']}, difficulty: {meta['difficulty']}")
    print(f"Total turns: {total}, Winner: {meta['winner']}")
    print(f"Final scores: {meta['finalScores']}")
    print("=" * 60)

    # End-game threshold (last 30%)
    endgame_start = int(total * 0.7)

    # Score trajectory summary
    print("\n--- SCORE TRAJECTORY ---")
    for turn in turns:
        t = turn['turn']
        marker = " <<< END-GAME" if t >= endgame_start else ""
        scores = turn['scoresAfter']
        score_str = ' '.join(f"{p}:{scores[p]}" for p in players)
        if t % 5 == 0 or t >= endgame_start:
            print(f"  T{t:3d} [{turn['player']}] {score_str}{marker}")

    # Bad moves
    print(f"\n--- BAD MOVES ({len(bad_moves)} flagged) ---")
    for bm in bad_moves:
        t = bm['turn']
        phase = "END-GAME" if t >= endgame_start else "mid-game"
        print(f"\n  Turn {t} ({bm['player']}, {phase}):")
        print(f"    Issues: {', '.join(bm['issues'])}")
        action = bm['action']
        print(f"    Action: ({action['from'][0]},{action['from'][1]}) -> ({action['to'][0]},{action['to'][1]})")
        print(f"            wall @ ({action['wall']['pos'][0]},{action['wall']['pos'][1]}) {action['wall']['side']}")
        print(f"    Eval: {bm['evalBefore']['total']:.1f} -> {bm['evalAfter']['total']:.1f} (delta: {bm['evalDelta']:+.1f})")
        print(f"    Scores: {bm['scoresBefore']} -> {bm['scoresAfter']}")
        if bm['board']:
            print(f"    Board state:")
            for line in bm['board'].split('\n'):
                print(f"      {line}")

    # End-game detailed analysis
    endgame_turns = [t for t in turns if t['turn'] >= endgame_start]
    endgame_bad = [bm for bm in bad_moves if bm['turn'] >= endgame_start]

    print(f"\n--- END-GAME FOCUS (turns {endgame_start}-{total}) ---")
    print(f"  {len(endgame_turns)} turns, {len(endgame_bad)} bad moves")

    if endgame_turns:
        # Eval component trends in end-game
        print("\n  Eval component averages (end-game):")
        components = ['territory', 'regionalControl', 'enclosureBonus', 'mobility',
                      'wallQuality', 'stoneSpreading', 'mobilityPenalty']
        for player in players:
            player_turns = [t for t in endgame_turns if t['player'] == player]
            if not player_turns:
                continue
            print(f"    Player {player}:")
            for comp in components:
                vals = [t['evalAfter'][comp] for t in player_turns]
                avg = sum(vals) / len(vals)
                print(f"      {comp:20s}: avg={avg:7.2f}  range=[{min(vals):.2f}, {max(vals):.2f}]")

    # Region analysis at end
    if turns:
        last_turn = turns[-1]
        print(f"\n  Final board regions ({len(last_turn.get('regions', []))} regions):")
        for i, region in enumerate(last_turn.get('regions', [])):
            control_str = ' '.join(f"{k}:{v:.2f}" for k, v in region.get('control', {}).items())
            print(f"    Region {i}: size={region['size']}, perimeter={region['perimeterTotal']}, "
                  f"edges={region['boardEdges']}, control: {control_str}")

    print(f"\n  Final board:\n{game.get('finalBoard', 'N/A')}")


def generate_charts(game, output_dir):
    """Generate PNG charts."""
    if not HAS_MATPLOTLIB:
        return

    meta = game['meta']
    turns = game['turns']
    players = meta['players']
    total = meta['totalTurns']
    endgame_start = int(total * 0.7)

    player_colors = {'R': '#e11d48', 'B': '#4f46e5', 'G': '#10b981', 'Y': '#f59e0b'}

    # 1. Score trajectory
    fig, ax = plt.subplots(figsize=(12, 5))
    for player in players:
        turn_nums = []
        scores = []
        for t in turns:
            turn_nums.append(t['turn'])
            scores.append(t['scoresAfter'][player])
        ax.plot(turn_nums, scores, label=f"Player {player}", color=player_colors.get(player, 'gray'), linewidth=2)
    ax.axvline(x=endgame_start, color='gray', linestyle='--', alpha=0.5, label='End-game start')
    ax.set_xlabel('Turn')
    ax.set_ylabel('Territory score')
    ax.set_title(f'Territory scores — {meta["boardSize"]}x{meta["boardSize"]} {meta["difficulty"]}')
    ax.legend()
    ax.grid(True, alpha=0.3)
    fig.tight_layout()
    fig.savefig(os.path.join(output_dir, 'scores.png'), dpi=150)
    plt.close(fig)
    print(f"  Saved scores.png")

    # 2. Eval component breakdown per player
    components = ['territory', 'regionalControl', 'enclosureBonus', 'mobility',
                  'wallQuality', 'stoneSpreading', 'mobilityPenalty']

    for player in players:
        player_turns = [t for t in turns if t['player'] == player]
        if not player_turns:
            continue

        fig, ax = plt.subplots(figsize=(12, 6))
        turn_nums = [t['turn'] for t in player_turns]

        for comp in components:
            vals = [t['evalAfter'][comp] for t in player_turns]
            ax.plot(turn_nums, vals, label=comp, linewidth=1.5, alpha=0.8)

        # Total
        totals = [t['evalAfter']['total'] for t in player_turns]
        ax.plot(turn_nums, totals, label='total', linewidth=2, color='black', linestyle='--')

        ax.axvline(x=endgame_start, color='gray', linestyle='--', alpha=0.5)
        ax.set_xlabel('Turn')
        ax.set_ylabel('Eval value')
        ax.set_title(f'Eval components — Player {player}')
        ax.legend(fontsize=8)
        ax.grid(True, alpha=0.3)
        fig.tight_layout()
        fig.savefig(os.path.join(output_dir, f'eval_{player}.png'), dpi=150)
        plt.close(fig)
        print(f"  Saved eval_{player}.png")

    # 3. Per-region control timeline (top 3 largest final regions)
    if turns:
        last_regions = turns[-1].get('regions', [])
        # Sort by size, take top 3
        top_regions = sorted(range(len(last_regions)),
                             key=lambda i: last_regions[i]['size'], reverse=True)[:3]

        if top_regions:
            fig, axes = plt.subplots(len(top_regions), 1, figsize=(12, 4 * len(top_regions)), squeeze=False)
            for ax_idx, region_idx in enumerate(top_regions):
                ax = axes[ax_idx, 0]
                for player in players:
                    turn_nums = []
                    controls = []
                    for t in turns:
                        regions = t.get('regions', [])
                        if region_idx < len(regions):
                            turn_nums.append(t['turn'])
                            controls.append(regions[region_idx].get('control', {}).get(player, 0))
                    if turn_nums:
                        ax.plot(turn_nums, controls, label=f"Player {player}",
                                color=player_colors.get(player, 'gray'), linewidth=1.5)
                ax.set_title(f'Region {region_idx} (size={last_regions[region_idx]["size"]})')
                ax.set_ylabel('Control score')
                ax.legend(fontsize=8)
                ax.grid(True, alpha=0.3)
                ax.axvline(x=endgame_start, color='gray', linestyle='--', alpha=0.5)
            axes[-1, 0].set_xlabel('Turn')
            fig.tight_layout()
            fig.savefig(os.path.join(output_dir, 'regions.png'), dpi=150)
            plt.close(fig)
            print(f"  Saved regions.png")

    # 4. Eval delta per turn (detect sudden drops)
    fig, ax = plt.subplots(figsize=(12, 4))
    for player in players:
        player_turns = [t for t in turns if t['player'] == player]
        turn_nums = [t['turn'] for t in player_turns]
        deltas = [t.get('evalDelta', 0) for t in player_turns]
        ax.bar([n + (0.3 if player == 'B' else 0) for n in turn_nums], deltas,
               width=0.3, label=f"Player {player}", color=player_colors.get(player, 'gray'), alpha=0.7)
    ax.axhline(y=0, color='black', linewidth=0.5)
    ax.axhline(y=-5, color='red', linewidth=0.5, linestyle='--', alpha=0.5, label='Bad move threshold')
    ax.axvline(x=endgame_start, color='gray', linestyle='--', alpha=0.5)
    ax.set_xlabel('Turn')
    ax.set_ylabel('Eval delta')
    ax.set_title('Per-turn eval change')
    ax.legend(fontsize=8)
    ax.grid(True, alpha=0.3)
    fig.tight_layout()
    fig.savefig(os.path.join(output_dir, 'deltas.png'), dpi=150)
    plt.close(fig)
    print(f"  Saved deltas.png")


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 scripts/analyze.py <game-log.json>")
        sys.exit(1)

    game_path = sys.argv[1]
    game = load_game(game_path)

    players = game['meta']['players']
    turns = game['turns']

    bad_moves = detect_bad_moves(turns, players)
    print_report(game, bad_moves)

    output_dir = os.path.dirname(game_path) or 'scripts/output'
    generate_charts(game, output_dir)
    print(f"\nAnalysis complete. {len(bad_moves)} bad moves flagged.")


if __name__ == '__main__':
    main()
