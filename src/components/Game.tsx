'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from '@/i18n/navigation';
import { MobileNav } from './MobileNav';
import { useAuth } from '@/contexts/AuthContext';
import { useOptionalGameStore } from '@/store/GameStoreProvider';
import { useLocalGame } from '@/store/LocalGameProvider';
import { useTimer } from '@/hooks/useTimer';
import { useAI } from '@/hooks/useAI';
import { Board } from './Board';
import { GameHead, PlayerRows } from './InfoPanel';
import { GameOverPanel } from './GameOverPanel';
import { NewGameDialog } from './NewGameDialog';
import { MatchLinks, BotLevelChoice } from './LocalMatchPanel';
import { saveBotLevel } from '@/lib/botLevel';
import { MoveHistory } from './MoveHistory';
import { Sheet } from './brand/Sheet';
import { SiteHeader } from './SiteHeader';
import { PillButton } from './brand/PillButton';
import { TextButton } from './brand/TextLink';
import { useGameAnalysis } from '@/hooks/useGameAnalysis';
import { PLAYER_CONFIG, type Pos, type WallAction, type PlayerColor, type PlayerAction, type AIDifficulty, type Handicaps } from '@/lib/types';
import type { ConnectionStatus } from '@/hooks/useMultiplayerSync';
import { trackEvent } from '@/lib/clarity';

const mqSubscribe = (cb: () => void) => {
  const mq = window.matchMedia('(min-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const mqSnapshot = () => window.matchMedia('(min-width: 768px)').matches;
const mqServerSnapshot = () => false;

export interface OnlineProps {
  connectionStatus: ConnectionStatus;
  playersOnline: Set<PlayerColor>;
  onResign: () => void;
  onPlayAgain: () => void;
  onBroadcastPlacement: (pos: Pos) => void;
  onBroadcastAction: (action: PlayerAction) => void;
  isMyTurn: boolean;
  rematchBlock: ReactNode;
  /** Players who went missing and are inside their return window. */
  absentPlayers: { player: PlayerColor; secondsLeft: number }[];
  /** Why the match ended, when the score doesn't say (a forfeit). */
  endNote?: string | null;
}

interface GameProps {
  online?: OnlineProps;
}

/**
 * The board screen. Online, it reads the match's own store from the
 * surrounding GameStoreProvider. Otherwise it reads the local match from
 * LocalGameProvider at the app root, which outlives this component: the bot,
 * clock and analysis run here, so they pause while the board is off screen.
 * Locally this is also where matches start: the board opens ready to play,
 * and `new match` (LocalMatchPanel) opens the setup sheet.
 */
export function Game({ online }: GameProps) {
  const scopedStore = useOptionalGameStore();
  const localGame = useLocalGame();
  const store = online ? scopedStore : localGame;
  if (!store) throw new Error('An online Game must be inside a GameStoreProvider');
  const { state, placeStone, selectPiece, moveTo, buildWall, reselectPiece, undo, redo, tickTimer, timeout, reset, aiMove, aiPlace, resign } = store;
  const { profile } = useAuth();
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

  const isFinished = state.phase === 'finished';
  const isOnline = !!online;
  const router = useRouter();

  // Online, mid-match: tabs and the wordmark ask before leaving, because
  // leaving starts the forfeit countdown for us on the other side.
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const guardNav = isOnline && !isFinished ? (href: string) => setLeaveHref(href) : undefined;

  // Local: the board opens with a match ready. Until the first stone, nothing
  // has happened, so its bot level can change from the panel and the action
  // row (undo/redo) has nothing to act on.
  const fresh = !isOnline && localGame.fresh;
  const [setupMode, setSetupMode] = useState<'local' | 'online' | null>(null);
  const botSeats = state.players.filter(p => state.aiConfig[p] !== undefined);
  const oneBot = state.players.length === 2 && botSeats.length === 1 ? botSeats[0] : null;
  const editableLevel = fresh && oneBot ? state.aiConfig[oneBot] ?? null : null;
  const changeLevel = useCallback((level: AIDifficulty) => {
    if (!oneBot) return;
    saveBotLevel(level);
    localGame.newGame(state.turnTimeLimit, state.boardSize, state.players, state.handicaps, { [oneBot]: level });
  }, [oneBot, localGame, state.turnTimeLimit, state.boardSize, state.players, state.handicaps]);
  const startFromSetup = useCallback((timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => {
    // A 1 vs 1 bot match set up here also becomes the remembered level.
    const bots = players.filter(p => aiConfig[p] !== undefined);
    if (players.length === 2 && bots.length === 1) saveBotLevel(aiConfig[bots[0]]!);
    localGame.newGame(timeLimit, boardSize, players, handicaps, aiConfig);
  }, [localGame]);
  const links = !isOnline && <MatchLinks onSetup={setSetupMode} />;
  const levelChoice = editableLevel && <BotLevelChoice level={editableLevel} onLevel={changeLevel} />;

  // The first player inside their return window, if any (online only).
  const away = isOnline && !isFinished ? online.absentPlayers[0] ?? null : null;
  const hasAI = Object.keys(state.aiConfig).length > 0;
  const showUndoRedo = hasAI && !isOnline;

  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;
  function getPlayerName(player: PlayerColor): string {
    const identity = state.userIdentities[player];
    if (state.mode === 'online' && identity?.name) return identity.name;
    if (state.mode === 'local' && player === soloHumanColor && profile?.display_name) return profile.display_name;
    return PLAYER_CONFIG[player].displayName;
  }
  const playerNames = Object.fromEntries(state.players.map(p => [p, getPlayerName(p)])) as Record<PlayerColor, string>;

  const isAITurn = state.aiConfig[state.currentPlayer] !== undefined;
  // Online, the clock also stops while anyone is inside a return window: the
  // countdown sheet covers the board, and the one who stayed must not lose on time.
  const timerPaused = isOnline ? !online.isMyTurn || online.absentPlayers.length > 0 : false;

  // In online games the timer only runs on our own turn, so a timeout means we
  // ran out of time — resign rather than auto-resolve (which would never be
  // broadcast to the opponent and would cause a desync).
  const handleTimeout = useCallback(() => {
    if (isOnline) {
      online!.onResign();
    } else {
      timeout();
    }
  }, [isOnline, online, timeout]);

  useTimer(state.phase, state.turnTimeRemaining, state.turnTimeLimit, tickTimer, handleTimeout, timerPaused, state.currentPlayer);

  const handleAIMove = useCallback((action: PlayerAction | null) => {
    if (action) aiMove(action);
  }, [aiMove]);

  const handleAIPlace = useCallback((pos: Pos | null) => {
    if (pos) aiPlace(pos);
  }, [aiPlace]);

  const handleAIResign = useCallback((player: PlayerColor) => {
    resign(player);
  }, [resign]);

  const { isAIThinking } = useAI({
    state,
    onAIMove: handleAIMove,
    onAIPlace: handleAIPlace,
    onAIResign: handleAIResign,
  });

  // Completed local games are recorded by LocalGameProvider, once per game.
  const ratingChange = isOnline ? undefined : localGame.ratingChange;

  // Post-game AI analysis (7×7 2-player only)
  const analysis = useGameAnalysis(state);

  const handleCellClick = useCallback((pos: Pos) => {
    if (isOnline && !online.isMyTurn) return;
    if (!isOnline && isAITurn) return;

    switch (state.phase) {
      case 'placing':
        // Guard: skip no-op placements (occupied cell) to avoid spurious broadcast messages
        if (state.board[pos.y][pos.x].stone === null) {
          placeStone(pos);
          if (isOnline) online.onBroadcastPlacement(pos);
        }
        break;
      case 'selecting':
        selectPiece(pos);
        break;
      case 'moving': {
        const clickedStone = state.board[pos.y][pos.x].stone;
        if (clickedStone === state.currentPlayer && !(state.selectedPiece && state.selectedPiece.x === pos.x && state.selectedPiece.y === pos.y)) {
          reselectPiece(pos);
          return;
        }
        moveTo(pos);
        break;
      }
    }
  }, [state.phase, state.board, state.currentPlayer, state.selectedPiece, isAITurn, isOnline, online, placeStone, selectPiece, moveTo, reselectPiece]);

  const handleWallClick = useCallback((wall: WallAction) => {
    if (isOnline && !online.isMyTurn) return;
    if (!isOnline && isAITurn) return;
    if (state.phase === 'walling') {
      if (isOnline && state.selectedPiece && state.movedTo) {
        online.onBroadcastAction({
          from: state.selectedPiece,
          to: state.movedTo,
          wall,
        });
      }
      buildWall(wall);
    }
  }, [state.phase, state.selectedPiece, state.movedTo, isAITurn, isOnline, online, buildWall]);

  // Resign your own seat (vs the bot: the human seat, whoever's turn it is;
  // several people on one device: whoever holds it, the current player).
  // Asks first: it ends the match.
  const [confirmResign, setConfirmResign] = useState(false);
  const humanSeats = state.players.filter(p => state.aiConfig[p] === undefined);
  const handleResign = useCallback(() => {
    trackEvent('resign');
    if (isOnline) {
      online.onResign();
    } else {
      resign(humanSeats.length === 1 ? humanSeats[0] : state.currentPlayer);
    }
  }, [isOnline, online, resign, state.currentPlayer, humanSeats]);

  // Online only: the local match's game_complete fires in LocalGameProvider.
  // Fires on the transition into 'finished', so a remount or a match restored
  // already finished doesn't count again, and each rematch counts once.
  const prevPhaseRef = useRef(state.phase);
  useEffect(() => {
    if (isOnline && state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      trackEvent('game_complete');
    }
    prevPhaseRef.current = state.phase;
  }, [isOnline, state.phase]);

  // Local: same settings, fresh board. Online keeps its rematch flow.
  const handlePlayAgain = isOnline ? online.onPlayAgain : reset;

  // Connection state, as one quiet dot (words would repeat the banner)
  const connectionIndicator = isOnline ? (() => {
    const otherPlayerCount = state.players.length - 1;
    const othersOnline = online.playersOnline.size;
    const allOnline = othersOnline >= otherPlayerCount;
    const connected = online.connectionStatus === 'connected';
    return (
      <span className="flex items-center gap-1.5" title={connected ? 'Connected' : 'Reconnecting'}>
        <span className={`w-1.5 h-1.5 rounded-full ${
          connected && allOnline ? 'bg-mint' : connected ? 'bg-sun' : 'bg-coral'
        }`} />
        {state.players.length > 2 && othersOnline > 0 && (
          <span className="type-label text-faded">{othersOnline + 1}/{state.players.length}</span>
        )}
      </span>
    );
  })() : null;

  // Match actions in one bar: undo/redo for bot games, resign always.
  // Centred under the board on phones (the Go-app convention: controls at the
  // board's bottom edge); the bottom of the column on desktop.
  const actionBtn = 'inline-flex items-center justify-center rounded-full border h-10 px-5 type-label cursor-pointer transition-colors active:scale-[0.97] disabled:text-faint disabled:cursor-default';
  const actionRow = (centered = false) => !isFinished && !fresh && (
    <div className={`flex items-center gap-3 ${centered ? 'justify-center' : 'w-full'}`}>
      {showUndoRedo && (
        <>
          <button
            onClick={undo}
            disabled={state.history.length === 0}
            className={`${actionBtn} border-hair text-ink hover:bg-wash hover:border-faded disabled:hover:bg-transparent`}
          >
            undo
          </button>
          <button
            onClick={redo}
            disabled={state.future.length === 0}
            className={`${actionBtn} border-hair text-ink hover:bg-wash hover:border-faded disabled:hover:bg-transparent`}
          >
            redo
          </button>
        </>
      )}
      <button
        onClick={() => setConfirmResign(true)}
        className={`${actionBtn} border-hair text-faded hover:text-coral-deep hover:border-coral ${centered ? '' : 'ml-auto'}`}
      >
        resign
      </button>
    </div>
  );


  // Desktop's column drops GameHead once finished, so the panel carries the
  // heading there. Phones keep GameHead at the top, so the panel skips it.
  const gameOverColumn = (heading: boolean) => (
    <>
      <GameOverPanel state={state} onPlayAgain={handlePlayAgain} ratingChange={ratingChange} analysis={analysis} heading={heading} note={online?.endNote ?? null} />
      {isOnline && online.rematchBlock}
    </>
  );

  return (
    <div className={`min-w-0 bg-paper flex flex-col relative ${
      isWide ? 'min-h-dvh' : 'h-dvh overflow-hidden pt-[var(--top-pad)]'
    }`}>
      {/* Disconnection banner, tone on tone, no alarm. It sits just below the
          status bar / Dynamic Island; the outer paper shows behind the inset. */}
      {isOnline && online!.connectionStatus === 'disconnected' && (
        <div className="fixed top-[env(safe-area-inset-top,0px)] left-0 right-0 z-40 flex justify-center py-1.5 bg-coral-faint animate-fade-in">
          <span className="type-label text-coral-deep">Connection lost, reconnecting.</span>
        </div>
      )}

      {isWide ? (
        /* ── Desktop: hairline header, board centre, editorial column right ── */
        <div className="flex-1 flex flex-col min-h-0 relative z-10">
          <SiteHeader extra={connectionIndicator} onNavigate={guardNav} />

          <div className="flex-1 flex items-center justify-center min-w-0 w-full mx-auto max-w-page p-6">
            <div className="flex items-start gap-10 w-full max-w-[calc(100dvh-160px+352px)]">
              <div className="flex-1 min-w-0 flex flex-col items-center">
                <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
              </div>
              <div className="w-80 shrink-0 flex flex-col gap-4 pt-1">
                {/* Starting something else sits apart, at the top; the match
                    (head, players, moves) in the middle; its actions at the bottom. */}
                {links && <div className="pb-4 border-b border-hair">{links}</div>}
                {isFinished ? (
                  gameOverColumn(true)
                ) : (
                  <>
                    <GameHead state={state} isAIThinking={isAIThinking} paused={!!(online && !online.isMyTurn)} />
                    <PlayerRows state={state} />
                    {levelChoice}
                    {!fresh && <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />}
                    {actionRow() && <div className="pt-4 border-t border-hair">{actionRow()}</div>}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ── Mobile: eyebrow → headline → rule → board → actions → rows ── */
        <>
        <div className="flex-1 min-h-0 flex flex-col items-center gap-4 px-6 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] overflow-y-auto relative z-10">
          <div className="w-full max-w-md flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <GameHead state={state} isAIThinking={isAIThinking} paused={!!(online && !online.isMyTurn)} />
            </div>
            {connectionIndicator && <div className="pt-1 pl-3">{connectionIndicator}</div>}
          </div>

          <div className="w-full flex flex-col items-center gap-5 mb-2">
            <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
            {actionRow(true)}
          </div>

          <div className="w-full max-w-md flex flex-col gap-4">
            {/* Under the board: the bot level (before the first stone) or the
                players, then the links (above the move list, which grows all
                match and would push them out of reach), then the moves. */}
            {levelChoice}
            {!isFinished && !levelChoice && <PlayerRows state={state} />}
            {isFinished && gameOverColumn(false)}
            {links && <div className="pt-4 border-t border-hair">{links}</div>}
            {!isFinished && !fresh && (
              <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />
            )}
          </div>
        </div>

        <MobileNav onNavigate={guardNav} />
        </>
      )}

      {/* A player left: their return window, counting down (online only).
          Closes itself when they come back or forfeit; can't be dismissed. */}
      {away && (
        <Sheet open onClose={() => {}} dismissable={false} ariaLabel={`${getPlayerName(away.player)} left the match`}>
          <p className="type-title text-ink mb-1.5">
            {getPlayerName(away.player)} left the match.
          </p>
          <p className="type-body text-faded mb-4">
            {state.players.length === 2
              ? 'If they\'re not back when the clock runs out, you win.'
              : 'If they\'re not back when the clock runs out, they forfeit and the match ends.'}
          </p>
          <p className="type-num text-[36px] leading-10 text-ink tabular-nums" aria-live="polite">
            0:{String(away.secondsLeft).padStart(2, '0')}
          </p>
        </Sheet>
      )}

      {/* Resigning ends the match: ask first. */}
      <Sheet open={confirmResign} onClose={() => setConfirmResign(false)} ariaLabel="Resign this match?" title="Resign this match?">
        <p className="type-body text-faded mb-5">
          {isOnline
            ? 'The match ends and counts as a loss in your rating.'
            : humanSeats.length === 1
              ? 'The bot takes the board.'
              : 'The match ends for everyone on this device.'}
        </p>
        <div className="flex flex-col items-start gap-3.5">
          <PillButton onClick={() => setConfirmResign(false)}>Keep playing</PillButton>
          <TextButton
            onClick={() => { setConfirmResign(false); handleResign(); }}
            className="text-faded hover:text-coral-deep"
          >
            resign
          </TextButton>
        </div>
      </Sheet>

      {/* Local setup: a new match with any settings, or online. */}
      {!isOnline && (
        <NewGameDialog
          open={setupMode !== null}
          onClose={() => setSetupMode(null)}
          onStart={startFromSetup}
          initialMode={setupMode ?? 'local'}
          replacesMatch={!fresh && !isFinished}
        />
      )}

      {/* Leaving an online match starts the 10-second window: ask first. */}
      <Sheet open={leaveHref !== null} onClose={() => setLeaveHref(null)} ariaLabel="Leave the match?" title="Leave the match?">
        <p className="type-body text-faded mb-5">You lose if you&apos;re not back in 10 seconds.</p>
        <div className="flex flex-col items-start gap-3.5">
          <PillButton onClick={() => setLeaveHref(null)}>Stay in the match</PillButton>
          <TextButton
            onClick={() => { const href = leaveHref; setLeaveHref(null); if (href) router.push(href); }}
            className="text-faded hover:text-ink"
          >
            leave the match
          </TextButton>
        </div>
      </Sheet>
    </div>
  );
}
