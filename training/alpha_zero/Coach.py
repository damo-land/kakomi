"""
Self-play training loop for alpha-zero-general.
Vendored and patched for Wall Go training.
"""

import logging
import os
import sys
from collections import deque
from pickle import Pickler, Unpickler
from random import shuffle

import numpy as np
from tqdm import trange

from alpha_zero.Arena import Arena
from alpha_zero.MCTS import MCTS

log = logging.getLogger(__name__)


class Coach:
    """
    Executes self-play + learning loop.
    """

    def __init__(self, game, nnet, args):
        self.game = game
        self.nnet = nnet
        # Pass the same args to the previous-best network so its architecture
        # matches nnet — otherwise checkpoint reloads fail with shape mismatches
        # when training is run with non-default num_channels / num_res_blocks.
        self.pnet = self.nnet.__class__(game, args)
        self.args = args
        self.mcts = None
        self.trainExamplesHistory = []
        self.skipFirstSelfPlay = False

    def executeEpisode(self):
        """
        Execute one episode of self-play.
        Returns list of (canonicalBoard, pi, v) training examples.
        """
        trainExamples = []
        board = self.game.getInitBoard()
        curPlayer = 1
        episodeStep = 0

        while True:
            episodeStep += 1
            canonicalBoard = self.game.getCanonicalForm(board, curPlayer)
            temp = int(episodeStep < self.args.tempThreshold)

            pi = self.mcts.getActionProb(canonicalBoard, temp=temp)
            sym = self.game.getSymmetries(canonicalBoard, pi)
            for b, p in sym:
                trainExamples.append([b, curPlayer, p, None])

            action = np.random.choice(len(pi), p=pi)
            board, curPlayer = self.game.getNextState(board, curPlayer, action)

            r = self.game.getGameEnded(board, curPlayer)
            if r != 0:
                return [
                    (x[0], x[2], r * ((-1) ** (x[1] != curPlayer)))
                    for x in trainExamples
                ]

    def learn(self):
        """
        Main training loop.
        """
        for i in range(1, self.args.numIters + 1):
            log.info(f'Starting Iter #{i} ...')

            if not self.skipFirstSelfPlay or i > 1:
                iterationTrainExamples = deque([], maxlen=self.args.maxlenOfQueue)

                for _ in trange(self.args.numEps, desc="Self Play"):
                    self.mcts = MCTS(self.game, self.nnet, self.args)
                    iterationTrainExamples += self.executeEpisode()

                self.trainExamplesHistory.append(iterationTrainExamples)

            if len(self.trainExamplesHistory) > self.args.numItersForTrainExamplesHistory:
                log.warning(
                    f"Removing oldest entry in trainExamplesHistory. "
                    f"len={len(self.trainExamplesHistory)}"
                )
                self.trainExamplesHistory.pop(0)

            self.saveTrainExamples(i - 1)

            trainExamples = []
            for e in self.trainExamplesHistory:
                trainExamples.extend(e)
            shuffle(trainExamples)

            self.nnet.save_checkpoint(
                folder=self.args.checkpoint, filename='temp.pth.tar'
            )
            self.pnet.load_checkpoint(
                folder=self.args.checkpoint, filename='temp.pth.tar'
            )
            pmcts = MCTS(self.game, self.pnet, self.args)

            self.nnet.train(trainExamples)
            nmcts = MCTS(self.game, self.nnet, self.args)

            log.info('PITTING AGAINST PREVIOUS VERSION')
            arena = Arena(
                lambda x: np.argmax(pmcts.getActionProb(x, temp=0)),
                lambda x: np.argmax(nmcts.getActionProb(x, temp=0)),
                self.game,
            )
            pwins, nwins, draws = arena.playGames(self.args.arenaCompare)

            log.info(
                f'NEW/PREV WINS : {nwins} / {pwins} ; DRAWS : {draws}'
            )
            if (
                pwins + nwins == 0
                or float(nwins) / (pwins + nwins) < self.args.updateThreshold
            ):
                log.info('REJECTING NEW MODEL')
                self.nnet.load_checkpoint(
                    folder=self.args.checkpoint, filename='temp.pth.tar'
                )
            else:
                log.info('ACCEPTING NEW MODEL')
                self.nnet.save_checkpoint(
                    folder=self.args.checkpoint, filename=self.getCheckpointFile(i)
                )
                self.nnet.save_checkpoint(
                    folder=self.args.checkpoint, filename='best.pth.tar'
                )

    def getCheckpointFile(self, iteration):
        return f'checkpoint_{iteration}.pth.tar'

    def saveTrainExamples(self, iteration):
        folder = self.args.checkpoint
        if not os.path.exists(folder):
            os.makedirs(folder)
        filename = os.path.join(
            folder, self.getCheckpointFile(iteration) + ".examples"
        )
        with open(filename, "wb+") as f:
            Pickler(f).dump(self.trainExamplesHistory)

    def loadTrainExamples(self):
        modelFile = os.path.join(
            self.args.load_model[0], self.args.load_model[1]
        )
        examplesFile = modelFile + ".examples"
        if not os.path.isfile(examplesFile):
            log.warning(f'File "{examplesFile}" with trainExamples not found!')
            r = input("Continue? [y|n]")
            if r != "y":
                sys.exit()
        else:
            log.info("File with trainExamples found. Loading it...")
            with open(examplesFile, "rb") as f:
                self.trainExamplesHistory = Unpickler(f).load()
            log.info('Loading done!')
            self.skipFirstSelfPlay = True
