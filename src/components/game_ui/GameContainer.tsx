'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import GameSetupPanel from './GameSetupPanel';
import GameOverScreen, { selectCelebrationImage, preloadCelebrationImage } from './GameOverScreen';
import styles from '@/styles/themes/themes.module.css';
import { GameSetupData, PlayerScoreData, GameOverPayload } from '@/types/gameTypes';
import {
    GameConfig,
    ScoreModeConfig,
    DEFAULT_GAME_CONFIG,
    RuleDefinition,
    RuleConfig,
    ControlsConfig,
    AudioConfiguration,
} from '@/lib/pixi-engine/config/GameConfig';
import type { NavMenuItemProps } from './NavMenu';
import { GAME_EVENTS, ENGINE_EVENTS, TUG_EVENTS } from '@/lib/pixi-engine/core/EventTypes';
import { DEFAULT_POWERUP_CONFIG, PowerupConfig, STANDARD_SCORE_MODE_POWERUPS } from '@/lib/pixi-engine/config/PowerupConfig';
import LoadingSpinner from '../loading_spinner';
import { useGameStore } from '@/stores/useGameStore'; // Import the store
import { gameModeRegistry } from '@/lib/game-engine/modes/builtinGameModes';
import type { GameRuntimeFactory } from '@/lib/game-engine/runtime/GameRuntime';
import type { QuizPickerSummary } from '@/lib/quiz-playability';

const GameplayView = dynamic(() => import('./GameplayView'), {
    ssr: false,
    loading: () => <div className="min-h-screen flex items-center justify-center"><LoadingSpinner /></div>
});

const BackIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>;

type GameView = 'setup' | 'playing' | 'gameover';

/**
 * Props for the GameContainer component.
 */
interface GameContainerProps {
  /** The unique identifier for the quiz to be played. */
  quizId: string;
  /** The URL slug for the game type (e.g., 'multiple-choice'). */
  gameSlug: string;
  /** Quiz row fields so setup can render before question bodies arrive. */
  quizSummary?: QuizPickerSummary | null;
}

/**
 * Main container component responsible for managing the game lifecycle,
 * switching between setup, gameplay, and game over views.
 */
const GameContainer: React.FC<GameContainerProps> = ({ quizId, gameSlug, quizSummary = null }) => {
  const router = useRouter();
  const [currentView, setCurrentView] = useState<GameView>('setup');
  const [gameConfig, setGameConfig] = useState<GameConfig | null>(null);
  const [finalScores, setFinalScores] = useState<PlayerScoreData[]>([]);
  const [winnerName, setWinnerName] = useState<string | undefined>(undefined);
  const [themeClassName, setThemeClassName] = useState<string>(styles.themeBasic);
  const [celebrationImage, setCelebrationImage] = useState<string | undefined>(undefined);
  // const [isPaused, setIsPaused] = useState(false);
  
  const gameMountPointRef = useRef<HTMLDivElement>(null);
  const setSelectedQuiz = useGameStore((state) => state.setSelectedQuiz);
  const runtimeFactoryRef = useRef<GameRuntimeFactory | null>(null);
  const [isStartingPlay, setIsStartingPlay] = useState(false);

  const createRuntime = useCallback(async () => {
    const factory = runtimeFactoryRef.current;
    if (!factory) {
      throw new Error('Game runtime has not been selected.');
    }
    return factory();
  }, []);

  useEffect(() => {
      setSelectedQuiz(quizId);
  }, [quizId, setSelectedQuiz]);


  /**
   * Callback triggered when the user confirms settings and starts the game.
   * Assembles the full GameConfig and transitions the view to 'playing'.
   * @param setupConfig - Configuration options selected in the setup panel.
   */
  const handleStartGame = useCallback(async (setupData: Omit<GameSetupData, 'quizId' | 'gameSlug'>) => {
      if (!quizId) {
          console.error("Cannot start game: No Quiz ID available! Navigating back.");
          router.push('/games');
          return;
      }

      setIsStartingPlay(true);
      const modeDefinition = gameModeRegistry.get(gameSlug);
      if (!modeDefinition) {
        console.error(`Unknown game mode: ${gameSlug}`);
        setIsStartingPlay(false);
        return;
      }
      runtimeFactoryRef.current = modeDefinition.loadRuntime;

      // Fire-and-forget play count (once per browser session)
      void import('@/lib/record-quiz-play').then(({ recordQuizPlay }) => {
        void recordQuizPlay(quizId);
      });

      const gameMode: ScoreModeConfig = {
          type: 'score',
          name: 'Team Quiz',
      };
      // Team Quiz spin-wheel powers only. Splash/Ninja have their own configs; Tug has none.
      const usesScoreModePowers = gameSlug === 'multiple-choice';
      const powerupConfig: PowerupConfig = usesScoreModePowers
        ? {
            powerupsEnabled: Object.values(setupData.powerups).some(enabled => enabled),
            availablePowerups: STANDARD_SCORE_MODE_POWERUPS.filter(powerup => {
                if (!powerup.setupKey) return false;
                const toggles = setupData.powerups as unknown as Record<string, boolean>;
                return Boolean(toggles[powerup.setupKey]);
            }),
            spawnMechanic: {},
          }
        : DEFAULT_POWERUP_CONFIG;
      
      console.log("GameContainer: Enabled powerups:", powerupConfig.availablePowerups.map(p => p.id));

      // --- Define Scoring Rule (using RuleDefinition) ---
      const scoringRule: RuleDefinition =
        gameSlug === 'tug-of-war-3d'
          ? {
              id: 'score-round-win',
              description: 'Award one point when a team wins a tug-of-war round',
              triggerEvent: TUG_EVENTS.ROUND_WON,
              conditions: [],
              actions: [
                {
                  type: 'modifyScore',
                  params: {
                    target: 'payload.teamId',
                    mode: 'fixed',
                    points: 1,
                  },
                },
              ],
            }
          : {
              id: 'score-correct-answer',
              description: 'Award points for correct multiple choice answer',
              triggerEvent: GAME_EVENTS.ANSWER_SELECTED,
              conditions: [
                {
                  type: 'compareState',
                  property: 'isCorrect',
                  operator: 'eq',
                  value: true,
                },
              ],
              actions: [
                {
                  type: 'modifyScore',
                  params: {
                    target: 'payload.teamId',
                    roundUp: gameSlug === 'multiple-choice',
                  },
                },
              ],
            };

      if (gameSlug !== 'tug-of-war-3d') {
      const modifyScoreAction = scoringRule.actions.find(action => action.type === 'modifyScore');
      if (modifyScoreAction && modifyScoreAction.params) {
           if (setupData.gameFeatures === 'boosted') {
               console.log("GameContainer: Applying BOOSTED scoring rules.");
               modifyScoreAction.params.mode = 'progressive';
               modifyScoreAction.params.timerId = modeDefinition.questionTimerId;
               modifyScoreAction.params.pointsPerSecond = 5; // Set progressive points
               delete modifyScoreAction.params.points; // Clean up fixed points param
           } else { // 'basic' or default
               console.log("GameContainer: Applying BASIC (fixed) scoring rules.");
               modifyScoreAction.params.mode = 'fixed';
               modifyScoreAction.params.points = 10; // Set fixed points
               delete modifyScoreAction.params.timerId; // Clean up progressive params
               delete modifyScoreAction.params.pointsPerSecond;
           }
      } else {
          console.error("GameContainer: Could not find 'modifyScore' action in scoringRule to set parameters.");
      }
      }
      // --- End Dynamic Scoring Params ---
      
      // --- Define Rule Config Object ---
      // Ninja Climb scores via RaceManager (barrier/boost); skip declarative modifyScore.
      const ruleConfig: RuleConfig = {
          rules: [
              ...(gameSlug === 'ninja-climb' ? [] : [scoringRule]),
              {
                  id: 'play-correct-sound',
                  description: 'Play correct answer sound when answer is correct',
                  triggerEvent: GAME_EVENTS.ANSWER_SELECTED,
                  conditions: [
                      {
                          type: 'compareState',
                          property: 'isCorrect',
                          operator: 'eq',
                          value: true
                      }
                  ],
                  actions: [
                      {
                          type: 'playSound',
                          params: {
                              soundId: 'correct-sound'
                          }
                      }
                  ]
              },
              {
                  id: 'play-incorrect-sound',
                  description: 'Play incorrect answer sound when answer is wrong',
                  triggerEvent: GAME_EVENTS.ANSWER_SELECTED,
                  conditions: [
                      {
                          type: 'compareState',
                          property: 'isCorrect',
                          operator: 'eq',
                          value: false
                      }
                  ],
                  actions: [
                      {
                          type: 'playSound',
                          params: {
                              soundId: 'incorrect-sound'
                          }
                      }
                  ]
              },
              {
                  id: 'play-background-music',
                  description: 'Play background music when engine is ready',
                  triggerEvent: ENGINE_EVENTS.ENGINE_READY_FOR_GAME,
                  conditions: [],
                  actions: [
                      {
                          type: 'playSound',
                          params: {
                              soundId: 'background-music'
                          }
                      }
                  ]
              }
          ]
      };

      // --- Define Controls Config (using ControlsConfig) ---
      const controlConfig: ControlsConfig = modeDefinition.buildControls(
          DEFAULT_GAME_CONFIG.controls
      );

      // --- Define Game-Specific Assets ---
      const assetConfig = modeDefinition.buildAssets(DEFAULT_GAME_CONFIG.assets);

      // --- Define Audio Configuration ---
      const audioConfig: AudioConfiguration = {
          defaultVolume: 0.5,
          startMuted: false,
          sounds: [
              {
                  id: 'correct-sound',
                  filename: '/audio/default/correct-sound.mp3',
                  type: 'sfx'
              },
              {
                  id: 'incorrect-sound',
                  filename: '/audio/default/incorrect-sound.mp3',
                  type: 'sfx'
              },
              {
                  id: 'victory-sound',
                  filename: '/audio/default/crowd-cheering.mp3',
                  type: 'sfx'
              },
              {
                  id: 'background-music',
                  filename: '/audio/default/background-music.mp3',
                  loop: true,
                  volume: 0.1,
                  type: 'music'
              }
          ]
      };

      // --- Assemble Full Config ---
      const fullEngineConfig: GameConfig = {
          ...DEFAULT_GAME_CONFIG, // Start with defaults
          quizId: quizId,
          gameSlug: gameSlug,
          teams: setupData.teams,
          gameMode: gameMode,
          powerups: powerupConfig,
          intensityTimeLimit: setupData.intensityTimeLimit,
          gameLength: setupData.gameLength,
          ninjaTargetScore: setupData.ninjaTargetScore,
          splashPowerups: setupData.splashPowerups,
          ninjaPowerups: setupData.ninjaPowerups,
          rules: ruleConfig, // Assign the RuleConfig object
          controls: controlConfig, // Assign the ControlsConfig object
          assets: assetConfig,
          audio: audioConfig, // Add the audio configuration
          // Pass initial mute states (inverted from settings toggles)
          initialMusicMuted: !setupData.settings.music,
          initialSfxMuted: !setupData.settings.sounds,
          theme: setupData.theme, // Pass the theme fo pixiUI
      };


      console.log('Prepared full engine config:', fullEngineConfig);
      setGameConfig(fullEngineConfig);

      // --- UPDATE THEME FOR  REACT COMPONENTS ---
      let simpleThemeClass = ''; // Default: rely on :root styles
      switch (setupData.theme) {
          case 'dark':
              simpleThemeClass = 'dark'; // Use the global .dark class
              break;
          case 'forest':
              simpleThemeClass = 'themeForest'; // Use the global .themeForest class
              break;
          case 'basic':
          default:
              simpleThemeClass = ''; // No extra class needed for default theme
              break;
      }
      console.log(`GameContainer: Setting theme class to: "${simpleThemeClass || '(default)'}"`);
      setThemeClassName(simpleThemeClass); // Set state to the simple class name
      // --- END UPDATE ---

      // Select and preload celebration image for this game session
      const selectedCelebrationImage = selectCelebrationImage();
      setCelebrationImage(selectedCelebrationImage);
      
      // Preload the selected celebration image after a short delay to let quiz images load first
      setTimeout(() => {
          console.log('GameContainer: Preloading selected celebration image...');
          preloadCelebrationImage(selectedCelebrationImage)
              .then(() => {
                  console.log('GameContainer: Celebration image preloaded successfully');
              })
              .catch((error) => {
                  console.error('GameContainer: Error preloading celebration image:', error);
              });
      }, 2000); // 2 second delay to let quiz images load first

      setCurrentView('playing');
      setIsStartingPlay(false);
  }, [quizId, gameSlug, router]);

  /**
   * Callback triggered when the PixiEngine emits a game over event.
   * Sets the final scores and winner, then transitions the view to 'gameover'.
   * @param payload - Data containing final scores and winner information.
   */
  const handleGameOver = useCallback((payload: GameOverPayload) => {
    console.log("GameContainer: Received GAME_OVER event. Payload:", payload);
    setFinalScores(payload.scores);
    setWinnerName(payload.winner);
    setCurrentView('gameover');
  }, []);

  /**
   * Callback triggered when the user chooses to play again from the game over screen.
   * Returns to setup for the same quiz/mode so they can rematch without leaving the route.
   */
  const handlePlayAgain = useCallback(() => {
    setGameConfig(null);
    setFinalScores([]);
    setWinnerName(undefined);
    setCelebrationImage(undefined);
    setThemeClassName('');
    setCurrentView('setup');
  }, []);

  /**
   * Callback triggered when the user chooses to exit the game (from game over or during play).
   */
  const handleExit = useCallback(() => {
    console.log("GameContainer: Exiting game.");
    setGameConfig(null);
    setFinalScores([]);
    setWinnerName(undefined);
    setCelebrationImage(undefined);
    setThemeClassName('');
    router.push(`/games/${quizId}`);
  }, [router, quizId]);

  const handleBackFromSetup = useCallback(() => {
      router.push(`/games/${quizId}`);
  }, [router, quizId]);

  const renderView = () => {
    switch (currentView) {
      case 'setup':
        return <GameSetupPanel
                    onStartGame={handleStartGame}
                    onGoBack={handleBackFromSetup}
                    initialGameSlug={gameSlug}
                    quizId={quizId}
                    quizTitle={quizSummary?.title}
                    questionCount={quizSummary?.questionCount}
                    defaultSettings={quizSummary?.defaultSettings}
                    isStartingPlay={isStartingPlay}
                />;
      case 'playing':
        if (!gameConfig) {
             return <div className="min-h-screen w-screen flex items-center justify-center"><LoadingSpinner /></div>;
        }
        // When playing, render GameplayView and pass the ref for Pixi to mount into
        return (
            <>
                <GameplayView
                    config={gameConfig}
                    themeClassName={themeClassName}
                    onGameOver={handleGameOver}
                    onExit={handleExit}
                    gameMountPointRef={gameMountPointRef as React.RefObject<HTMLDivElement>}
                    runtimeFactory={createRuntime}
                />
            </>
        );
      case 'gameover':
        const gameOverNavItems: NavMenuItemProps[] = [
            { id: 'back', label: 'Exit Game', icon: <BackIcon />, onClick: handleExit },
        ];
        return <GameOverScreen
                    finalScores={finalScores}
                    winnerName={winnerName}
                    themeClassName={themeClassName}
                    onPlayAgain={handlePlayAgain}
                    onExit={handleExit}
                    navMenuItems={gameOverNavItems}
                    celebrationImage={celebrationImage}
                />;
      default:
        console.error("Reached unknown game state:", currentView);
        return <div>Error: Unknown game state!</div>;
    }
  };

  return <>{renderView()}</>;
};

export default GameContainer;
