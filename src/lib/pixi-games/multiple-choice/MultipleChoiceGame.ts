import { BaseGame, BaseGameState, GameState } from '@/lib/pixi-engine/game/BaseGame';
import { PixiEngineManagers } from '@/lib/pixi-engine/core/PixiEngine';
import { GameConfig } from '@/lib/pixi-engine/config/GameConfig';
import { DOUBLE_POINTS_ID } from '@/lib/pixi-engine/config/PowerupConfig';
import { GAME_STATE_EVENTS, TIMER_EVENTS, TimerEventPayload, GAME_EVENTS, AnswerSelectedPayload, TransitionPowerupSelectedPayload } from '@/lib/pixi-engine/core/EventTypes';
import { TimerType } from '@/lib/pixi-engine/game/TimerManager';
import { GameSetupData as MultipleChoiceGameConfig } from '@/types/gameTypes';
import { QuestionData } from '@/types';
import { GifAsset } from 'pixi.js/gif';
import { MultipleChoiceDataManager } from './managers/MultipleChoiceDataManager';
import { MultipleChoiceUIManager, AnswerOptionUIData } from './managers/MultipleChoiceUIManager';
import { GameBackgroundManager } from './managers/GameBackgroundManager';
import { MultipleChoiceLayoutManager } from './managers/MultipleChoiceLayoutManager';
import { ensureFontIsLoaded } from '@/lib/pixi-engine/utils/ensureFontIsLoaded';

/**
 * Custom game state interface for MultipleChoiceGame.
 * Extends BaseGameState with game-specific properties.
 */
interface MultipleChoiceGameState extends BaseGameState {
    currentQuestionIndex: number;
    activeTeamIndex: number;
    activeTeam: string | number;
    timerCompleteCount: number;
    hasTriggeredGameOver: boolean;
    phase: 'loading' | 'playing' | 'gameOver';
}

/**
 * MultipleChoiceGame - A quiz game that presents multiple choice questions
 * and tracks player/team scores based on correct answers.
 */
export class MultipleChoiceGame extends BaseGame<MultipleChoiceGameState> {
    private dataManager!: MultipleChoiceDataManager;
    private uiManager!: MultipleChoiceUIManager;
    private backgroundManager!: GameBackgroundManager;
    private layoutManager!: MultipleChoiceLayoutManager;
    private currentAnswerOptions: AnswerOptionUIData[] = []; // Store current question's answer options
    private readonly QUESTION_TIMER_ID = 'multipleChoiceQuestionTimer';
    private resolvingTurn = false;
    
    constructor(config: GameConfig, managers: PixiEngineManagers) {
        super(config, managers);

        console.log("MultipleChoiceGame constructor - Config received:", this.config);

        if (typeof GifAsset !== 'undefined') {
            console.log("GIF Asset handler registered.");
        }
    }

    /**
     * Creates initial game state for MultipleChoiceGame
     * @returns The initial MultipleChoiceGameState
     */
    protected createInitialState(): MultipleChoiceGameState {
        const firstTeamId = this.config.teams.length > 0 ? this.config.teams[0].id : 'unknown';
        return {
            currentQuestionIndex: 0,
            activeTeamIndex: 0, 
            activeTeam: firstTeamId,
            timerCompleteCount: 0,
            hasTriggeredGameOver: false,
            phase: 'loading',
            scores: {}
        };
        }

    /**
     * Game-specific initialization implementation.
     * Loads questions, preloads media, sets up UI elements, binds events.
     * @param engineAssetsPromise - A promise that resolves when engine-level assets (like bundles) are loaded.
     */
    protected async initImplementation(engineAssetsPromise: Promise<unknown>): Promise<void> {
        try {
            console.log("[MultipleChoiceGame] initImplementation: Starting...");
            
            // Show initial loading transition (non-auto-hiding)
            console.log("[MultipleChoiceGame] initImplementation: Calling showTransition (loading)...'"); 
            await this.showTransition({ type: 'loading', message: 'Getting Ready...', autoHide: false });
            console.log("[MultipleChoiceGame] initImplementation: AFTER await showTransition (loading) - Screen is visible.");

            // Initialize Layout Manager first (it has no dependencies)
            const { width, height } = this.pixiApp.getScreenSize();
            this.layoutManager = new MultipleChoiceLayoutManager(width, height);
            console.log("[MultipleChoiceGame] Layout Manager initialized with screen size:", width, "x", height);

            // --- Instantiate and Load Data Manager ---
            console.log("[MultipleChoiceGame] Config check before DataManager:", { 
                quizId: this.config?.quizId, 
                questionHandling: this.config?.questionHandling,
                assetLoaderExists: !!this.assetLoader 
            }); // Log values being passed

            if (!this.config.questionHandling) {
                throw new Error("Question handling configuration is missing in GameConfig.");
            }
            if (!this.config.quizId) { // Add explicit check here too
                throw new Error("Quiz ID is missing in GameConfig.");
            }

            console.log("[MultipleChoiceGame] Attempting to instantiate DataManager...");
            this.dataManager = new MultipleChoiceDataManager(
                this.config.quizId, 
                this.config.questionHandling,
                this.assetLoader 
            );
            console.log("[MultipleChoiceGame] DataManager instantiated:", this.dataManager ? 'Success' : 'FAILED'); // Check if assigned

            // Check if it's defined RIGHT BEFORE using it
            if (!this.dataManager) {
                 throw new Error("[MultipleChoiceGame] CRITICAL ERROR: this.dataManager is still undefined after instantiation attempt!");
            }

            console.log("[MultipleChoiceGame] Attempting to call dataManager.loadData()...");
            const gameDataPromise = this.dataManager.loadData(); // Line 96 (approx) - Error source
            // --- End Data Manager Init ---

            // Wait for both engine assets AND game data to load concurrently
            console.log("[MultipleChoiceGame] initImplementation: Awaiting Promise.all for engine assets and game data...");
            await Promise.all([engineAssetsPromise, gameDataPromise]);
            console.log("[MultipleChoiceGame] initImplementation: Promise.all COMPLETED. All assets/data loaded.");
            if (this.isDestroyed) return;

            // Now that loading is done, hide the transition screen
            console.log("[MultipleChoiceGame] initImplementation: Calling hideTransition()...");
            this.hideTransition();
            console.log("[MultipleChoiceGame] initImplementation: AFTER hideTransition(). Screen hidden.");

            // Show turn transition screen to indicate whose turn it is
            const firstTeamName = this.config.teams[0]?.name || 'Team 1';
            console.log("[MultipleChoiceGame] initImplementation: Showing turn transition for first team...");
            
            await this.showTransition({ 
                type: 'turn', 
                message: `${firstTeamName}'s Turn!`, 
                duration: 2000, 
                autoHide: true
            });
            console.log("[MultipleChoiceGame] initImplementation: Turn transition completed.");
            if (this.isDestroyed) return;

            // Proceed with UI setup using loaded data
            console.log("[MultipleChoiceGame] initImplementation: Ensuring font loaded...");
            await ensureFontIsLoaded('Grandstander');
            console.log("[MultipleChoiceGame] initImplementation: Setting up UI...");

            // --- Instantiate Background Manager ---
            console.log("[MultipleChoiceGame] Instantiating GameBackgroundManager...");
            this.backgroundManager = new GameBackgroundManager(
                this.pixiApp,
                this.themeConfig, // Pass the full themeConfig (PixiThemeConfig type)
                this.eventBus
            );
            // Add its view BEHIND everything else (at index 0)
            this.view.addChildAt(this.backgroundManager.getView(), 0);
            console.log("[MultipleChoiceGame] GameBackgroundManager instantiated and view added.");
            // --- End Background Manager Init ---

            // --- Instantiate UI Manager ---
            console.log("[MultipleChoiceGame] Instantiating UIManager...");
            // Define the gameRef object with necessary callbacks/getters
             const gameRefForUIManager = {
                 handleAnswerSelected: this._handleAnswerSelected.bind(this),
                 isPowerUpActive: this.isPowerUpActive.bind(this), // Pass BaseGame method
                 // TODO: Refine how power-up deactivation is handled. Need instance ID.
                 deactivatePowerUpInstance: (instanceId: string) => {
                     console.warn(`[GameRef] Deactivate power-up instance ${instanceId} - Needs implementation in BaseGame/PowerUpManager`);
                     this.powerUpManager.deactivatePowerUp(instanceId); // Assuming BaseGame has powerUpManager
                 },
                 getPowerUpTargetId: () => this.getState()?.activeTeam,
                 updateCurrentAnswerOptions: this.updateCurrentAnswerOptions.bind(this),
                 powerUpManager: this.powerUpManager
             };
            this.uiManager = new MultipleChoiceUIManager(
                this.pixiApp,
                this.eventBus,
                this.assetLoader,
                this.themeConfig.pixiConfig, // Pass the Pixi-specific theme part
                gameRefForUIManager, // Pass the callback reference object
                this.layoutManager // Pass the layout manager instance
            );
            // Add the UI Manager's view ON TOP of the background
            this.view.addChild(this.uiManager.getView());
             // Add the timer container ON TOP
             this.view.addChild(this.uiManager.getTimerContainer());
            console.log("[MultipleChoiceGame] UIManager instantiated and view added.");
            // --- End UI Manager Init ---

            this.dataManager.initializeSequencer(this.config.teams.length);

            await this._showQuestionTurn('Get Ready!', 2000);
            if (this.isDestroyed) return;

            // Show the first question using the sequencer
            console.log("[MultipleChoiceGame] initImplementation: Calling _showQuestion() for first question...");
            this._showQuestion();
            console.log("[MultipleChoiceGame] initImplementation: AFTER _showQuestion() for first question.");

            // Bind game-specific events after UI and data are ready
            this._bindGameEvents();

            this.setState({ phase: 'playing' }); 
            
            console.log(`${this.constructor.name}: Initialized successfully.`);

        } catch (error) {
            console.error(`Error initializing ${this.constructor.name}:`, error);
            console.log("[MultipleChoiceGame] initImplementation: Hiding transition in CATCH block...");
            // Ensure transition is hidden even if an error occurs AFTER it was shown
            this.hideTransition(); 
            this.setState({ hasTriggeredGameOver: true, phase: 'gameOver' });
            this._unbindGameEvents();
            // Ensure UIManager is destroyed if init fails after its creation
            this.uiManager?.destroy();
            this.backgroundManager?.destroy();
            throw error; // Re-throw error after cleanup attempt
        }
    }

    /**
     * Binds event listeners for game events
     */
    private _bindGameEvents(): void {
        console.log("[MultipleChoiceGame] _bindGameEvents: START Registering listeners...");
        // Explicitly bind 'this' context to the handler functions
        this.registerEventListener(TIMER_EVENTS.TIMER_COMPLETED, this._handleTimerComplete.bind(this));
        // --- Add Pause/Resume Listeners ---
        this.registerEventListener(GAME_STATE_EVENTS.GAME_PAUSED, this._handleGamePaused.bind(this));
        this.registerEventListener(GAME_STATE_EVENTS.GAME_RESUMED, this._handleGameResumed.bind(this));
        // --- End Add Listeners ---
        console.log("[MultipleChoiceGame] _bindGameEvents: END Registering listeners.");
    }

    /**
     * Unbinds all event listeners
     */
    private _unbindGameEvents(): void {
        this.unregisterEventListener(TIMER_EVENTS.TIMER_COMPLETED, this._handleTimerComplete.bind(this));
        // --- Unregister Pause/Resume Listeners ---
        this.unregisterEventListener(GAME_STATE_EVENTS.GAME_PAUSED, this._handleGamePaused.bind(this));
        this.unregisterEventListener(GAME_STATE_EVENTS.GAME_RESUMED, this._handleGameResumed.bind(this));
        // --- End Unregister ---
    }

    /**
     * Start gameplay after initialization
     */
    public start(): void {
        if (this.gameState !== GameState.INITIALIZED) {
            console.warn("Cannot start game that is not initialized");
            return;
        }

        this.gameState = GameState.STARTED;
        console.log(`${this.constructor.name}: Game started`);
        
        // Start with the first question (already displayed during init)
        // The timer was already started during init as well
    }

    /**
     * Update game logic each frame
     * @param delta Time elapsed since last frame
     */
    public update(delta: number): void {
        // PixiEngine passes milliseconds; tolerate seconds if a caller sends them.
        const deltaTimeMs = delta > 5 ? delta : delta * 1000;
        this.powerUpManager.update(deltaTimeMs);

        if (this.transitionScreen) {
            this.transitionScreen.update(deltaTimeMs);
        }
    }

    /**
     * Render game elements
     */
    public render(): void {
        // Currently all rendering is handled by PIXI automatically
        // But custom rendering logic could be added here
    }

    /**
     * Clean up resources during game end
     */
    protected endImplementation(): void {
        console.log(`${this.constructor.name}: End implementation`);
        
        // --- Add Guard for Timer Removal ---
        if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
            this.timerManager.removeTimer(this.QUESTION_TIMER_ID);
            console.log(`[MultipleChoiceGame.endImplementation] Timer ${this.QUESTION_TIMER_ID} removed.`);
        } else {
            console.warn(`[MultipleChoiceGame.endImplementation] Timer '${this.QUESTION_TIMER_ID}' not found when attempting removal.`);
        }
        // --- End Guard ---

        // Disable interaction with answer buttons
        this.uiManager?.setAnswerButtonsEnabled(false);
        
        // Any other end-game logic (could show final scores, etc.)
        this.uiManager?.clearQuestionState();
    }

    /**
     * Clean up all resources during game destruction
     */
    protected destroyImplementation(): void {
        console.log(`[!!! MultipleChoiceGame !!!] Entering destroyImplementation`);
        console.log(`${this.constructor.name}: Destroying...`);
        this._unbindGameEvents();

         // --- Add Guard for Timer Removal ---
         if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
             this.timerManager.removeTimer(this.QUESTION_TIMER_ID);
             console.log(`[MultipleChoiceGame.destroyImplementation] Timer ${this.QUESTION_TIMER_ID} removed.`);
         } else {
            // This might be expected if destroy is called due to init failure
            console.log(`[MultipleChoiceGame.destroyImplementation] Timer '${this.QUESTION_TIMER_ID}' not found during destroy (might be expected).`);
         }
         // --- End Guard ---

        // Check if uiManager exists right before calling destroy
        console.log(`[!!! MultipleChoiceGame !!!] uiManager exists?`, !!this.uiManager);
        // Delegate UI destruction to the UI Manager
        this.uiManager?.destroy();
        this.backgroundManager?.destroy();
        // @ts-expect-error - uiManager is intentionally set to null after destruction for cleanup.
        this.uiManager = null;

        this.view.removeChildren(); // Clear game's main view
        console.log(`${this.constructor.name}: Destroy complete.`);
    }

    /**
     * Shows the next question using Data and UI Managers.
     */
    private _showQuestion(): void {
        if (this.isDestroyed) return;
        if (!this.dataManager || !this.uiManager) {
            console.error("Cannot show question: Managers not initialized.");
            this._triggerGameOver();
            return;
        }

        const question = this.dataManager.getNextQuestion();
        if (!question) {
            console.log("[MultipleChoiceGame] _showQuestion: DataManager indicates sequence finished.");
            if (!this.getState().hasTriggeredGameOver) {
                this._triggerGameOver();
            }
            return;
        }
        
        // UI Manager handles clearing old state
        this.uiManager.clearQuestionState();
        
        // Clear stored answer options
        this.currentAnswerOptions = [];

        // UI Manager handles displaying the new question content
        this.uiManager.updateQuestionContent(question);

        // Game logic creates the answer options data structure
        const generatedOptions = this._createAnswerOptions(question);
        
        // Store the current answer options for use in answer selection
        this.currentAnswerOptions = generatedOptions;

        // UI Manager handles creating and displaying buttons
        this.uiManager.setupAnswerButtons(question.id, generatedOptions);

        // Blurred Vision: answers start blurred and clear over ~10s
        const activeTeamId = this.getState().activeTeam;
        if (activeTeamId && this.isPowerUpActive('blurred_vision', activeTeamId)) {
            const definition = this.powerUpManager.getPowerupDefinition('blurred_vision');
            const clearMs = (definition?.effectParams?.clearDurationMs as number) ?? 5000;
            this.uiManager.applyBlurredVision(clearMs);
            this.powerUpManager.deactivatePowerUpByTypeAndTarget('blurred_vision', activeTeamId);
        }

        // Start the timer (Engine Manager)
        this._startQuestionTimer(); // This also updates the UI via UIManager's listener

        // Update state
        this.setState({ 
            currentQuestionIndex: this.dataManager.getCurrentProgressIndex() - 1 
        });
        
        // Question counter now handled in transition screen
        const currentIndex = this.getState().currentQuestionIndex;
        const totalQuestions = this.dataManager.getTotalQuestionsToAsk();
        this.uiManager.updateQuestionCounter(currentIndex, totalQuestions);
        
        console.log(`[MultipleChoiceGame] Showing question index ${this.getState().currentQuestionIndex} ...`);
    }

    private _createAnswerOptions(question: QuestionData): AnswerOptionUIData[] {
        const answers = (question.answers as string[]) ?? [];
        
        // Create answer options with their original indices
        const answerOptions = answers.map((answerText: string, i: number) => {
            const optionId = `${question.id}-opt-${i}`;
            const isCorrect = answerText === question.correctAnswer;
            return { id: optionId, text: answerText, isCorrect: isCorrect, length: answerText.length };
        });
        
        // Shuffle the answer options to randomize their positions
        const shuffledOptions = this._shuffleArray([...answerOptions]);
        
        console.log(`[MultipleChoiceGame] Shuffled ${shuffledOptions.length} answer options for question ${question.id}`);
        console.log(`[MultipleChoiceGame] Shuffled options:`, shuffledOptions.map(opt => ({ id: opt.id, text: opt.text, isCorrect: opt.isCorrect })));
        return shuffledOptions;
    }

    /**
     * Shuffles an array using Fisher-Yates algorithm for true randomization
     */
    private _shuffleArray<T>(array: T[]): T[] {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    /**
     * Updates the current answer options (used by UIManager after 50/50 power-up)
     */
    public updateCurrentAnswerOptions(options: AnswerOptionUIData[]): void {
        console.log(`[MultipleChoiceGame] Updating current answer options: ${options.length} options`);
        this.currentAnswerOptions = options;
    }
    
    private _startQuestionTimer(): void {
        const specificConfig = this.config as unknown as MultipleChoiceGameConfig;
        let questionDuration = specificConfig.intensityTimeLimit * 1000;
        const currentTeamId = this.getState().activeTeam;

        if (currentTeamId) {
             const timeExtensionActive = this.isPowerUpActive('time_extension', currentTeamId);
             if (timeExtensionActive) {
                 const definition = this.powerUpManager.getPowerupDefinition('time_extension');
                 const extraTimeMs = (definition?.effectParams?.amount as number || 0) * 1000;
                 questionDuration += extraTimeMs;
                 this.powerUpManager.deactivatePowerUpByTypeAndTarget('time_extension', currentTeamId);
             }

             const fasterClockActive = this.isPowerUpActive('faster_clock', currentTeamId);
             if (fasterClockActive) {
                 const definition = this.powerUpManager.getPowerupDefinition('faster_clock');
                 const factor = (definition?.effectParams?.durationFactor as number) ?? 0.8;
                 questionDuration = Math.max(1000, Math.floor(questionDuration * factor));
                 this.powerUpManager.deactivatePowerUpByTypeAndTarget('faster_clock', currentTeamId);
             }
        }

        this.timerManager.createTimer(this.QUESTION_TIMER_ID, questionDuration, TimerType.COUNTDOWN);
        this.timerManager.startTimer(this.QUESTION_TIMER_ID);

        console.log(`Created and started timer ${this.QUESTION_TIMER_ID} for ${questionDuration}ms`);

        // Update initial display via UIManager
        this.uiManager?.updateTimerDisplay(questionDuration);
    }

    /**
     * Handles user selection of an answer option. Triggered by UIManager via callback.
     */
    private async _handleAnswerSelected(questionId: string, selectedGeneratedOptionId: string): Promise<void> {
        console.log(`[MultipleChoiceGame] _handleAnswerSelected received: Q:${questionId}, O:${selectedGeneratedOptionId}`);
        if (!this.dataManager || !this.uiManager) {
             console.error("_handleAnswerSelected: Managers not ready.");
             return;
        }
        if (this.getState().hasTriggeredGameOver) { return; }
        if (this.resolvingTurn) return;

        // Delegate disabling buttons
        this.uiManager.setAnswerButtonsEnabled(false);

        const question = this.dataManager.getQuestionById(questionId);
        if (!question) {
             console.error(`_handleAnswerSelected: Could not find question data ID ${questionId}`);
             this.uiManager.setAnswerButtonsEnabled(true); // Re-enable if error
             return;
        }

        // Use the stored answer options instead of regenerating them
        const generatedOptions = this.currentAnswerOptions;
        if (generatedOptions.length === 0) {
             console.error(`_handleAnswerSelected: No stored answer options found for question ${questionId}`);
             this.uiManager.setAnswerButtonsEnabled(true); // Re-enable if error
             return;
        }
        
        const selectedOption = generatedOptions.find(o => o.id === selectedGeneratedOptionId);
        if (!selectedOption) {
             console.error(`_handleAnswerSelected: Could not find selected option ID ${selectedGeneratedOptionId} in stored options`);
             this.uiManager.setAnswerButtonsEnabled(true); // Re-enable if error
             return;
        }

        // Process the answer (emits events, stops timer, updates score via rules)
        this.resolvingTurn = true;
        this._processAnswerSelection(question, selectedOption, generatedOptions);

        await this._advanceAfterFeedback();
    }

    /**
     * Process a user's answer selection
     */
    private _processAnswerSelection(
        question: QuestionData,
        selectedOption: AnswerOptionUIData,
        generatedOptions: AnswerOptionUIData[]
    ): void {
        const isCorrect = !!selectedOption.isCorrect;
        const currentTeamId = this.getState().activeTeam;
        console.log(`Answer selected: ${selectedOption.id}, Correct: ${isCorrect}, Team: ${currentTeamId}`);

        // --- Add Guard for Timer Check ---
        let remainingTimeMs = 0; // Default to 0 if timer doesn't exist
        if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
            remainingTimeMs = this.timerManager.getTimeRemaining(this.QUESTION_TIMER_ID);
            console.log(`[MultipleChoiceGame] Remaining time: ${remainingTimeMs}ms`);
        } else {
            console.warn(`[MultipleChoiceGame._processAnswerSelection] Timer '${this.QUESTION_TIMER_ID}' not found when getting remaining time.`);
        }
        // --- End Guard ---
        
        let scoreMultiplier = 1;
        if (isCorrect && this.powerUpManager.deactivatePowerUpByTypeAndTarget(DOUBLE_POINTS_ID, currentTeamId)) {
            scoreMultiplier = 2;
        }

        // Comeback: multi-round 1.5× points while its own timer is running
        if (currentTeamId && isCorrect && this.isPowerUpActive('comeback', currentTeamId)) {
            const definition = this.powerUpManager.getPowerupDefinition('comeback');
            const boost = (definition?.effectParams?.multiplier as number) ?? 1.5;
            scoreMultiplier *= boost;
            console.log(
                `[MultipleChoiceGame] Comeback active (${this.powerUpManager.getRemainingDurationMs('comeback', currentTeamId)}ms left). Multiplier now ${scoreMultiplier}`
            );
        }
        
        // Calculate score modification if applicable (e.g., for progressive scoring)
        // This is where the score multiplier would be applied.
        // For now, we just include it in the payload. Rules/ScoringManager should handle it.

        // Show visual feedback using theme
        this.uiManager?.showAnswerFeedback(generatedOptions, selectedOption.id);

        // Emit event with the ID of the team that just answered AND remaining time
        const payload: AnswerSelectedPayload = {
            questionId: question.id,
            selectedOptionId: selectedOption.id,
            isCorrect,
            teamId: currentTeamId,
            remainingTimeMs: remainingTimeMs,
            scoreMultiplier: scoreMultiplier
        };
        console.log(`[MultipleChoiceGame._processAnswerSelection] Emitting ANSWER_SELECTED payload:`, payload);
        this.emitEvent(GAME_EVENTS.ANSWER_SELECTED, payload);

        // --- Add Guard for Timer Removal ---
        if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
            this.timerManager.removeTimer(this.QUESTION_TIMER_ID);
            console.log(`[MultipleChoiceGame] Timer ${this.QUESTION_TIMER_ID} removed.`);
        } else {
             console.warn(`[MultipleChoiceGame._processAnswerSelection] Timer '${this.QUESTION_TIMER_ID}' not found when attempting removal.`);
        }
        // --- End Guard ---

        console.log(`[MultipleChoiceGame] _processAnswerSelection finished. Next team calculation deferred to handler.`);
    }

    private _triggerGameOver(): void {
        // Check if already triggered
        if (this.getState().hasTriggeredGameOver) {
             console.log("triggerGameOver: Already triggered. Skipping emission/cleanup.");
             return;
         }
        
        // Hide transition screen if it happens to be visible during game over trigger
        console.log("[MultipleChoiceGame] _triggerGameOver: Calling hideTransition()...");
        this.hideTransition();
        console.log("[MultipleChoiceGame] _triggerGameOver: AFTER hideTransition().");


        // Update state
        this.setState({ 
            hasTriggeredGameOver: true,
            phase: 'gameOver'
        });

        console.log("Triggering Game Over (Emission/Cleanup)");
        this.uiManager?.setAnswerButtonsEnabled(false);

        // Emit game ended event
        this.emitEvent(GAME_STATE_EVENTS.GAME_ENDED);
        console.log(`Emitted ${GAME_STATE_EVENTS.GAME_ENDED} event.`);

        // End the game through BaseGame lifecycle method
        this.end();

        // Clear UI
        this.uiManager?.clearQuestionState();
    }

    private async _handleTimerComplete(payload: TimerEventPayload): Promise<void> {
        console.log(`[MultipleChoiceGame] _handleTimerComplete: Entered function for timer ${payload.timerId}`);
        if (this.resolvingTurn) return;

        // Check 1: Is it the correct timer?
        if (payload.timerId !== this.QUESTION_TIMER_ID) {
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Ignoring timer ${payload.timerId}, expected ${this.QUESTION_TIMER_ID}`); // Added log
            return;
        }

        // Check 2: Is game already over?
        if (this.getState().hasTriggeredGameOver) {
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Game already over. Exiting.`); // Added log
            return;
        }

        this.resolvingTurn = true;
        // Check 3: Update timer count state
        try {
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Updating timerCompleteCount...`); // Added log
            this.setState({
                timerCompleteCount: this.getState().timerCompleteCount + 1
            });
            console.log(`[MultipleChoiceGame] _handleTimerComplete: timerCompleteCount updated.`); // Added log
        } catch (error) {
            console.error(`[MultipleChoiceGame] _handleTimerComplete: Error setting timerCompleteCount state:`, error); // Added log
            return; // Stop if state update fails
        }

        // Log that we passed the state update
        console.log(`[MultipleChoiceGame] _handleTimerComplete: Passed state update.`); // Added log

        // Check 4: Disable buttons and handle time up visuals/event
        try {
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Calling _setAnswerButtonsEnabled(false)...`); // Added log
            this.uiManager?.setAnswerButtonsEnabled(false);
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Calling _handleTimeUp...`); // Added log
            this._handleTimeUp(); // This now includes logging inside it
            console.log(`[MultipleChoiceGame] _handleTimerComplete: Returned from _handleTimeUp.`); // Added log
        } catch (error) {
            console.error(`[MultipleChoiceGame] _handleTimerComplete: Error during button disable or _handleTimeUp:`, error); // Added log
            return; // Stop if this section fails
        }

        await this._advanceAfterFeedback();
    }

    private _handleTimeUp(): void {
        if (!this.dataManager || !this.uiManager) return;
        // Get current question based on state index
        const currentQuestionIndex = this.getState().currentQuestionIndex;
        const allQuestions = this.dataManager.getAllQuestions();
        const question = currentQuestionIndex >= 0 && currentQuestionIndex < allQuestions.length
                          ? allQuestions[currentQuestionIndex]
                          : undefined; // Find question safely

        const currentTeamId = this.getState().activeTeam;
        
        console.log(`[MultipleChoiceGame] _handleTimeUp: Started for Team ID: ${currentTeamId} on Question ID: ${question?.id}`);
        
        if (question) {
            console.log(`[MultipleChoiceGame] _handleTimeUp: Calling _showTimeUpFeedback...`);
            this._showTimeUpFeedback(question); // Show visual feedback first
            console.log(`[MultipleChoiceGame] _handleTimeUp: AFTER _showTimeUpFeedback.`);
            
            // Emit ANSWER_SELECTED event for timeout (incorrect answer)
            const payload: AnswerSelectedPayload = {
                questionId: question.id,
                selectedOptionId: null, // Indicate no option was selected
                isCorrect: false,
                teamId: currentTeamId,
                remainingTimeMs: 0 // Explicitly set 0 time for timeout
            };
            console.log(`[MultipleChoiceGame] _handleTimeUp: Emitting ANSWER_SELECTED event...`);
            this.emitEvent(GAME_EVENTS.ANSWER_SELECTED, payload);
            console.log(`[MultipleChoiceGame] _handleTimeUp: AFTER emitting ANSWER_SELECTED event.`);

            } else {
            console.warn(`[MultipleChoiceGame] _handleTimeUp: Timer complete for question index ${this.getState().currentQuestionIndex}, but question data not found.`);
            }
        
        console.log(`[MultipleChoiceGame] _handleTimeUp: Finished.`);
    }

    private _showTimeUpFeedback(question: QuestionData): void {
        if (!this.uiManager) return;
        const generatedOptions = this._createAnswerOptions(question);
        this.uiManager.showAnswerFeedback(generatedOptions, null);
    }

    private async _advanceAfterFeedback(): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (this.isDestroyed || this.getState().hasTriggeredGameOver) return;

        if (this.dataManager.isSequenceFinished()) {
            this._triggerGameOver();
            return;
        }

        const nextTeamIndex = (this.getState().activeTeamIndex + 1) % this.config.teams.length;
        const nextTeam = this.config.teams[nextTeamIndex];
        if (nextTeamIndex === 0) {
            this.powerUpManager.recordTeamQuizRound(this.scoringManager.getAllScores());
        }
        this.setState({ activeTeamIndex: nextTeamIndex, activeTeam: nextTeam.id });
        await this._showQuestionTurn(nextTeam.name + "'s Turn!", 3000);
        if (this.isDestroyed || this.getState().hasTriggeredGameOver) return;

        this._showQuestion();
        this.uiManager.setAnswerButtonsEnabled(true);
        this.resolvingTurn = false;
    }

    private async _showQuestionTurn(message: string, duration: number): Promise<void> {
        const questionIndex = this.dataManager.getCurrentProgressIndex();
        const total = this.dataManager.getTotalQuestionsToAsk();
        const team = this.config.teams[this.getState().activeTeamIndex];
        const scores = this.scoringManager.getAllScores();
        const guaranteed = this.powerUpManager.shouldGuaranteeDoublePoints(team.id, questionIndex, total, scores)
            && this.activatePowerUp(DOUBLE_POINTS_ID, team.id);
        const segments = !guaranteed && questionIndex >= this.config.teams.length
            ? this.powerUpManager.getWheelSegmentsForSpin(team.id, scores)
            : [];

        await this.showTransition({
            type: 'turn',
            message: guaranteed ? team.name + ' gets Double Points!' : message,
            duration,
            autoHide: true,
            triggerPowerupRoll: segments.length > 0,
            powerupWheelSegments: segments,
            questionCounter: { current: questionIndex + 1, total },
        });
    }

    /**
     * Overrides BaseGame method to handle the power-up selected during transition.
     * Activates the selected power-up for the team whose turn is about to begin.
     */
    protected override _handlePowerupSelected(payload: TransitionPowerupSelectedPayload): void {
        super._handlePowerupSelected(payload);

        const targetTeamId = this.getState().activeTeam;
        console.log(
          `[MultipleChoiceGame._handlePowerupSelected] Arrow selected '${payload.selectedPowerupId}' for team ${targetTeamId}`
        );

        if (payload.selectedPowerupId === 'none') {
            return;
        }

        if (targetTeamId === undefined) {
            console.warn(
              `[MultipleChoiceGame] Could not determine target team for '${payload.selectedPowerupId}'.`
            );
            return;
        }

        const activationResult = this.activatePowerUp(payload.selectedPowerupId, targetTeamId);
        console.log(
          `[MultipleChoiceGame] Power-up activation result:`,
          activationResult ? `Instance ID ${activationResult.instanceId}` : activationResult
        );
    }

    // --- Add Pause/Resume Handlers for Game Logic ---
    private _handleGamePaused(): void {
        console.log("[MultipleChoiceGame] Received GAME_PAUSED. Attempting to pause question timer.");
        // --- Add Guard Check ---
        if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
             this.timerManager.pauseTimer(this.QUESTION_TIMER_ID);
        } else {
             console.warn(`[MultipleChoiceGame] Cannot pause timer: TimerManager or timer ID '${this.QUESTION_TIMER_ID}' not found.`);
        }
        // --- End Guard Check ---
    }

    private _handleGameResumed(): void {
         console.log("[MultipleChoiceGame] Received GAME_RESUMED. Attempting to resume question timer.");
         // --- Add Guard Check ---
         if (this.timerManager && this.timerManager.getTimer(this.QUESTION_TIMER_ID)) {
             this.timerManager.resumeTimer(this.QUESTION_TIMER_ID);
         } else {
             console.warn(`[MultipleChoiceGame] Cannot resume timer: TimerManager or timer ID '${this.QUESTION_TIMER_ID}' not found.`);
         }
         // --- End Guard Check ---
    }
    // --- End Add Handlers ---
}
