package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.AutopsyView
import com.thesis.mobile.model.CompanyAutopsyView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.SharePurchase
import com.thesis.mobile.model.moments
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.BigQuestion
import com.thesis.mobile.ui.components.ChipRow
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.Eyebrow
import com.thesis.mobile.ui.components.HeroBand
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.Kicker
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.SkeletonText
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ThesisTopBar
import com.thesis.mobile.ui.components.Upshot
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.platform.ThesisBackHandler
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import com.thesis.mobile.ui.theme.Tone
import com.thesis.mobile.ui.theme.textColor
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * "What happened since I bought?" (Investment Autopsy, D25): first the form that asks for the day, then the page. It
 * keeps apart what could be read on that day and what came later. Each day the person bought has its own page.
 */
@Composable
fun AutopsyScreen(
    ticker: String,
    /** Null, or still another company: this one is on its way. */
    page: AutopsyPage?,
    /** `replaces`: the day of the purchase that is changed; null for one more. */
    onSave: suspend (draft: PurchaseDraft, replaces: LocalDate?) -> String?,
    onDelete: suspend (LocalDate) -> String?,
    /** Shows the page of another day. */
    onDay: (LocalDate) -> Unit,
    onRetry: () -> Unit,
    onBack: () -> Unit,
    companyName: String? = null,
    today: LocalDate = LocalDate.now(),
    padding: PaddingValues = PaddingValues(),
    /** Opens the form over a page that has a purchase (renders and tests). */
    startForm: AutopsyFormMode = AutopsyFormMode.Closed,
) {
    var form by rememberSaveable(ticker) { mutableStateOf(startForm) }
    val held = page?.takeIf { it.ticker == ticker }
    val view = held?.view
    val purchase = view?.purchase
    val autopsy = view?.autopsy
    val company = view?.company ?: companyName ?: ticker
    val isOpen = form != AutopsyFormMode.Closed
    // Without a purchase there is only the form, and it is always a new one.
    val changed = purchase.takeIf { form != AutopsyFormMode.Add }
    ThesisBackHandler(enabled = isOpen && purchase != null) { form = AutopsyFormMode.Closed }

    if (view != null && purchase != null && (autopsy != null || held.isOtherDay) && !isOpen) {
        ReadyPage(held, view, purchase, autopsy, padding, onBack, onDay) { form = it }
        return
    }
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    LaunchedEffect(form) { scroll.scrollTo(0) }
    ResearchBarPage(AutopsyCopy.BAR, onBack, padding, collapsed, subtitle = ticker, titleAlwaysVisible = true) { inner ->
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .researchWidth(data = false)
                .padding(top = inner.calculateTopPadding() + ThesisSpace.headerTop, bottom = inner.calculateBottomPadding())
                .padding(horizontal = ThesisSpace.gutter),
        ) {
            val isMore = purchase != null && form == AutopsyFormMode.Add
            ScreenHeader(
                if (isMore) AutopsyCopy.ADD_TITLE else AutopsyCopy.TITLE,
                eyebrow = company,
                deck = when {
                    isMore -> AutopsyCopy.ADD_DECK
                    view != null && purchase == null -> AutopsyCopy.FORM_DECK
                    else -> null
                },
            )
            Spacer(Modifier.height(ThesisSpace.headerToSection))
            when {
                view == null && held?.load == CompanyLoad.Failed ->
                    ErrorState(KitCopy.couldNotLoad(AutopsyCopy.LOAD_SUBJECT), cause = held.error, onRetry = onRetry)
                view == null -> {
                    SkeletonCard(bodyLines = 3)
                    Spacer(Modifier.height(ThesisSpace.cardGap))
                    SkeletonCard(bodyLines = 5)
                }
                purchase == null || isOpen -> PurchaseForm(
                    purchase = changed,
                    pricesFrom = view.pricesFrom,
                    taken = view.days - setOfNotNull(changed?.boughtOn),
                    today = today,
                    onSave = { draft -> onSave(draft, changed?.boughtOn) },
                    onSaved = { form = AutopsyFormMode.Closed },
                    onCancel = { form = AutopsyFormMode.Closed }.takeIf { purchase != null },
                    onDelete = changed?.let { { onDelete(it.boughtOn) } },
                )
                // The purchase is there, the company's reports are not.
                else -> {
                    if (view.days.size > 1) {
                        DayChips(view.days, purchase.boughtOn, onDay, onAdd = null)
                        Spacer(Modifier.height(ThesisSpace.m))
                    }
                    ErrorState(AutopsyCopy.SEC_DOWN_TITLE, cause = AutopsyCopy.SEC_DOWN, onRetry = onRetry)
                    Spacer(Modifier.height(ThesisSpace.m))
                    SecondaryButton(AutopsyCopy.CHANGE, { form = AutopsyFormMode.Change }, Modifier.fillMaxWidth())
                }
            }
        }
    }
}

/** The form over the page: not there, changing the purchase that is shown, or adding one more. */
enum class AutopsyFormMode { Closed, Change, Add }

/** As many as the server keeps for one company. */
private const val MAX_DAYS = 20

/** The days the person bought, newest first, and a way to add one. */
@Composable
private fun DayChips(days: List<LocalDate>, shown: LocalDate, onDay: (LocalDate) -> Unit, onAdd: (() -> Unit)?) {
    ChipRow(contentPadding = PaddingValues()) {
        items(days.sortedDescending(), key = { it.toString() }) { day ->
            ThesisChip(Fmt.dateWithYear(day), selected = day == shown, onClick = { if (day != shown) onDay(day) })
        }
        if (onAdd != null) {
            item(key = "add") {
                ThesisChip(AutopsyCopy.ADD_SHORT, selected = false, onClick = onAdd, leadingIcon = ThesisIcons.Add, role = Role.Button)
            }
        }
    }
}

@Composable
private fun ReadyPage(
    page: AutopsyPage,
    view: CompanyAutopsyView,
    purchase: SharePurchase,
    /** Null only while another day is on its way. */
    autopsy: AutopsyView?,
    padding: PaddingValues,
    onBack: () -> Unit,
    onDay: (LocalDate) -> Unit,
    onForm: (AutopsyFormMode) -> Unit,
) {
    val onEdit = { onForm(AutopsyFormMode.Change) }
    val onAdd = { onForm(AutopsyFormMode.Add) }.takeIf { view.days.size < MAX_DAYS }
    val day = page.day ?: purchase.boughtOn
    val ready = autopsy.takeUnless { page.isOtherDay }
    val scroll = rememberScrollState()
    val collapsed by remember { derivedStateOf { scroll.value > 0 } }
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
            Cover(view, purchase, ready, day, page.load == CompanyLoad.Failed, onDay, onAdd)
            Column(
                Modifier
                    .researchWidth(data = false)
                    .padding(horizontal = ThesisSpace.gutter)
                    .padding(top = ThesisSpace.xxl, bottom = padding.calculateBottomPadding() + ThesisSpace.x5),
                verticalArrangement = Arrangement.spacedBy(ThesisSpace.sectionGapReading),
            ) {
                when {
                    ready != null -> {
                        InShort(view, ready, page.isWriting)
                        PriceSection(view, ready)
                        NumbersSection(ready)
                        SignsSection(ready)
                        AfterSection(purchase, ready)
                        Reason(purchase, onEdit)
                        view.story?.let { BigQuestion(it.question, eyebrow = AutopsyCopy.QUESTION) }
                        EndSection(ready, onEdit, onAdd)
                    }
                    page.load == CompanyLoad.Failed ->
                        ErrorState(KitCopy.couldNotLoad(AutopsyCopy.LOAD_SUBJECT), cause = page.error, onRetry = { onDay(day) })
                    else -> {
                        SkeletonCard(bodyLines = 3)
                        SkeletonCard(bodyLines = 5)
                    }
                }
            }
        }
        ThesisTopBar(
            Modifier.align(Alignment.TopCenter),
            title = AutopsyCopy.BAR,
            subtitle = view.ticker,
            onBack = onBack,
            collapsed = collapsed,
            overHero = true,
        )
    }
}

/** The dark cover: the verdict, how far the price moved, and the price line with the purchase on it. */
@Composable
private fun Cover(
    view: CompanyAutopsyView,
    purchase: SharePurchase,
    autopsy: AutopsyView?,
    day: LocalDate,
    isFailed: Boolean,
    onDay: (LocalDate) -> Unit,
    onAdd: (() -> Unit)?,
) {
    HeroBand(underTopBar = true) {
        Column(Modifier.researchWidth(data = false), verticalArrangement = Arrangement.spacedBy(ThesisSpace.l)) {
            val p = LocalThesisPalette.current
            Eyebrow(AutopsyCopy.eyebrow(view.company, Fmt.dateWithYear(day)))
            if (view.days.size > 1) DayChips(view.days, day, onDay, onAdd)
            if (autopsy == null) {
                if (!isFailed) SkeletonText(ThesisType.title, lines = 2)
                return@Column
            }
            Text(autopsy.headline, Modifier.semantics { heading() }, style = ThesisType.capped(ThesisType.title), color = p.ink)
            autopsy.price?.let { path ->
                val from = sharePrice(path.from.price)
                val to = sharePrice(path.to.price)
                val toDay = Fmt.dateWithYear(path.to.on)
                Column(Modifier.semantics(mergeDescendants = true) {}) {
                    Text(
                        Fmt.signedPct(path.change, 1),
                        style = ThesisType.capped(ThesisType.figure),
                        color = (if (path.change < 0) Tone.Unfavourable else Tone.Favourable).textColor(p),
                    )
                    Text(AutopsyCopy.prices(from, to, toDay), style = ThesisType.bodySmall, color = p.ink2)
                }
                AutopsyChart(
                    path, purchase.boughtOn, signDays(autopsy.signs),
                    summary = AutopsyCopy.chart(view.company, from, path.from.typed, Fmt.dateWithYear(purchase.boughtOn), to, toDay),
                )
            }
        }
    }
}

/** The AI's few sentences, or the fixed ones when there are none. */
@Composable
private fun InShort(view: CompanyAutopsyView, autopsy: AutopsyView, isWriting: Boolean) {
    val p = LocalThesisPalette.current
    val story = view.story
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        if (view.secUnavailable) InlineBanner(AutopsyCopy.STALE, tone = BannerTone.Neutral)
        when {
            story != null -> {
                Upshot(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(story.headline) }
                        append("\n")
                        append(story.text)
                    },
                    label = AutopsyCopy.SHORT,
                )
                Text(AutopsyCopy.BY_AI, style = ThesisType.caption, color = p.muted)
            }
            isWriting -> ThesisCard(
                Modifier.semantics(mergeDescendants = true) {
                    contentDescription = AutopsyCopy.WRITING
                    liveRegion = LiveRegionMode.Polite
                },
            ) {
                Kicker(AutopsyCopy.SHORT)
                SkeletonText(ThesisType.story, lines = 3)
                Text(AutopsyCopy.WRITING, style = ThesisType.caption, color = p.muted)
            }
            else -> Upshot(autopsy.text, label = AutopsyCopy.SHORT)
        }
    }
}

@Composable
private fun Section(kicker: String, headline: String, deck: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        SectionHeader(kicker, headline, deck = deck)
        content()
    }
}

@Composable
private fun PriceSection(view: CompanyAutopsyView, autopsy: AutopsyView) {
    val path = autopsy.price ?: return
    val moved = autopsy.moved ?: return
    // Without a new report only the price tag can have moved.
    if (autopsy.numbers.isEmpty()) return
    val business = moved.businessPrice - path.from.price
    val tag = path.to.price - moved.businessPrice
    Section(
        AutopsyCopy.PRICE_KICKER,
        AutopsyCopy.priceHeadline(
            AutopsyCopy.amount(business, ::sharePrice), business < 0,
            AutopsyCopy.amount(tag, ::sharePrice), tag < 0,
        ),
        // Said here when the AI's text stands on top.
        deck = autopsy.text.takeIf { view.story != null },
    ) {
        PricePartsCard(path, moved)
    }
}

@Composable
private fun NumbersSection(autopsy: AutopsyView) {
    if (autopsy.numbers.isEmpty()) return
    val then = autopsy.knownThen
    val now = autopsy.knownNow
    Section(
        AutopsyCopy.NUMBERS_KICKER,
        AutopsyCopy.numbersHeadline(better = autopsy.numbers.count { it.good == true }, worse = autopsy.numbers.count { it.good == false }),
        deck = if (then != null && now != null) {
            AutopsyCopy.numbersDeck(Fmt.dateWithYear(then.filed), Fmt.dateWithYear(now.filed))
        } else {
            null
        },
    ) {
        ThenNowCard(autopsy.numbers, autopsy.currency)
    }
}

@Composable
private fun SignsSection(autopsy: AutopsyView) {
    if (autopsy.signs.isEmpty()) return
    Section(
        AutopsyCopy.SIGNS_KICKER,
        AutopsyCopy.signsHeadline(autopsy.signsThen, autopsy.signsKnown),
        deck = AutopsyCopy.signsDeck(autopsy.signs.count { it.cameOn != null }),
    ) {
        SignsCard(autopsy.signs)
    }
}

@Composable
private fun AfterSection(purchase: SharePurchase, autopsy: AutopsyView) {
    val uriHandler = LocalUriHandler.current
    Section(AutopsyCopy.AFTER_KICKER, AutopsyCopy.afterHeadline(autopsy.reports.size), deck = AutopsyCopy.AFTER_DECK) {
        AfterCard(autopsy.moments(purchase.boughtOn)) { url -> runCatching { uriHandler.openUri(url) } }
    }
}

/** The person's own words. A reason written long after the purchase says so: memory is not a record. */
@Composable
private fun Reason(purchase: SharePurchase, onEdit: () -> Unit) {
    val p = LocalThesisPalette.current
    if (purchase.reason.isBlank()) {
        SecondaryButton(AutopsyCopy.ADD_REASON, onEdit, Modifier.fillMaxWidth())
        return
    }
    val on = purchase.reasonOn
    ThesisCard(eyebrow = AutopsyCopy.yourReason(on?.let(Fmt::dateWithYear))) {
        Text(purchase.reason, style = ThesisType.story, color = p.ink)
        if (on != null && ChronoUnit.DAYS.between(purchase.boughtOn, on) > LATE_DAYS) {
            Text(AutopsyCopy.LATE_REASON, style = ThesisType.caption, color = p.muted)
        }
    }
}

private const val LATE_DAYS = 7L

@Composable
private fun EndSection(autopsy: AutopsyView, onEdit: () -> Unit, onAdd: (() -> Unit)?) {
    val p = LocalThesisPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        Kicker(AutopsyCopy.LIMITS, Modifier.semantics { heading() })
        autopsy.limits.forEach { Text(it, style = ThesisType.bodySmall, color = p.ink2) }
        Text(AutopsyCopy.NOT_ADVICE, style = ThesisType.bodySmall, color = p.ink2)
        Text(AutopsyCopy.SOURCE, style = ThesisType.caption, color = p.muted)
        SecondaryButton(AutopsyCopy.CHANGE, onEdit, Modifier.fillMaxWidth())
        if (onAdd != null) SecondaryButton(AutopsyCopy.ADD, onAdd, Modifier.fillMaxWidth())
    }
}
