package com.thesis.mobile.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsBottomHeight
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.ChapterHeader
import com.thesis.mobile.ui.components.Eyebrow
import com.thesis.mobile.ui.components.HeroBand
import com.thesis.mobile.ui.components.PagerDots
import com.thesis.mobile.ui.components.LeadingRowDividerInset
import com.thesis.mobile.ui.components.LegalLinks
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.TertiaryButton
import com.thesis.mobile.ui.components.ThesisLink
import com.thesis.mobile.ui.components.TickerRow
import com.thesis.mobile.ui.components.ledeText
import com.thesis.mobile.ui.copy.AccountCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.ThesisMotion
import com.thesis.mobile.ui.platform.ThesisBackHandler
import com.thesis.mobile.ui.shell.HeroUnderBars
import com.thesis.mobile.ui.theme.LocalReducedMotion
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.thesisStateTone
import kotlinx.coroutines.launch

/** One onboarding page: the product fragment it shows, then its eyebrow, title and lede. */
private enum class OnboardingPage(val eyebrow: String, val title: String, val lede: String) {
    Follow(AccountCopy.ONBOARDING_FOLLOW_EYEBROW, AccountCopy.ONBOARDING_FOLLOW_TITLE, AccountCopy.ONBOARDING_FOLLOW_LEDE),
    Thesis(AccountCopy.ONBOARDING_THESIS_EYEBROW, AccountCopy.ONBOARDING_THESIS_TITLE, AccountCopy.ONBOARDING_THESIS_LEDE),
    Tools(AccountCopy.ONBOARDING_TOOLS_EYEBROW, AccountCopy.ONBOARDING_TOOLS_TITLE, AccountCopy.ONBOARDING_TOOLS_LEDE),
    DeepDive(AccountCopy.ONBOARDING_DIVE_EYEBROW, AccountCopy.ONBOARDING_DIVE_TITLE, AccountCopy.ONBOARDING_DIVE_LEDE),
}

/** Number of onboarding pages (for tests and renders). */
const val ONBOARDING_PAGE_COUNT = 4

/**
 * Steps of a page's entrance cascade (5.2: eyebrow, title, lede at 0 / 60 / 120 ms). The product fragment above the
 * eyebrow enters with it, on step 0.
 */
private const val CASCADE_STEPS = 3

/**
 * Onboarding (DESIGN-DIRECTION 5.2): one full-screen HeroBand with a pager of four pages in the order a person meets
 * the app, each a product fragment (the T mark and a sentence of Today, two companies with their thesis, the three tools, a Deep Dive
 * chapter opening; samples with numbers are labelled "Example") above an eyebrow,
 * a serif title and a lede, left-aligned on the gutter. Under the pager: page dots, the gold primary button
 * ("Continue", then "Get started") and "Skip" (on the last page, the research-tool disclaimer).
 *
 * Every page scrolls on its own and fills the pager's height with flexible space, so nothing is fixed. When the
 * fragment and the words do not fit the page (1.3x and 2.0x font scale, short screens) the eyebrow, title and lede
 * move above the fragment, so they always show without scrolling, and the page scrolls to the fragment, its bottom
 * edge fading while more is below. Each page's elements enter once, the first time it shows:
 * fade and an 8 dp rise, [ThesisMotion.Enter] each, [ThesisMotion.CrossfadeDelay] apart (the fragment with the
 * eyebrow, then the title, then the lede); nothing moves under
 * reduced motion. System back goes to the previous page.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun OnboardingScreen(
    apiBaseUrl: String,
    onComplete: () -> Unit,
    initialPage: Int = 0,
    /** Starts the app on the page where a code is typed; null: the first page only says where that is. */
    onUseCode: (() -> Unit)? = null,
) {
    val pages = OnboardingPage.entries
    val pagerState = rememberPagerState(initialPage = initialPage.coerceIn(0, pages.lastIndex)) { pages.size }
    val scope = rememberCoroutineScope()
    val reduced = LocalReducedMotion.current
    // Pages whose entrance has played (a bit per page), kept across rotation so nothing replays.
    var played by rememberSaveable { mutableIntStateOf(0) }
    val isLast = pagerState.currentPage == pages.lastIndex

    fun goTo(page: Int) {
        scope.launch {
            if (reduced) pagerState.scrollToPage(page) else pagerState.animateScrollToPage(page, animationSpec = ThesisMotion.spatialSlow())
        }
    }

    ThesisBackHandler(enabled = pagerState.currentPage > 0) { goTo(pagerState.currentPage - 1) }
    HeroUnderBars(collapsed = false)

    // The band's gold bottom rule separates it from a page below; here there is none, so the band runs one rule
    // width past the bottom of the screen and draws the rule off-screen, not along the gesture bar. The content
    // still ends at the screen edge (bottom padding of the same width). HANDOFF-G 22 asks for a HeroBand option.
    val rule = ThesisSpace.border
    HeroBand(
        modifier = Modifier
            .fillMaxSize()
            .layout { measurable, constraints ->
                val extra = rule.roundToPx()
                val tall = constraints.maxHeight + extra
                val placeable = measurable.measure(constraints.copy(minHeight = tall, maxHeight = tall))
                layout(constraints.maxWidth, constraints.maxHeight) { placeable.place(0, 0) }
            },
        contentPadding = PaddingValues(bottom = rule),
        verticalArrangement = Arrangement.Top,
    ) {
        Column(Modifier.fillMaxSize()) {
            Spacer(Modifier.windowInsetsTopHeight(WindowInsets.safeDrawing))
            HorizontalPager(
                state = pagerState,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                verticalAlignment = Alignment.Top,
            ) { index ->
                val page = pages[index]
                val showing = pagerState.currentPage == index || pagerState.targetPage == index
                OnboardingPageContent(
                    apiBaseUrl = apiBaseUrl,
                    page = page,
                    onUseCode = onUseCode,
                    showing = showing,
                    played = reduced || played and (1 shl index) != 0,
                    onPlayed = { played = played or (1 shl index) },
                )
            }
            OnboardingControls(
                apiBaseUrl = apiBaseUrl,
                pagerState = pagerState,
                isLast = isLast,
                onNext = { if (isLast) onComplete() else goTo(pagerState.currentPage + 1) },
                onSkip = onComplete,
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun OnboardingControls(
    apiBaseUrl: String,
    pagerState: PagerState,
    isLast: Boolean,
    onNext: () -> Unit,
    onSkip: () -> Unit,
) {
    val p = LocalThesisPalette.current
    Column(
        Modifier
            .fillMaxWidth()
            .widthIn(max = ThesisSpace.contentMaxWidth)
            .padding(horizontal = ThesisSpace.gutter)
            .padding(top = ThesisSpace.l),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        PagerDots(count = pagerState.pageCount, current = pagerState.currentPage)
        Spacer(Modifier.height(ThesisSpace.xxl))
        PrimaryButton(
            text = if (isLast) AccountCopy.ONBOARDING_START else AccountCopy.ONBOARDING_CONTINUE,
            onClick = onNext,
            modifier = Modifier.fillMaxWidth(),
            commit = isLast,
        )
        // Skip and, on the last page, the disclaimer share one slot. Both are always laid out (the hidden one
        // invisible, silent and inert), so the slot is as tall as the taller of the two on every page and the dots
        // and the button above never move when the last page arrives.
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = ThesisSpace.touchMin)
                .padding(top = ThesisSpace.xs),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                AccountCopy.DISCLAIMER,
                modifier = Modifier.shownIf(isLast),
                style = ThesisType.caption,
                color = p.muted,
                textAlign = TextAlign.Center,
            )
            TertiaryButton(AccountCopy.ONBOARDING_SKIP, onSkip, modifier = Modifier.shownIf(!isLast), enabled = !isLast)
        }
        // On every page, as Skip starts the app too: with no sign-up, this is the only place the terms are agreed to.
        // At large text sizes it would push the words off the page, so it follows the lede there (legalInPage).
        if (!legalInPage()) LegalLinks(apiBaseUrl = apiBaseUrl, leadText = AccountCopy.LEGAL_LEAD)
        Spacer(Modifier.height(ThesisSpace.s))
        Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.safeDrawing))
    }
}

/** Above the display-text cap the terms line scrolls with the page, right under the lede, instead of sitting fixed. */
@Composable
private fun legalInPage(): Boolean = LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE

/** Kept in the layout either way; drawn, announced and tappable only while [shown]. */
private fun Modifier.shownIf(shown: Boolean): Modifier =
    if (shown) this else this.alpha(0f).clearAndSetSemantics { }

@Composable
private fun OnboardingPageContent(
    apiBaseUrl: String,
    page: OnboardingPage,
    onUseCode: (() -> Unit)?,
    showing: Boolean,
    played: Boolean,
    onPlayed: () -> Unit,
) {
    val p = LocalThesisPalette.current
    val progress = remember { Animatable(if (played) 1f else 0f) }
    LaunchedEffect(showing, played) {
        when {
            played -> progress.snapTo(1f)
            showing -> {
                progress.animateTo(
                    targetValue = 1f,
                    animationSpec = ThesisMotion.timed(
                        reduced = false,
                        durationMillis = CASCADE_TOTAL_MILLIS,
                        easing = ThesisMotion.Linear,
                    ),
                )
                onPlayed()
            }
        }
    }
    val rise = with(LocalDensity.current) { ThesisMotion.EnterOffset.toPx() }
    fun Modifier.step(i: Int): Modifier = graphicsLayer {
        val t = cascadeAt(progress.value, i)
        alpha = t
        translationY = (1f - t) * rise
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val pageHeight = maxHeight
        val scroll = rememberScrollState()
        Layout(
            content = {
                Box(Modifier.fillMaxWidth().step(0)) { PageFragment(page) }  // with the eyebrow, at 0 ms
                Column(Modifier.fillMaxWidth()) {
                    Eyebrow(page.eyebrow, modifier = Modifier.step(0))
                    Spacer(Modifier.height(ThesisSpace.m))
                    Text(
                        page.title,
                        modifier = Modifier
                            .step(1)
                            .semantics { heading() },
                        style = ThesisType.capped(ThesisType.title),
                        color = p.ink,
                    )
                    Spacer(Modifier.height(ThesisSpace.m))
                    Text(page.lede, modifier = Modifier.step(2), style = ThesisType.lede, color = p.ink2)
                    // On the first page: a person with a new phone may skip the others.
                    if (page == OnboardingPage.Follow) {
                        Spacer(Modifier.height(ThesisSpace.m))
                        if (onUseCode != null) {
                            ThesisLink(AccountCopy.HAVE_CODE, onUseCode, Modifier.step(2))
                        } else {
                            Text(AccountCopy.HAVE_CODE_WHERE, Modifier.step(2), style = ThesisType.bodySmall, color = p.ink2)
                        }
                    }
                    if (legalInPage()) {
                        Spacer(Modifier.height(ThesisSpace.l))
                        LegalLinks(apiBaseUrl = apiBaseUrl, leadText = AccountCopy.LEGAL_LEAD)
                    }
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .fadeWhenMoreBelow(scroll, mask = p.ink, fade = ThesisSpace.x5 + ThesisSpace.xxl)
                .verticalScroll(scroll)
                .widthIn(max = ThesisSpace.contentMaxWidth)
                .padding(horizontal = ThesisSpace.gutter),
        ) { measurables, constraints ->
            val loose = constraints.copy(minHeight = 0, maxHeight = Constraints.Infinity)
            val fragment = measurables[0].measure(loose)
            val words = measurables[1].measure(loose)
            val top = ThesisSpace.xxl.roundToPx()
            val gap = ThesisSpace.x4.roundToPx()
            val bottom = ThesisSpace.l.roundToPx()
            val page = pageHeight.roundToPx()
            val width = constraints.maxWidth
            val needed = top + fragment.height + gap + words.height + bottom
            if (needed <= page || fragment.height == 0) {
                // It fits: the words sit low on every page (their top at the same place whatever the fragment).
                // A product fragment floats above them, the page's free height split 4 : 1 above it and between it
                // and the eyebrow.
                val free = (page - needed).coerceAtLeast(0)
                val above = free * 4 / 5
                layout(width, maxOf(page, needed)) {
                    fragment.place(0, top + above)
                    words.place(0, top + above + fragment.height + gap + (free - above))
                }
            } else {
                // It does not (large font scales, short screens): the eyebrow, title and lede come first, so they
                // show without scrolling, and the fragment (an illustration) follows below them.
                layout(width, maxOf(page, needed)) {
                    words.place(0, top)
                    fragment.place(0, top + words.height + gap)
                }
            }
        }
    }
}

/** Total length of a page's cascade: the last element starts [CASCADE_STEPS] - 1 delays in and runs Enter. */
private const val CASCADE_TOTAL_MILLIS = ThesisMotion.Enter + (CASCADE_STEPS - 1) * ThesisMotion.CrossfadeDelay

/** Eased 0..1 progress of cascade element [index] when the page's linear driver is at [driver]. */
internal fun cascadeAt(driver: Float, index: Int): Float {
    if (driver >= 1f) return 1f
    val elapsed = driver * CASCADE_TOTAL_MILLIS - index * ThesisMotion.CrossfadeDelay
    val t = (elapsed / ThesisMotion.Enter).coerceIn(0f, 1f)
    return ThesisMotion.EaseEnter.transform(t)
}

/** The product fragment at the top of each page: what the feature looks like in the app. */
@Composable
private fun PageFragment(page: OnboardingPage) {
    val p = LocalThesisPalette.current
    when (page) {
        // The first page opens with the T mark: the app's own face over its first sentence.
        OnboardingPage.Follow -> Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.xxl)) {
            ThesisSeal(Modifier.size(ThesisSpace.x5 * 2))
            Sample { Text(AccountCopy.ONBOARDING_FOLLOW_FRAGMENT, style = ThesisType.heroLine, color = p.ink) }
        }
        OnboardingPage.Thesis -> Picture(AccountCopy.ONBOARDING_THESIS_FRAGMENT_DESCRIPTION) { Sample(AccountCopy.ONBOARDING_EXAMPLE_SCORES) { ThesisRows() } }
        OnboardingPage.Tools -> Picture(ToolSamples.joinToString(" ") { "${it.title}: ${it.how}" }) { ToolRows() }
        OnboardingPage.DeepDive -> Sample {
            ChapterHeader(
                numeral = 2,
                label = AccountCopy.ONBOARDING_DIVE_CHAPTER,
                title = AccountCopy.ONBOARDING_DIVE_CHAPTER_TITLE,
                lede = ledeText(AccountCopy.ONBOARDING_DIVE_CHAPTER_LEAD, AccountCopy.ONBOARDING_DIVE_CHAPTER_REST, p),
                small = true,
            )
        }
    }
}

/** A sample under a plain caption that says it is one: the page's own ruled eyebrow is the only kicker (V3). */
@Composable
private fun Sample(label: String = AccountCopy.ONBOARDING_EXAMPLE, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
        Text(label, style = ThesisType.caption, color = LocalThesisPalette.current.ink2)
        content()
    }
}

/** Rows of the app as a picture: they take no taps, and TalkBack reads [description] in their place. */
@Composable
private fun Picture(description: String, content: @Composable () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clearAndSetSemantics { contentDescription = description },
    ) {
        content()
        // Swallows taps: the rows are a picture here, not navigation.
        Box(
            Modifier
                .matchParentSize()
                .pointerInput(Unit) { detectTapGestures { } },
        )
    }
}

/** Two followed companies ([AccountCopy.ONBOARDING_THESIS_SAMPLE]), as the Companies list shows them. */
@Composable
private fun ThesisRows() {
    RowGroup {
        AccountCopy.ONBOARDING_THESIS_SAMPLE.forEach { sample ->
            row {
                TickerRow(
                    ticker = sample.ticker,
                    stateTone = thesisStateTone(sample.state),
                    onClick = {},
                    company = sample.company,
                    line2 = sample.line2,
                    figure = sample.score,
                    figureCaption = sample.change,
                    figureCaptionTone = if (sample.up) Tone.Favourable else Tone.Unfavourable,
                    stateLabel = Words.thesisState(sample.state),
                )
            }
        }
    }
}

private class ToolSample(val icon: ImageVector, val title: String, val how: String)

private val ToolSamples: List<ToolSample>
    get() = listOf(
        ToolSample(ThesisIcons.Compare, Words.COMPARE_COMPANIES, AccountCopy.ONBOARDING_TOOL_COMPARE_HOW),
        ToolSample(ThesisIcons.ScenarioStress, Words.STRESS_TEST, AccountCopy.ONBOARDING_TOOL_STRESS_HOW),
        ToolSample(ThesisIcons.Dcf, Words.WORTH, AccountCopy.ONBOARDING_TOOL_WORTH_HOW),
    )

/** The three tools, as the company page lists them. */
@Composable
private fun ToolRows() {
    RowGroup {
        ToolSamples.forEach { tool ->
            row(dividerInset = LeadingRowDividerInset) { ActionRow(icon = tool.icon, title = tool.title, caption = tool.how, onClick = {}) }
        }
    }
}
