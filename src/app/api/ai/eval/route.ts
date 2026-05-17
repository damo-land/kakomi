import { NextRequest, NextResponse } from 'next/server';
import { Cell, PlayerColor } from '@/lib/types';
import { boardToTensor } from '@/lib/ai/neural';

const N = 7;
const PLACE_OFFSET = 49;

let sessionPromise: Promise<import('onnxruntime-node').InferenceSession> | null = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-node');
      const path = await import('path');
      const modelPath = path.join(process.cwd(), 'public', 'wallgo_7x7.onnx');
      return ort.InferenceSession.create(modelPath);
    })();
  }
  return sessionPromise;
}

interface EvalRequest {
  board: Cell[][];
  player: PlayerColor;
  players: PlayerColor[];
}

export async function POST(req: NextRequest) {
  try {
    const body: EvalRequest = await req.json();
    const { board, player, players } = body;

    if (!board || !player || !players || players.length !== 2 || board.length !== 7) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const session = await getSession();
    const ort = await import('onnxruntime-node');

    const opponent = players.find(p => p !== player)!;
    const tensor9 = boardToTensor(board, player, opponent, players);
    const tensor = new Float32Array(10 * N * N);
    tensor.set(tensor9);

    const inputTensor = new ort.Tensor('float32', tensor, [1, 10, N, N]);
    const results = await session.run({ board: inputTensor });

    const value = (results['value'].data as Float32Array)[0];

    return NextResponse.json({ value });
  } catch (err) {
    console.error('AI eval error:', err);
    return NextResponse.json({ error: 'Eval failed' }, { status: 500 });
  }
}
