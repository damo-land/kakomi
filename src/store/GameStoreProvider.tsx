'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useGameStoreLocal, type GameStoreReturn } from './gameStore';

const GameStoreContext = createContext<GameStoreReturn | null>(null);

export function GameStoreProvider({ children }: { children: ReactNode }) {
  const store = useGameStoreLocal();
  return <GameStoreContext.Provider value={store}>{children}</GameStoreContext.Provider>;
}

export function useGameStore(): GameStoreReturn {
  const ctx = useContext(GameStoreContext);
  if (!ctx) throw new Error('useGameStore must be used within a GameStoreProvider');
  return ctx;
}
