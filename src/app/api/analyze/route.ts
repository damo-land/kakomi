import { NextRequest, NextResponse } from 'next/server';

interface PlayerSummary {
  color: string;
  name: string;
  score: number;
}

interface AnalyzeRequest {
  boardSize: number;
  playerCount: number;
  players: PlayerSummary[];
  winner: string;
  scoreHistory: Array<Record<string, number>>;
}

export async function POST(req: NextRequest) {
  try {
    const body: AnalyzeRequest = await req.json();

    const playerNames = body.players.map(p => p.name);
    const scoreLines = playerNames.map(name => {
      const progression = body.scoreHistory.map(s => s[name] ?? 0);
      return `${name}: [${progression.join(', ')}]`;
    }).join('\n');

    const finalScores = body.players.map(p => `${p.name} ${p.score}`).join(', ');

    const prompt = `You are a Kakomi (Wall Go) game commentator. Analyze this completed game briefly (2-3 sentences). Do not use markdown.

Game: ${body.boardSize}x${body.boardSize} board, ${body.playerCount} players
Final score: ${finalScores}
Score progression (by turn):
${scoreLines}
Winner: ${body.winner}

Give a brief, insightful analysis of how the game played out.`;

    const ollamaRes = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen3:8b',
        prompt,
        stream: false,
        options: { num_predict: 200 },
      }),
    });

    if (!ollamaRes.ok) {
      const text = await ollamaRes.text();
      if (text.includes('not found')) {
        return NextResponse.json(
          { error: 'Model qwen3:8b not found. Run: ollama pull qwen3:8b' },
          { status: 404 }
        );
      }
      return NextResponse.json({ error: 'Ollama error' }, { status: 502 });
    }

    const data = await ollamaRes.json();
    // Strip <think>...</think> tags from qwen3 thinking output
    let analysis: string = data.response ?? '';
    analysis = analysis.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

    return NextResponse.json({ analysis });
  } catch {
    return NextResponse.json(
      { error: 'Analysis unavailable — is Ollama running?' },
      { status: 502 }
    );
  }
}
