'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useGameStoreLocal, type GameStoreReturn } from './gameStore';

const GameStoreContext = createContext<GameStoreReturn | null>(null);

/** A store scoped to one screen. Online matches use it; the local match lives
 *  in LocalGameProvider at the app root instead. */
export function GameStoreProvider({ children }: { children: ReactNode }) {
  const store = useGameStoreLocal();
  return <GameStoreContext.Provider value={store}>{children}</GameStoreContext.Provider>;
}

export function useGameStore(): GameStoreReturn {
  const ctx = useContext(GameStoreContext);
  if (!ctx) throw new Error('useGameStore must be used within a GameStoreProvider');
  return ctx;
}

/** The nearest GameStoreProvider's store, or null outside one. */
export function useOptionalGameStore(): GameStoreReturn | null {
  return useContext(GameStoreContext);
}
