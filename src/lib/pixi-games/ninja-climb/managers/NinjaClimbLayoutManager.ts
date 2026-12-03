export const TURN_POWER_WIDTH = 86
export const TURN_POWER_HEIGHT = 100
export const TURN_POWER_GAP = 8
export const TURN_POWER_LABEL_WIDTH = 127

export interface NinjaClimbLayoutProfile {
  skyBandHeight: number
  bottomBarHeight: number
  questionFontSize: number
  questionCounterFontSize: number
  answerFontSize: number
  cloudWidth: number
  cloudHeight: number
  sidePadding: number
  topPadding: number
  ninjaDisplaySize: number
  timerRadius: number
  /** Extra drop below the React nav cluster so the timer is not covered. */
  timerNavClearance: number
  questionImageMaxWidth: number
  questionImageMaxHeight: number
  questionImageMaxUpscale: number
  /** Maximum left inset for question content, in addition to the screen padding. */
  questionImageGap: number
  stepHeight: number
  stepsPerSection: number
  pathMargin: number
}

export class NinjaClimbLayoutManager {
  private currentLayoutProfile!: NinjaClimbLayoutProfile
  private screenWidth = 0

  private readonly defaultProfile: NinjaClimbLayoutProfile = {
    skyBandHeight: 260,
    bottomBarHeight: 150,
    questionFontSize: 22,
    questionCounterFontSize: 14,
    answerFontSize: 18,
    cloudWidth: 270,
    cloudHeight: 148,
    sidePadding: 16,
    topPadding: 10,
    ninjaDisplaySize: 168,
    timerRadius: 52,
    timerNavClearance: 88,
    questionImageMaxWidth: 200,
    questionImageMaxHeight: 200,
    questionImageMaxUpscale: 1,
    questionImageGap: 32,
    stepHeight: 90,
    stepsPerSection: 4,
    pathMargin: 140,
  }

  constructor(initialScreenWidth: number, initialScreenHeight: number) {
    this.updateLayout(initialScreenWidth, initialScreenHeight)
  }

  public updateLayout(screenWidth: number, screenHeight: number): void {
    this.screenWidth = screenWidth
    this.currentLayoutProfile = this._getLayoutParameters(screenWidth, screenHeight)
  }

  public getQuestionBarLayout(powerCount: number) {
    const { sidePadding, questionImageGap } = this.getLayoutParams()
    const questionX = sidePadding + Math.min(questionImageGap, this.screenWidth * 0.035)
    const right = this.screenWidth - sidePadding - 3
    const tileWidth = powerCount > 0
      ? powerCount * TURN_POWER_WIDTH + (powerCount - 1) * TURN_POWER_GAP
      : 0
    const fullPowerWidth = tileWidth ? Math.max(tileWidth, TURN_POWER_LABEL_WIDTH) : 0
    const powerScale = fullPowerWidth
      ? Math.min(1, Math.max(0, right - questionX) * 0.48 / fullPowerWidth)
      : 1
    const powerX = right - fullPowerWidth * powerScale
    const gap = fullPowerWidth ? Math.min(20, this.screenWidth * 0.04) : 0
    return {
      questionX,
      questionWidth: Math.max(1, powerX - gap - questionX),
      powerX: powerX + (fullPowerWidth - tileWidth) * powerScale / 2,
      powerScale,
      powerLabelX: right - fullPowerWidth * powerScale / 2,
    }
  }

  public getLayoutParams(): NinjaClimbLayoutProfile {
    if (!this.currentLayoutProfile) {
      throw new Error('NinjaClimbLayoutManager: Layout profile accessed before initial calculation.')
    }
    return this.currentLayoutProfile
  }

  /** Play window between sky band and bottom bar. */
  public getPlayWindow(screenHeight: number): { top: number; bottom: number; height: number } {
    const p = this.getLayoutParams()
    const top = p.skyBandHeight
    const bottom = screenHeight - p.bottomBarHeight
    return { top, bottom, height: Math.max(1, bottom - top) }
  }

  private _getLayoutParameters(screenWidth: number, screenHeight: number): NinjaClimbLayoutProfile {
    const profile = { ...this.defaultProfile }
    this._applyResponsiveScaling(profile, screenWidth, screenHeight)
    return profile
  }

  private _applyResponsiveScaling(
    profile: NinjaClimbLayoutProfile,
    screenWidth: number,
    screenHeight: number
  ): void {
    const baseWidth = 1200
    const baseHeight = 700
    const widthScale = Math.min(1.2, Math.max(0.75, screenWidth / baseWidth))
    const heightScale = Math.min(1.2, Math.max(0.75, screenHeight / baseHeight))
    const roomy = Math.max(0, Math.min(1, (screenWidth - 940) / 360, (screenHeight - 530) / 170))
    const displayScale = Math.min(1.45, Math.max(widthScale, Math.min(screenWidth / baseWidth, screenHeight / baseHeight)))

    profile.skyBandHeight = Math.round(Math.min(screenHeight * 0.38, profile.skyBandHeight * heightScale))
    profile.bottomBarHeight = Math.round(
      Math.max(130, Math.min(225, profile.bottomBarHeight * heightScale + roomy * Math.max(0, screenHeight * 0.2 - 160)))
    )
    profile.questionFontSize = Math.round(profile.questionFontSize * widthScale + roomy * 7 * displayScale)
    profile.questionCounterFontSize = Math.round(profile.questionCounterFontSize * widthScale + roomy * 2 * displayScale)
    profile.answerFontSize = Math.round(profile.answerFontSize * widthScale)
    profile.cloudWidth = Math.round(profile.cloudWidth * widthScale)
    profile.cloudHeight = Math.round(profile.cloudHeight * heightScale)
    profile.sidePadding = Math.round(profile.sidePadding * widthScale)
    profile.topPadding = Math.round(profile.topPadding * heightScale)
    profile.ninjaDisplaySize = Math.round(profile.ninjaDisplaySize * widthScale)
    profile.timerRadius = Math.round(profile.timerRadius * widthScale)
    profile.timerNavClearance = Math.round(profile.timerNavClearance * heightScale)
    profile.questionImageMaxUpscale = 1 + roomy * 0.2
    profile.questionImageMaxWidth = Math.round(profile.questionImageMaxWidth * widthScale * profile.questionImageMaxUpscale)
    profile.questionImageMaxHeight = Math.round(profile.questionImageMaxHeight * heightScale * profile.questionImageMaxUpscale)
    profile.questionImageGap = Math.round(profile.questionImageGap * widthScale)
    profile.stepHeight = Math.round(profile.stepHeight * heightScale)
    profile.pathMargin = Math.round(profile.pathMargin * widthScale)
  }
}
