package com.thesis.mobile.ui.theme

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Component-internal geometry and ratios that section 2.5 does not name (Deep Dive values from
 * deep-dive-visual-language.md section 4). They live in ui/theme so no file outside ui/theme holds a numeric dp
 * (6.1, F2 criterion); only the kit (ui/components) reads them, screens never do (internal). F1 may fold them into
 * ThesisSpace / ThesisType later (HANDOFF-F2 #1); the kit then reads the new names.
 */
internal object Kit {
    /** Status badge vertical padding (DD phase badge 3 x 8). */
    val badgePaddingV: Dp = 3.dp

    /** KPI cell horizontal padding (DD 12 x 14). */
    val kpiCellPaddingH: Dp = 14.dp

    /** KPI grid: 3 columns from this width (2 below). */
    val kpiThreeColumnsFrom: Dp = 560.dp

    /** Gap between chips in a ChipRow and badges in a FlowRow (DD chip nav gap 6). */
    val chipGap: Dp = 6.dp

    /** SegmentedControl inner padding around the indicator. */
    val segmentInset: Dp = 4.dp

    /** StageProgress ring and the NoteBlock saved check. */
    val stageRing: Dp = 12.dp

    /** Ring stroke for StageProgress, selection controls and the arc spinner. */
    val ringStroke: Dp = 1.5.dp

    /** Checkbox box and radio ring. */
    val selectionControl: Dp = 18.dp

    /** Radio dot. */
    val radioDot: Dp = 8.dp

    /** Meter track height in lists and grids. */
    val meterTrack: Dp = 4.dp

    /** Meter track height for the one subject meter. */
    val meterTrackSubject: Dp = 8.dp

    /** ValueSlider thumb. */
    val sliderThumb: Dp = 22.dp

    /** PagerDots dot. */
    val pagerDot: Dp = 6.dp

    /** LiveDot ring growth (3 dp at rest to 5 dp at the peak). */
    val liveRingFrom: Dp = 3.dp
    val liveRingTo: Dp = 5.dp

    /** Chart area height: compact cards (featured charts use 240, PR-2 chart kit). */
    val chartCompact: Dp = 180.dp

    /** ChartReadout cursor dot. */
    val readoutDot: Dp = 4.dp

    /** Dashed border pattern for "Not seen yet" (dash, gap). */
    val dash: Dp = 6.dp
    val dashGap: Dp = 4.dp

    /** Link underline offset below the baseline. */
    val underlineOffset: Dp = 2.dp

    /**
     * Compact TickerRow (Names density option) columns: ticker, figure ("$1,234.56") and change caption
     * ("+12 since Tue"), so every compact row aligns. Minimums; the ticker column is multiplied by the font scale.
     * Above [COMPACT_ALIGNED_MAX_SCALE] the row uses the comfortable layout instead.
     */
    val compactTickerColumn: Dp = 64.dp

    /** Largest font scale at which compact TickerRows keep their aligned one-line columns (they fit 360 dp). */
    const val COMPACT_ALIGNED_MAX_SCALE = 1.15f
    val compactFigureColumn: Dp = 72.dp
    val compactCaptionColumn: Dp = 96.dp

    /**
     * Comfortable TickerRow: narrowest width the company name may take beside the ticker. Below it the name is
     * dropped rather than measured to a sliver or nothing (rubric A4 at 360 dp with a long caption).
     */
    val tickerCompanyMin: Dp = 56.dp

    /** CompareTable: minimum value column width and cell padding. */
    val tableColumnMin: Dp = 88.dp
    val tableCellPaddingH: Dp = 12.dp
    val tableCellPaddingV: Dp = 10.dp

    /** CompareTable fit: the compact (8 dp) and tight (6 dp) cell paddings it steps down to before it scrolls. */
    val tableCellPaddingCompactH: Dp = 8.dp
    val tableCellPaddingTightH: Dp = 6.dp

    /** CompareTable scroll cue: ink at this alpha, fading in at the edge where more columns wait. */
    const val TABLE_SCROLL_SHADE_ALPHA = 0.12f

    /**
     * ThesisTextField: how far the floating label stands above the outline. Material3 pads an OutlinedTextField
     * with a label at the top by its internal `OutlinedTextFieldTopPadding`; the kit's own fill starts this far
     * down so it lines up with the outline. Material3 1.3 (compose-bom 2025.04.00) made that padding
     * `BodySmallLineHeight / 2` = 8 sp, so it grows with the font scale (1.2.1 had a fixed 8 dp): kept in sp to
     * follow it, or the fill shows as a band above the outline at 1.3x and 2.0x (PR-4a regression pass).
     */
    val fieldLabelOverhang: TextUnit = 8.sp

    /** SuggestionList: rows shown before it scrolls. */
    const val SUGGESTIONS_MAX = 6

    /** Highlighter band: from 54% to 96% of the line box (DD .story .o). */
    const val HIGHLIGHT_FROM = 0.54f
    const val HIGHLIGHT_TO = 0.96f

    /** Drop cap size relative to the story font size (DD 3.6em over two lines; tuned to 2 Newsreader lines). */
    const val DROP_CAP_SCALE = 3.25f

    /** LoadingHairline highlight: share of the width and its accent alpha. */
    const val HAIRLINE_HIGHLIGHT_WIDTH = 0.20f
    const val HAIRLINE_HIGHLIGHT_ALPHA = 0.20f

    /** Meter fill in lists and grids: ink2 at this alpha. */
    const val METER_FILL_ALPHA = 0.60f

    /** StatusBadge border: tone colour mixed into line2 by this share. */
    const val BADGE_TONE_MIX = 0.55f

    /** LiveDot ring alpha (peak to rest). */
    const val LIVE_RING_ALPHA_FROM = 0.18f
    const val LIVE_RING_ALPHA_TO = 0.06f

    /** Chart fignum ("CHART 3") accent alpha (DD .9). */
    const val FIGNUM_ALPHA = 0.90f

    /** DockPanel detents, as a share of the window height. */
    const val DOCK_DETENT_HALF = 0.45f
    const val DOCK_DETENT_FULL = 0.85f

    /** NoteBlock preview lines and NotesTrail older-entry preview lines. */
    const val NOTE_PREVIEW_LINES = 3
    const val TRAIL_PREVIEW_LINES = 4

    /** Snackbar on screen: plain, and with an action (Undo). */
    const val SNACKBAR_MS = 4_000L
    const val SNACKBAR_ACTION_MS = 8_000L

    /** Pull-to-refresh arc stroke (playbook section 15: a heavier line than the 1.5 dp rings). */
    val refreshStroke: Dp = 2.25.dp

    /** Pull-to-refresh arc inset inside its 48 dp disc, as a share of the disc (a 19 dp arc in 48 dp). */
    const val REFRESH_ARC_INSET = 0.30f

    /** Pull-to-refresh arc: sweep at full pull and while refreshing (degrees). */
    const val REFRESH_SWEEP_MAX = 300f
    const val REFRESH_SWEEP_SPINNING = 90f
}
