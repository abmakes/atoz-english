'use client';

import React, { useState, useEffect } from 'react';
// Remove Zustand import
import { useGameStore } from '@/stores/useGameStore';
// Import only necessary types from central location
import { TeamData, GameSettingsData, PowerupsData, GameSetupData } from '@/types/gameTypes';
import { getScoreModeSetupPowerOptions } from '@/lib/pixi-engine/config/PowerupConfig';
import { Switch } from "@/components/ui/switch"; // Import Switch
import { Button } from '@/components/ui/button';
import {
  extractQuestionImageUrls,
  warmGameAssets,
} from '@/lib/game-asset-warmup';
import {
  DEFAULT_SPLASH_POWERUPS,
  SPLASH_POWERUP_DEFINITIONS,
  SPLASH_POWERUP_INTERVAL_OPTIONS,
  formatSplashIntervalLabel,
  type SplashPowerupIntervalSeconds,
  type SplashPowerupsConfig,
} from '@/lib/pixi-games/splash-dash/splashPowerups';
import {
  DEFAULT_NINJA_POWERUPS,
  NINJA_POWERUP_DEFINITIONS,
  type NinjaPowerupsConfig,
} from '@/lib/pixi-games/ninja-climb/ninjaPowerups';
import type { SplashPowerupsData, NinjaPowerupsData, QuizDefaultSettings as SharedQuizDefaultSettings } from '@/types/gameTypes';
import {
  DEFAULT_NINJA_TARGET_SCORE,
  GAME_LENGTH_OPTIONS,
  NINJA_TARGET_SCORES,
  formatPlayTime,
  isNinjaTargetScore,
  ninjaTurnLimit,
  tugTurnsForLength,
  type GameLengthId,
  type NinjaTargetScore,
} from '@/lib/game-length';

// Define props explicitly, using imported types
/**
 * Props for the GameSetupPanel component.
 */
interface GameSetupPanelProps {
    /** Callback function invoked when the user clicks the 'Play' button with the selected configuration. */
    onStartGame: (config: Omit<GameSetupData, 'quizId' | 'gameSlug'>) => void | Promise<void>;
    /** Callback function invoked when the user clicks the 'Back' button. */
    onGoBack: () => void;
    /** The URL slug for the game type, passed from the parent. */
    initialGameSlug: string; // Already receives initial slug
    /** The quiz ID for constructing URLs. */
    quizId: string;
    /** Title from the Quiz row so the form does not wait on question bodies. */
    quizTitle?: string;
    /** How many questions the quiz has, used for the play-time estimate. */
    questionCount?: number;
    /** Default timers/theme from the Quiz row. */
    defaultSettings?: SharedQuizDefaultSettings;
    /** True while the parent is loading the game module after Play. */
    isStartingPlay?: boolean;
}

/** Hide limited-guesses UI for now; keep state/handlers for a later return. */
const SHOW_LIMITED_GUESSES = false;

// Rename internal interfaces to avoid conflicts if needed, though not strictly necessary now
// Replace empty interfaces with type aliases
type LocalTeam = TeamData;
type LocalGameSettings = GameSettingsData;
type LocalPowerups = PowerupsData;

// Define the type for the config object created locally
type LocalConfig = Omit<GameSetupData, 'quizId' | 'gameSlug'>;

const mapQuizSettingsToGameSetup = (quizSettings: Partial<SharedQuizDefaultSettings>) => {
  const mapped = {
    theme: quizSettings.theme || 'basic',
    gameFeatures: quizSettings.gameMode || 'basic',
    intensityTimeLimit: mapTimeLimit(quizSettings.timeLimit),
    limitedGuesses: mapGuessOptions(quizSettings.guessOptions),
    music: quizSettings.music ?? true,
    sounds: quizSettings.soundEffects ?? true,
    powerups: mapPowerUpsArrayToObject(quizSettings.powerUps || [])
  };
  console.log('Mapped quiz settings:', mapped);
  return mapped;
};

const mapTimeLimit = (timeLimit?: string): number => {
  switch (timeLimit) {
    case 'ten': return 10;
    case 'fifteen': return 15;
    case 'twenty': return 20;
    default: return 15; // default
  }
};

const mapGuessOptions = (guessOptions?: string): number | null => {
  switch (guessOptions) {
    case 'zero': return null; // unlimited
    case 'one': return 1;
    case 'three': return 3;
    case 'five': return 5;
    default: return 3; // default
  }
};

const mapPowerUpsArrayToObject = (powerUpsArray: string[]): LocalPowerups => {
  return {
    fiftyFifty: powerUpsArray.includes('fiftyFifty'),
    doublePoints: powerUpsArray.includes('doublePoints'),
    timeExtension: powerUpsArray.includes('timeExtension'),
    comeback: powerUpsArray.includes('comeback'),
    fasterClock: powerUpsArray.includes('fasterClock'),
    blurredVision: powerUpsArray.includes('blurredVision'),
  };
};

const DEFAULT_POWERUPS: LocalPowerups = {
  fiftyFifty: false,
  doublePoints: false,
  timeExtension: false,
  comeback: false,
  fasterClock: true,
  blurredVision: true,
};

const TEAM_QUIZ_DEFAULT_RULES = {
  gameFeatures: 'boosted',
  powerups: {
    fiftyFifty: true,
    doublePoints: true,
    timeExtension: true,
    comeback: true,
    fasterClock: true,
    blurredVision: true,
  } satisfies LocalPowerups,
};

// --- Component ---
/**
 * Allows users to configure game settings before starting,
 * including teams, theme, intensity, and powerups.
 */
const GameSetupPanel: React.FC<GameSetupPanelProps> = ({
  onStartGame,
  onGoBack,
  initialGameSlug,
  quizId,
  quizTitle,
  questionCount,
  defaultSettings,
  isStartingPlay = false,
}) => {
  const selectedQuiz = useGameStore((state) => state.selectedQuiz);
  const resolvedTitle = quizTitle || selectedQuiz?.title;
  const resolvedQuestionCount = questionCount ?? selectedQuiz?.questionCount ?? 0;
  const resolvedDefaults = defaultSettings ?? selectedQuiz?.defaultSettings;
  const isSplashDash = initialGameSlug === 'splash-dash';
  const isNinjaClimb = initialGameSlug === 'ninja-climb';
  const isTugOfWar = initialGameSlug === 'tug-of-war-3d';
  const isFixedTwoTeams = isSplashDash || isNinjaClimb || isTugOfWar;
  const usesScoreModePowers = initialGameSlug === 'multiple-choice';

  const [assetsReady, setAssetsReady] = useState(false);
  const [assetsProgress, setAssetsProgress] = useState(0);

  // --- State ---
  const [teams, setTeams] = useState<LocalTeam[]>([
    { id: 't1', name: initialGameSlug === 'tug-of-war-3d' ? 'Team Blue' : 'Team 1' },
    { id: 't2', name: initialGameSlug === 'tug-of-war-3d' ? 'Team Red' : 'Team 2' },
  ]);
  const [newTeamName, setNewTeamName] = useState(''); // For adding new teams
  const [settings, setSettings] = useState<LocalGameSettings>(() => {
    const mapped = defaultSettings ? mapQuizSettingsToGameSetup(defaultSettings) : null
    return {
      music: mapped?.music ?? true,
      sounds: mapped?.sounds ?? true,
      animation: false,
    }
  });
  const [selectedTheme, setSelectedTheme] = useState<string>(
    () => (defaultSettings ? mapQuizSettingsToGameSetup(defaultSettings).theme : 'basic')
  );
  const [selectedGameFeatures, setSelectedGameFeatures] = useState<string>(
    () => usesScoreModePowers ? TEAM_QUIZ_DEFAULT_RULES.gameFeatures : defaultSettings?.gameMode || 'basic'
  );
  const [intensityTimeLimit, setIntensityTimeLimit] = useState<number>(
    () => (defaultSettings ? mapQuizSettingsToGameSetup(defaultSettings).intensityTimeLimit : 15)
  );
  const [gameLength, setGameLength] = useState<GameLengthId>('regular');
  const [ninjaTargetScore, setNinjaTargetScore] = useState<NinjaTargetScore>(DEFAULT_NINJA_TARGET_SCORE);
  const ninjaQuestionLimit = ninjaTurnLimit(ninjaTargetScore, 2);
  const [limitedGuesses, setLimitedGuesses] = useState<number | null>(
    () => (defaultSettings ? mapQuizSettingsToGameSetup(defaultSettings).limitedGuesses : 3)
  );
  const [powerups, setPowerups] = useState<LocalPowerups>(() => {
    if (usesScoreModePowers) return TEAM_QUIZ_DEFAULT_RULES.powerups;
    const mapped = defaultSettings ? mapQuizSettingsToGameSetup(defaultSettings) : null
    return { ...DEFAULT_POWERUPS, ...(mapped?.powerups ?? {}) }
  });
  const [splashPowerups, setSplashPowerups] = useState<SplashPowerupsConfig>({
    ...DEFAULT_SPLASH_POWERUPS,
  });
  const [ninjaPowerups, setNinjaPowerups] = useState<NinjaPowerupsConfig>({
    ...DEFAULT_NINJA_POWERUPS,
  });

  // State to hold the theme class name
  const [themeClassName, setThemeClassName] = useState<string>('');

  // Splash Dash / Ninja Climb / Tug of War: exactly two teams
  useEffect(() => {
    if (!isFixedTwoTeams) return;
    setTeams((prev) => {
      const next = prev.slice(0, 2);
      const defaults =
        isTugOfWar
          ? ['Team Blue', 'Team Red']
          : ['Team 1', 'Team 2'];
      while (next.length < 2) {
        next.push({
          id: `t${next.length + 1}`,
          name: defaults[next.length],
        });
      }
      return next;
    });
  }, [isFixedTwoTeams, isTugOfWar]);


  // Effect to update the theme class name when selectedTheme changes
  useEffect(() => {
    switch (selectedTheme) {
      case 'dark':
        // Use the global class name 'dark' directly
        setThemeClassName('dark');
        break;
      case 'forest':
        // Use the global class name 'themeForest' directly
        setThemeClassName('themeForest');
        break;
      case 'basic':
      default:
        // The default theme (from :root) doesn't need a class
        setThemeClassName(''); 
        break;
    }
    // Optionally: Add class to body or html element for global styles if needed
    // document.body.className = themeClassName; // Be careful with this approach
  }, [selectedTheme]);

  // Effect to load initial audio settings from localStorage on mount
  useEffect(() => {
    try {
        const STORAGE_KEY = 'pixi-engine/audio_settings';
        const storedSettingsRaw = localStorage.getItem(STORAGE_KEY);
        if (storedSettingsRaw) {
            const storedSettings = JSON.parse(storedSettingsRaw);
            console.log("GameSetupPanel: Found stored audio settings:", storedSettings);
            // Update local state based on stored muted values (inverted logic)
            setSettings(prev => ({
                ...prev,
                music: !(storedSettings.musicMuted ?? false), // If muted is true, setting is false (off)
                sounds: !(storedSettings.sfxMuted ?? false)   // If muted is true, setting is false (off)
            }));
        } else {
            console.log("GameSetupPanel: No stored audio settings found, using defaults.");
        }
    } catch (error) {
        console.error("Error reading audio settings from localStorage in GameSetupPanel:", error);
        // Keep default settings if error occurs
    }
  }, []); // Empty dependency array ensures this runs only once on mount

  // Fetch question images in the background; the form is already on screen.
  useEffect(() => {
    let cancelled = false;

    const runWarmup = async () => {
      setAssetsReady(false);
      setAssetsProgress(0);

      try {
        let imageUrls: string[] = [];
        if (quizId) {
          const res = await fetch(`/api/quizzes/${quizId}`);
          const json = await res.json();
          if (res.ok) {
            imageUrls = extractQuestionImageUrls(json.data?.questions);
          }
        }

        if (cancelled) return;

        const result = await warmGameAssets({
          gameSlug: initialGameSlug,
          questionImageUrls: imageUrls,
          onProgress: (p) => {
            if (!cancelled) {
              setAssetsProgress(p.fraction);
            }
          },
        });

        if (cancelled) return;

        if (result.ready) {
          setAssetsReady(true);
        } else {
          console.warn('GameSetupPanel: Some assets failed to warm:', result.failed);
          setAssetsReady(true);
        }
      } catch (error) {
        console.error('GameSetupPanel: Asset warmup error:', error);
        if (!cancelled) {
          setAssetsReady(true);
        }
      }
    };

    void runWarmup();
    return () => {
      cancelled = true;
    };
  }, [quizId, initialGameSlug]);

  // Effect to load quiz default settings with priority system
  useEffect(() => {
    try {
      const quizDefaults = resolvedDefaults;
      console.log('GameSetupPanel: Found quiz defaultSettings:', quizDefaults);

      // 1. Start with quiz defaults
      const mappedDefaults = quizDefaults
        ? mapQuizSettingsToGameSetup(quizDefaults)
        : { ...mapQuizSettingsToGameSetup({}), powerups: DEFAULT_POWERUPS };

      // 2. Check for per-quiz localStorage settings
      const quizSpecificStorageKey = `pixi-engine/quiz-settings-${quizId}`;
      const storedQuizSettings = localStorage.getItem(quizSpecificStorageKey);
      
      let finalSettings: typeof mappedDefaults & {
        gameLength?: unknown;
        ninjaTargetScore?: unknown;
        teamQuizRules?: Partial<{ gameFeatures: string; powerups: Partial<LocalPowerups> }>;
      } = { ...mappedDefaults };
      
      if (storedQuizSettings) {
        try {
          const parsedQuizSettings = JSON.parse(storedQuizSettings);
          console.log('GameSetupPanel: Found stored quiz-specific settings:', parsedQuizSettings);
          
          // Override quiz defaults with stored settings
          finalSettings = {
            ...finalSettings,
            ...parsedQuizSettings
          };
        } catch (error) {
          console.error('Error parsing stored quiz settings:', error);
        }
      }

      // 3. Apply final settings to component state
      console.log('GameSetupPanel: Applying final settings:', finalSettings);
      
      setSelectedTheme(finalSettings.theme);
      const teamQuizRules = finalSettings.teamQuizRules;
      setSelectedGameFeatures(usesScoreModePowers
        ? teamQuizRules?.gameFeatures ?? TEAM_QUIZ_DEFAULT_RULES.gameFeatures
        : finalSettings.gameFeatures);
      setIntensityTimeLimit(finalSettings.intensityTimeLimit);
      const storedLength = finalSettings.gameLength;
      if (storedLength === 'short' || storedLength === 'regular' || storedLength === 'long') {
        setGameLength(storedLength);
      }
      setNinjaTargetScore(isNinjaTargetScore(finalSettings.ninjaTargetScore)
        ? finalSettings.ninjaTargetScore
        : DEFAULT_NINJA_TARGET_SCORE);
      setLimitedGuesses(finalSettings.limitedGuesses);
      setPowerups(usesScoreModePowers
        ? { ...TEAM_QUIZ_DEFAULT_RULES.powerups, ...teamQuizRules?.powerups }
        : { ...DEFAULT_POWERUPS, ...finalSettings.powerups });
      
      // Update audio settings (merge with existing localStorage logic)
      setSettings(prev => ({
        ...prev,
        music: finalSettings.music,
        sounds: finalSettings.sounds
      }));

    } catch (error) {
      console.error('Error processing quiz defaultSettings:', error);
    }
  }, [quizId, resolvedDefaults, usesScoreModePowers]);

  // --- Handlers (Placeholders) ---
  const handleAddTeam = () => {
    if (isFixedTwoTeams) return;
    if (newTeamName.trim()) {
      setTeams([
        ...teams,
        { id: `t${Date.now()}`, name: newTeamName.trim() },
      ]);
      setNewTeamName('');
    }
  };

  const handleTeamNameChange = (id: string, newName: string) => {
    setTeams(teams.map(team => (team.id === id ? { ...team, name: newName } : team)));
  };

  const handleRemoveTeam = (id: string) => {
    if (isFixedTwoTeams) return;
    setTeams(teams.filter(team => team.id !== id));
  };

  // Helper function to save quiz-specific settings to localStorage
  const saveQuizSettings = (updatedSettings: Record<string, unknown>, forTeamQuiz = false) => {
    if (!quizId) return;
    
    try {
      const quizSpecificStorageKey = `pixi-engine/quiz-settings-${quizId}`;
      const existingSettings = localStorage.getItem(quizSpecificStorageKey);
      const currentSettings = existingSettings ? JSON.parse(existingSettings) : {};
      
      const newSettings = forTeamQuiz
        ? { ...currentSettings, teamQuizRules: { ...currentSettings.teamQuizRules, ...updatedSettings } }
        : { ...currentSettings, ...updatedSettings };
      localStorage.setItem(quizSpecificStorageKey, JSON.stringify(newSettings));
      console.log(`GameSetupPanel: Saved quiz-specific settings for ${quizId}:`, newSettings);
    } catch (error) {
      console.error('Error saving quiz-specific settings:', error);
    }
  };

  const handleSettingToggle = (setting: keyof LocalGameSettings) => {
    setSettings(prev => {
        const newState = !prev[setting];
        
        // Save to quiz-specific localStorage
        const settingUpdate = setting === 'music' ? { music: newState } : { sounds: newState };
        saveQuizSettings(settingUpdate);
        
        // Also update global localStorage for backward compatibility
        try {
            const STORAGE_KEY = 'pixi-engine/audio_settings';
            const storedSettingsRaw = localStorage.getItem(STORAGE_KEY);
            const storedSettings = storedSettingsRaw ? JSON.parse(storedSettingsRaw) : {};
            
            // Update the corresponding MUTE state (inverted logic)
            if (setting === 'music') {
                storedSettings.musicMuted = !newState; 
                console.log(`GameSetupPanel: Setting persisted musicMuted to ${!newState}`);
            } else if (setting === 'sounds') {
                storedSettings.sfxMuted = !newState;
                 console.log(`GameSetupPanel: Setting persisted sfxMuted to ${!newState}`);
            }
            
            // Ensure volume exists if creating settings for the first time
            if (storedSettings.volume === undefined) {
                storedSettings.volume = 0.3; // Default volume
            }

            localStorage.setItem(STORAGE_KEY, JSON.stringify(storedSettings));

        } catch (error) {
            console.error("Error saving setting to localStorage from GameSetupPanel:", error);
        }

        return { ...prev, [setting]: newState }; 
    });
  };

  const handleThemeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const newTheme = event.target.value;
    setSelectedTheme(newTheme);
    saveQuizSettings({ theme: newTheme });
  };

  const handleGameFeaturesChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const newGameFeatures = event.target.value;
    setSelectedGameFeatures(newGameFeatures);
    saveQuizSettings({ gameFeatures: newGameFeatures }, usesScoreModePowers);
  };

  const handleIntensityClick = (value: number) => {
    setIntensityTimeLimit(value);
    saveQuizSettings({ intensityTimeLimit: value });
  };

  const handleGameLengthClick = (value: GameLengthId) => {
    setGameLength(value);
    saveQuizSettings({ gameLength: value });
  };

  const handleNinjaTargetScore = (value: NinjaTargetScore) => {
    setNinjaTargetScore(value);
    saveQuizSettings({ ninjaTargetScore: value });
  };

  const handleGuessesClick = (value: number) => {
    const newValue = limitedGuesses === value ? null : value;
    setLimitedGuesses(newValue);
    saveQuizSettings({ limitedGuesses: newValue });
  };

  const handlePowerupToggle = (powerup: keyof LocalPowerups) => {
    setPowerups(prev => {
      const newPowerups = { ...prev, [powerup]: !prev[powerup] };
      saveQuizSettings({ powerups: newPowerups }, usesScoreModePowers);
      return newPowerups;
    });
  };

  /**
   * Constructs the game configuration object from the current state
   * and calls the onStartGame prop.
   */
  const handlePlayGame = () => {
    if (!assetsReady || isStartingPlay) return;
    const splashPayload: SplashPowerupsData | undefined = isSplashDash
      ? {
          enabled: splashPowerups.enabled,
          intervalSeconds: splashPowerups.intervalSeconds,
          radioactive: splashPowerups.radioactive,
          immunity: splashPowerups.immunity,
        }
      : undefined;
    const ninjaPayload: NinjaPowerupsData | undefined = isNinjaClimb
      ? {
          enabled: ninjaPowerups.enabled,
          teleport: ninjaPowerups.teleport,
          rope: ninjaPowerups.rope,
          smoke: ninjaPowerups.smoke,
          shortcuts: ninjaPowerups.shortcuts,
        }
      : undefined;
    const config: LocalConfig = {
      teams: isFixedTwoTeams ? teams.slice(0, 2) : teams,
      settings,
      theme: selectedTheme,
      gameFeatures: selectedGameFeatures,
      intensityTimeLimit,
      gameLength: isTugOfWar ? gameLength : undefined,
      ninjaTargetScore: isNinjaClimb ? ninjaTargetScore : undefined,
      // While limited-guesses UI is hidden, keep the feature inactive
      limitedGuesses: SHOW_LIMITED_GUESSES ? limitedGuesses : null,
      powerups,
      splashPowerups: splashPayload,
      ninjaPowerups: ninjaPayload,
    };
    console.log('Calling onStartGame with setup config:', config);
    void onStartGame(config);
  };

  /**
   * Calls the onGoBack prop when the back button is clicked.
   */
  const handleBackClick = () => {
      console.log("Back button clicked - calling onGoBack");
      onGoBack();
  }

  // --- Render ---
  return (
    // Apply themeWrapper and the *local* dynamic theme class for preview
    <div className={`${themeClassName} relative flex w-full min-h-screen flex-col items-center justify-start overflow-x-hidden px-3 pb-8 pt-16 grandstander sm:px-4 portrait:sm:pt-20 landscape:pt-3 landscape:pb-4` }>
      {/* Background Elements (like clouds - placeholder) */}


      {/* Back Button */}
       <button
        onClick={handleBackClick}
        className="buttonIcon z-30 border-2 border-[var(--input-border)] !left-3 !right-auto !top-3 sm:!left-auto sm:!right-6 sm:!top-6 landscape:!top-2 sm:landscape:!right-4 sm:landscape:!top-2"
        aria-label="Back to game mode selection"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>
      </button>

      <div className="z-20 mx-auto w-full max-w-4xl rounded-[24px] border-2 border-[var(--border-dark)] bg-[var(--panel-bg)] p-4 shadow-solid filter-blur-sm sm:rounded-[32px] sm:p-8 landscape:p-3 sm:landscape:p-5">

        {/* Quiz Title */}
        {resolvedTitle && (
            <h2 className="grandstander mb-3 break-words px-1 text-center text-xl font-semibold text-[var(--text-color)] sm:mb-4 sm:text-2xl landscape:mb-2">
              {resolvedTitle}
            </h2>
        )}
        {isSplashDash && (
          <p className="text-center text-sm text-[var(--text-color)] mb-4 opacity-80">
            Splash Dash · 2-player race
          </p>
        )}
        {isNinjaClimb && (
          <p className="text-center text-sm text-[var(--text-color)] mb-4 opacity-80">
            Ninja Climb · 2-team mountain race · BETA
          </p>
        )}
        {isTugOfWar && (
          <p className="text-center text-sm text-[var(--text-color)] mb-4 opacity-80">
            Tug of War · 2 teams · first to 3 · BETA
          </p>
        )}

        {/* Play Button / loading fill bar */}
        <div className={`text-center mb-4 flex flex-col justify-center items-center landscape:mb-2`}>
          {assetsReady ? (
            <button
              onClick={handlePlayGame}
              disabled={isStartingPlay}
              className="grandstander buttonXLarge buttonPlaySetup w-full max-w-[16.2rem] disabled:opacity-70"
            >
              {isStartingPlay ? 'Starting…' : 'Play'}
            </button>
          ) : (
            <div
              className="relative h-[3.15rem] w-full max-w-[16.2rem] overflow-hidden rounded-full border-[5px] border-[var(--primary-accent-600)] bg-white shadow-[3.6px_5.4px_0px_0px_var(--primary-accent-hover)] sm:h-[3.825rem]"
              role="progressbar"
              aria-valuenow={Math.round(assetsProgress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Loading game assets"
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#114257] transition-[width] duration-150 ease-out"
                style={{ width: `${Math.max(0, Math.min(100, assetsProgress * 100))}%` }}
              />
              <span className="relative z-10 flex h-full items-center justify-center text-2xl font-bold grandstander text-[#114257] mix-blend-difference">
                {Math.round(assetsProgress * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Teams Section */}
        <div className={"mb-3 flex flex-col justify-center items-center"}>
          <ul className="mb-2 mt-8 flex w-full flex-col items-center gap-1.5 text-base sm:flex-row sm:flex-wrap sm:justify-center sm:text-xl">
            {teams.map((team, index) => (
              <li key={team.id} className="flex w-full max-w-sm items-center gap-1.5">
                <span className="w-8 shrink-0 rounded-[10px] border-2 border-[var(--input-border)] bg-[var(--input-label-grey)] p-1 text-center font-bold text-[var(--text-light)]">{index + 1}</span>
                <input
                  type="text"
                  value={team.name}
                  onChange={(e) => handleTeamNameChange(team.id, e.target.value)}
                  className="inputfield min-w-0 flex-1 rounded-[10px] border-2 border-[var(--input-border)] px-2 py-1 text-sm text-[var(--heading-color)] sm:px-3 sm:text-base"
                  aria-label={`Team ${index + 1} name`}
                />
                 {!isFixedTwoTeams && (
                   <button onClick={() => handleRemoveTeam(team.id)} className={`buttonRemoveTeam text-xl`} aria-label={`Remove team ${team.name}`}>&times;</button>
                 )}
              </li>
            ))}
          </ul>
          {!isFixedTwoTeams && (
          <div className="flex w-full max-w-sm items-center">
            <input
              type="text"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              placeholder="New team name"
              className="inputField grandstander min-w-0 !px-2 !py-1 !text-sm"
            />
            <Button
              variant="solidAccent"
              onClick={handleAddTeam}
              className="grandstander relative -top-0.5 ml-2 border-[3px] h-7 px-3 pt-[5px] text-sm"
            >
              add
            </Button>
          </div>
          )}
        </div>

        {/* Settings Section */}
        <div className={`mb-3 flex flex-col justify-center items-center text-sm`}>
          <h2 className={`grandstander text-lg font-semibold text-[var(--text-color)] mb-1 pt-0`}>Settings:</h2>
          <div className="flex flex-row flex-wrap items-center justify-center gap-x-3 gap-y-1">
            {(Object.keys(settings) as Array<keyof LocalGameSettings>)
              .filter(key => key === 'music' || key === 'sounds') // Only show music/sounds
              .map((key) => (
              <label key={key} className={`label flex space-between items-center mb-1 text-sm`}> {/* Add flex styles */} 
                 <span className={`text-[var(--text-color)] capitalize`}> {/* Text first */} 
                   {key === 'music' ? 'Music' : key === 'sounds' ? 'Sound Effects' : key}
                 </span>
                 <Switch
                    checked={settings[key]} // Checked state from local component state
                    onCheckedChange={() => handleSettingToggle(key)} // Call handler on change
                    className={`relative inline-block w-12 h-6 rounded-full`}
                    aria-label={key === 'music' ? 'Toggle Music' : 'Toggle Sound Effects'}
                 />
               </label>
            ))}
          </div>

          <div className="flex flex-row flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {/* Theme Selection */}
            <div className={`flex flex-row gap-2 items-center mb-2 justify-center`}>
              <label htmlFor="theme-select" className={'text-[var(--text-color)] text-sm'}>Theme:</label>
              <select
                id="theme-select"
                value={selectedTheme}
                onChange={handleThemeChange}
                className={`selectField !py-1 !text-sm`}
              >
                <option value="basic">Basic (clouds)</option>
                <option value="dark">Dark Mode</option>
                <option value="forest">Forest</option>
                {/* Add other theme options here */}
              </select>
            </div>

            {/* Game Features Selection — Team Quiz + Ninja Climb */}
            {!isSplashDash && !isTugOfWar && (
            <div className={`flex flex-row gap-2 items-center mb-2 justify-center`}>
              <label htmlFor="features-select" className={`text-[var(--text-color)] text-sm`}>Game Mode:</label>
              <select
                id="features-select"
                value={selectedGameFeatures}
                onChange={handleGameFeaturesChange}
                className={`selectField !py-1 !text-sm`}
              >
                <option value="basic" >Basic</option>
                <option value="boosted">Boosted mode</option>
                {/* Add other feature set options here */}
              </select>
            </div>
            )}
          </div>
        </div>


        {/* Options grid */}
        <div className={`optionsGrid md:max-w-5xl md:mx-auto ${
          !isSplashDash && !isNinjaClimb && !isTugOfWar && !usesScoreModePowers ? 'optionGridSingle' : ''
        }`}>
          {/* Box 1: Intensity — used by Team Quiz and Splash Dash question timers */}
          <div className={'optionBox'}>
            <div className={`relative mb-2 text-lg`}> 
              <svg className={`w-12 h-12`} xmlns="http://www.w3.org/2000/svg" width="75" height="78" viewBox="0 0 75 78" fill="none">
                <path d="M0 38C0 17.5655 16.5655 1 37 1C57.4345 1 74 17.5655 74 38V41C74 61.4345 57.4345 78 37 78C16.5655 78 0 61.4345 0 41V38Z" fill="var(--primary-accent)"/>
                <path d="M8 39.5C8 23.7599 20.7599 11 36.5 11H37.5C53.2401 11 66 23.7599 66 39.5C66 55.2401 53.2401 68 37.5 68H36.5C20.7599 68 8 55.2401 8 39.5Z" fill="white"/>
                <path d="M75 38.5C75 33.4441 74.0559 28.4377 72.2216 23.7667C70.3873 19.0957 67.6987 14.8514 64.3094 11.2764C60.9201 7.70133 56.8963 4.86544 52.4679 2.93064C48.0396 0.995831 43.2932 -2.21e-07 38.5 0V38.5H75Z" fill="white"/>
              </svg>
              <span className='absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-2xl font-bold text-gray-700'> 
                {intensityTimeLimit}
              </span>
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>
              {isFixedTwoTeams ? 'Time per question' : 'Increase intensity with a time limit'}
            </h3>
            <div className={`buttonGroup`}>
              {[10, 15, 20].map(time => (
                <button
                  key={time}
                  onClick={() => handleIntensityClick(time)}
                  className={`buttonChoice ${intensityTimeLimit === time ? 'buttonChoiceActive' : ''}`}
                >
                  {time}
                </button>
              ))}
            </div>
          </div>

          {isNinjaClimb && (
            <div className="optionBox">
              <h3 id="ninja-target-score" className="mb-2 text-md font-semibold text-[var(--text-color)]">
                Summit target
              </h3>
              <div className="buttonGroup flex-wrap" role="group" aria-labelledby="ninja-target-score">
                {NINJA_TARGET_SCORES.map((score) => (
                  <button
                    key={score}
                    type="button"
                    aria-pressed={ninjaTargetScore === score}
                    onClick={() => handleNinjaTargetScore(score)}
                    className={`buttonChoice ${ninjaTargetScore === score ? 'buttonChoiceActive' : ''}`}
                  >
                    {score.toLocaleString('en-US')}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-center text-sm text-[var(--text-color)]" aria-live="polite">
                Up to {ninjaQuestionLimit} questions total.
                {' '}{formatPlayTime(ninjaQuestionLimit, intensityTimeLimit)} of question time
                at the full timer, plus animations. Reaching the summit can finish the race sooner.
              </p>
            </div>
          )}

          {isTugOfWar && (
          <div className={'optionBox'}>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>
              How long to play
            </h3>
            <div className={`buttonGroup`}>
              {GAME_LENGTH_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleGameLengthClick(option.id)}
                  className={`buttonChoice ${gameLength === option.id ? 'buttonChoiceActive' : ''}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-center text-sm text-[var(--text-color)]">
              {resolvedQuestionCount > 0
                ? `${formatPlayTime(
                      tugTurnsForLength(resolvedQuestionCount, 2, gameLength),
                      intensityTimeLimit
                    )}. A team can win sooner by hanging 3 banners.`
                : 'The time estimate appears once this quiz has questions.'}
            </p>
          </div>
          )}

          {isSplashDash ? (
          <>
          {/* Splash: Power-ups master + interval */}
          <div className={'optionBox'}>
            <div className={`mb-2 text-lg`}>
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 512 512" fill="var(--primary-accent)"><path d="M218.4 24.72c-14.2 0-30.5 3.56-49.5 11.88c77.2 8.6 65.9 91.4 14.1 106.2c-65.4 18.7-131.31-23.7-98.34-99.2c-39.67 18.95-42.17 80.8-12.93 111.5C141.3 227.9 56.9 279 37.25 200.7C-1.929 326.2 60.34 489.5 258.7 489.5c250.7 0 282-374.7 129.2-415.04c26.5 43.04-13.1 70.94-24.9 73.14c-51.3 9.9-58.1-122.89-144.6-122.88m37.5 118.08c4.5 0 9.4 1.1 12.8 2.9l115.9 67.1c7.4 4.1 7.4 10.9 0 15.2l-115.9 66.9c-7.2 4.3-18.5 4.3-25.7 0L126.8 228c-7.3-4.3-7.3-11.1 0-15.2L243 145.7c3.4-1.8 7.9-2.9 12.9-2.9m-89 62.6c-21.6-.4-33.1 15-18.2 24.3c9.6 4.8 23.7 4.4 32.7-.8c8.8-5.3 9.5-13.7 1.5-19.4c-4.3-2.5-10-4-16-4.1m178.6.1c-20.8.4-31.3 15.5-16.3 24.5c9.6 4.9 23.9 4.6 33-.7c8.9-5.3 9.5-13.9 1.2-19.6c-4.2-2.4-9.9-4-15.9-4.2zm-89 0c-6.6-.1-13 1.5-17.7 4.2c-10.2 5.6-10.4 15.1-.6 20.9c9.9 5.8 25.8 5.6 35.1-.6c15-9 4.6-24.3-16.8-24.5m-141 41c1.5.1 3.4.5 5.6 1.6l111.5 64.5c7.2 4.1 12.9 14.2 12.9 22.5v119.7c0 8.3-5.7 11.7-12.9 7.6L121.2 398c-7.4-4.3-13.2-14.2-13.2-22.6V255.7c0-6.2 3-9.2 7.5-9.2m281.3 0c4.2 0 7.2 3 7.2 9.2v119.7c0 8.4-6 18.3-13 22.6l-111.5 64.4c-7.2 4.1-12.9.7-12.9-7.6V335.1c0-8.3 5.7-18.4 12.9-22.5L391 248.1c2.1-1.1 4.2-1.5 5.8-1.6m-185 65.5h-1.1c-5.3.4-8.5 4.8-8.5 11.6c-.6 10.4 7.2 24.1 16.9 29.8c9.8 5.6 17.6 1.1 17.2-9.9c.2-14.2-13.3-31.1-24.5-31.5m130.9 21.8c-11.2.1-24.8 17.2-24.7 31.4c.1 10.4 7.7 14.4 17.2 8.9c9.4-5.5 17-18.3 17.1-28.8c0-6.7-3.3-11.1-8.5-11.5zm-216.9 22.5c-5.4.3-8.7 4.7-8.7 11.6c-.5 10.5 7.3 24.1 17 29.8c9.8 5.5 17.6 1 17.2-10.1c0-14.5-14.1-31.8-25.5-31.3"/></svg>
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Power-ups</h3>
            <div className={`buttonGroup mb-3`}>
              <button
                type="button"
                onClick={() => setSplashPowerups((p) => ({ ...p, enabled: true }))}
                className={`buttonChoice ${splashPowerups.enabled ? 'buttonChoiceActive' : ''}`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => setSplashPowerups((p) => ({ ...p, enabled: false }))}
                className={`buttonChoice ${!splashPowerups.enabled ? 'buttonChoiceActive' : ''}`}
              >
                Off
              </button>
            </div>
            <p className="text-sm text-[var(--text-color)] mb-2 opacity-80">How often pickups appear</p>
            <div className={`buttonGroup`}>
              {SPLASH_POWERUP_INTERVAL_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() =>
                    setSplashPowerups((p) => ({
                      ...p,
                      intervalSeconds: sec as SplashPowerupIntervalSeconds,
                    }))
                  }
                  className={`buttonChoice ${
                    splashPowerups.intervalSeconds === sec ? 'buttonChoiceActive' : ''
                  }`}
                >
                  {formatSplashIntervalLabel(sec)}
                </button>
              ))}
            </div>
          </div>

          {/* Splash: which power-ups — same toggle style as Team Quiz */}
          <div className={'optionBox'}>
            <div className={`mb-2 text-lg`}>
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 512 512" fill="var(--primary-accent)"><path d="M218.4 24.72c-14.2 0-30.5 3.56-49.5 11.88c77.2 8.6 65.9 91.4 14.1 106.2c-65.4 18.7-131.31-23.7-98.34-99.2c-39.67 18.95-42.17 80.8-12.93 111.5C141.3 227.9 56.9 279 37.25 200.7C-1.929 326.2 60.34 489.5 258.7 489.5c250.7 0 282-374.7 129.2-415.04c26.5 43.04-13.1 70.94-24.9 73.14c-51.3 9.9-58.1-122.89-144.6-122.88m37.5 118.08c4.5 0 9.4 1.1 12.8 2.9l115.9 67.1c7.4 4.1 7.4 10.9 0 15.2l-115.9 66.9c-7.2 4.3-18.5 4.3-25.7 0L126.8 228c-7.3-4.3-7.3-11.1 0-15.2L243 145.7c3.4-1.8 7.9-2.9 12.9-2.9m-89 62.6c-21.6-.4-33.1 15-18.2 24.3c9.6 4.8 23.7 4.4 32.7-.8c8.8-5.3 9.5-13.7 1.5-19.4c-4.3-2.5-10-4-16-4.1m178.6.1c-20.8.4-31.3 15.5-16.3 24.5c9.6 4.9 23.9 4.6 33-.7c8.9-5.3 9.5-13.9 1.2-19.6c-4.2-2.4-9.9-4-15.9-4.2zm-89 0c-6.6-.1-13 1.5-17.7 4.2c-10.2 5.6-10.4 15.1-.6 20.9c9.9 5.8 25.8 5.6 35.1-.6c15-9 4.6-24.3-16.8-24.5m-141 41c1.5.1 3.4.5 5.6 1.6l111.5 64.5c7.2 4.1 12.9 14.2 12.9 22.5v119.7c0 8.3-5.7 11.7-12.9 7.6L121.2 398c-7.4-4.3-13.2-14.2-13.2-22.6V255.7c0-6.2 3-9.2 7.5-9.2m281.3 0c4.2 0 7.2 3 7.2 9.2v119.7c0 8.4-6 18.3-13 22.6l-111.5 64.4c-7.2 4.1-12.9.7-12.9-7.6V335.1c0-8.3 5.7-18.4 12.9-22.5L391 248.1c2.1-1.1 4.2-1.5 5.8-1.6m-185 65.5h-1.1c-5.3.4-8.5 4.8-8.5 11.6c-.6 10.4 7.2 24.1 16.9 29.8c9.8 5.6 17.6 1.1 17.2-9.9c.2-14.2-13.3-31.1-24.5-31.5m130.9 21.8c-11.2.1-24.8 17.2-24.7 31.4c.1 10.4 7.7 14.4 17.2 8.9c9.4-5.5 17-18.3 17.1-28.8c0-6.7-3.3-11.1-8.5-11.5zm-216.9 22.5c-5.4.3-8.7 4.7-8.7 11.6c-.5 10.5 7.3 24.1 17 29.8c9.8 5.5 17.6 1 17.2-10.1c0-14.5-14.1-31.8-25.5-31.3"/></svg>
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Activate power-ups</h3>
            <div className={`buttonGroup`}>
              {SPLASH_POWERUP_DEFINITIONS.map((def) => {
                const active = splashPowerups[def.id];
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() =>
                      setSplashPowerups((p) => ({
                        ...p,
                        [def.id]: !p[def.id],
                      }))
                    }
                    className={`buttonChoice ${active ? 'buttonChoiceActive' : ''}`}
                  >
                    {def.label}
                  </button>
                );
              })}
            </div>
          </div>
          </>
          ) : isNinjaClimb ? (
          <>
          <div className={'optionBox'}>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Ninja power-ups</h3>
            <div className={`buttonGroup mb-3`}>
              <button
                type="button"
                onClick={() => setNinjaPowerups((p) => ({ ...p, enabled: true }))}
                className={`buttonChoice ${ninjaPowerups.enabled ? 'buttonChoiceActive' : ''}`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => setNinjaPowerups((p) => ({ ...p, enabled: false }))}
                className={`buttonChoice ${!ninjaPowerups.enabled ? 'buttonChoiceActive' : ''}`}
              >
                Off
              </button>
            </div>
            <p className="text-sm text-[var(--text-color)] mb-2 opacity-80">
              Each team starts with one charge of each enabled power.
            </p>
            <div className={`buttonGroup`}>
              {NINJA_POWERUP_DEFINITIONS.map((def) => {
                const active = ninjaPowerups[def.id];
                return (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() =>
                      setNinjaPowerups((p) => ({
                        ...p,
                        [def.id]: !p[def.id],
                      }))
                    }
                    className={`buttonChoice ${active ? 'buttonChoiceActive' : ''}`}
                    title={def.description}
                  >
                    {def.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className={'optionBox'}>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Mountain shortcuts</h3>
            <p className="text-sm text-[var(--text-color)] mb-2 opacity-80">
              Forest and cave risk nodes (ladder or snake).
            </p>
            <div className={`buttonGroup`}>
              <button
                type="button"
                onClick={() => setNinjaPowerups((p) => ({ ...p, shortcuts: true }))}
                className={`buttonChoice ${ninjaPowerups.shortcuts ? 'buttonChoiceActive' : ''}`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => setNinjaPowerups((p) => ({ ...p, shortcuts: false }))}
                className={`buttonChoice ${!ninjaPowerups.shortcuts ? 'buttonChoiceActive' : ''}`}
              >
                Off
              </button>
            </div>
          </div>
          </>
          ) : usesScoreModePowers ? (
          <>
          {/* Box 2: Limited Guesses — hidden for now; keep for later */}
          {SHOW_LIMITED_GUESSES && (
          <div className={'optionBox'}>
            <div className={`flex flex-row text-lg justify-center items-center gap-1 mb-2 min-h-[24px]`}> 
              {limitedGuesses !== null && limitedGuesses > 0 ? (
                Array.from({ length: limitedGuesses }).map((_, index) => (
                  <svg className={`w-8 h-8`} key={`heart-${index}`} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="var(--primary-accent)">
                    <path d="M21.19 12.683c-2.5 5.41-8.62 8.2-8.88 8.32a.85.85 0 0 1-.62 0c-.25-.12-6.38-2.91-8.88-8.32c-1.55-3.37-.69-7 1-8.56a4.93 4.93 0 0 1 4.36-1.05a6.16 6.16 0 0 1 3.78 2.62a6.15 6.15 0 0 1 3.79-2.62a4.93 4.93 0 0 1 4.36 1.05c1.78 1.56 2.65 5.19 1.09 8.56"/>
                  </svg>
                ))
              ) : null }
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Raise the stakes with limited guesses</h3>
            <div className={`buttonGroup`}>
              {[1, 3, 5].map(guess => (
                <button
                  key={guess}
                  onClick={() => handleGuessesClick(guess)}
                  className={`buttonChoice ${limitedGuesses === guess ? 'buttonChoiceActive' : ''}`}
                >
                  {guess}
                </button>
              ))}
            </div>
          </div>
          )}

          {/* Box 3: Power-ups — Team Quiz spin wheel only */}
          <div className={'optionBox'}>
            <div className={`mb-2 text-lg`}>
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 512 512" fill="var(--primary-accent)"><path d="M218.4 24.72c-14.2 0-30.5 3.56-49.5 11.88c77.2 8.6 65.9 91.4 14.1 106.2c-65.4 18.7-131.31-23.7-98.34-99.2c-39.67 18.95-42.17 80.8-12.93 111.5C141.3 227.9 56.9 279 37.25 200.7C-1.929 326.2 60.34 489.5 258.7 489.5c250.7 0 282-374.7 129.2-415.04c26.5 43.04-13.1 70.94-24.9 73.14c-51.3 9.9-58.1-122.89-144.6-122.88m37.5 118.08c4.5 0 9.4 1.1 12.8 2.9l115.9 67.1c7.4 4.1 7.4 10.9 0 15.2l-115.9 66.9c-7.2 4.3-18.5 4.3-25.7 0L126.8 228c-7.3-4.3-7.3-11.1 0-15.2L243 145.7c3.4-1.8 7.9-2.9 12.9-2.9m-89 62.6c-21.6-.4-33.1 15-18.2 24.3c9.6 4.8 23.7 4.4 32.7-.8c8.8-5.3 9.5-13.7 1.5-19.4c-4.3-2.5-10-4-16-4.1m178.6.1c-20.8.4-31.3 15.5-16.3 24.5c9.6 4.9 23.9 4.6 33-.7c8.9-5.3 9.5-13.9 1.2-19.6c-4.2-2.4-9.9-4-15.9-4.2zm-89 0c-6.6-.1-13 1.5-17.7 4.2c-10.2 5.6-10.4 15.1-.6 20.9c9.9 5.8 25.8 5.6 35.1-.6c15-9 4.6-24.3-16.8-24.5m-141 41c1.5.1 3.4.5 5.6 1.6l111.5 64.5c7.2 4.1 12.9 14.2 12.9 22.5v119.7c0 8.3-5.7 11.7-12.9 7.6L121.2 398c-7.4-4.3-13.2-14.2-13.2-22.6V255.7c0-6.2 3-9.2 7.5-9.2m281.3 0c4.2 0 7.2 3 7.2 9.2v119.7c0 8.4-6 18.3-13 22.6l-111.5 64.4c-7.2 4.1-12.9.7-12.9-7.6V335.1c0-8.3 5.7-18.4 12.9-22.5L391 248.1c2.1-1.1 4.2-1.5 5.8-1.6m-185 65.5h-1.1c-5.3.4-8.5 4.8-8.5 11.6c-.6 10.4 7.2 24.1 16.9 29.8c9.8 5.6 17.6 1.1 17.2-9.9c.2-14.2-13.3-31.1-24.5-31.5m130.9 21.8c-11.2.1-24.8 17.2-24.7 31.4c.1 10.4 7.7 14.4 17.2 8.9c9.4-5.5 17-18.3 17.1-28.8c0-6.7-3.3-11.1-8.5-11.5zm-216.9 22.5c-5.4.3-8.7 4.7-8.7 11.6c-.5 10.5 7.3 24.1 17 29.8c9.8 5.5 17.6 1 17.2-10.1c0-14.5-14.1-31.8-25.5-31.3"/></svg> 
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Activate power-ups</h3>
            <div className={`buttonGroup`}>
              {getScoreModeSetupPowerOptions()
                .filter((opt) => opt.polarity === 'buff')
                .map((opt) => (
                  <button
                    key={opt.setupKey}
                    onClick={() => handlePowerupToggle(opt.setupKey as keyof LocalPowerups)}
                    className={`buttonChoice ${powerups[opt.setupKey as keyof LocalPowerups] ? 'buttonChoiceActive' : ''}`}
                  >
                    {opt.name}
                  </button>
                ))}
            </div>
          </div>

          {/* Box 4: Power-downs */}
          <div className={'optionBox'}>
            <div className={`mb-2 text-lg`}>
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="var(--primary-accent)">
                <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 15h-2v-2h2Zm0-4h-2V7h2Z"/>
              </svg>
            </div>
            <h3 className={`font-semibold mb-2 text-md text-[var(--text-color)]`}>Power-downs</h3>
            <div className={`buttonGroup`}>
              {getScoreModeSetupPowerOptions()
                .filter((opt) => opt.polarity === 'debuff')
                .map((opt) => (
                  <button
                    key={opt.setupKey}
                    onClick={() => handlePowerupToggle(opt.setupKey as keyof LocalPowerups)}
                    className={`buttonChoice ${powerups[opt.setupKey as keyof LocalPowerups] ? 'buttonChoiceActive' : ''}`}
                  >
                    {opt.name}
                  </button>
                ))}
            </div>
          </div>
          </>
          ) : null}
        </div>

      </div>

      <div className={`backgroundOverlay`}>
        {/* Placeholder for cloud/theme background image/element */}
      </div>

    </div>
  );
};

export default GameSetupPanel;
