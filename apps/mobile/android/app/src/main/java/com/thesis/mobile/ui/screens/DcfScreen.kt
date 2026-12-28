package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.boundsInParent
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.Dcf
import com.thesis.mobile.model.DcfCase
import com.thesis.mobile.model.DcfChoice
import com.thesis.mobile.model.DcfCompany
import com.thesis.mobile.model.DcfResult
import com.thesis.mobile.model.dcfStart
import com.thesis.mobile.ui.charts.kit.ChartCard
import com.thesis.mobile.ui.charts.kit.ChartSeries
import com.thesis.mobile.ui.charts.kit.ColumnChart
import com.thesis.mobile.ui.components.ActionRow
import com.thesis.mobile.ui.components.Callout
import com.thesis.mobile.ui.components.DataRow
import com.thesis.mobile.ui.components.ErrorState
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.LiveBar
import com.thesis.mobile.ui.components.NumberField
import com.thesis.mobile.ui.components.RowGroup
import com.thesis.mobile.ui.components.ScreenHeader
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.SectionHeader
import com.thesis.mobile.ui.components.SegmentedControl
import com.thesis.mobile.ui.components.SkeletonCard
import com.thesis.mobile.ui.components.TextAction
import com.thesis.mobile.ui.components.ThesisCard
import com.thesis.mobile.ui.components.ThesisChip
import com.thesis.mobile.ui.components.ValueSlider
import com.thesis.mobile.ui.components.rememberTopBarCollapsed
import com.thesis.mobile.ui.copy.ChecksCopy
import com.thesis.mobile.ui.copy.DcfCopy
import com.thesis.mobile.ui.copy.KitCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.icons.ThesisIcons
import com.thesis.mobile.ui.motion.RollingNumber
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** The start of the DCF calculator: what it does, a field for any US company, and the companies the person has. */
@Composable
fun DcfPickScreen(
    options: List<CompanyOption>,
    search: TickerSearch,
    watchlist: List<String>,
    companyNames: Map<String, String>,
    onPick: (ticker: String) -> Unit,
    onBack: () -> Unit,
    /** The company of the last sum: first in the list. */
    last: String? = null,
    padding: PaddingValues = PaddingValues(),
) {
    val rows = remember(options, last, companyNames) { dcfPicks(options, last, companyNames) }
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    ResearchBarPage(title = DcfCopy.TITLE, onBack = onBack, padding = padding, collapsed = collapsed) { inner ->
        DcfColumn(Modifier.verticalScroll(scroll), inner) {
            ScreenHeader(title = DcfCopy.TITLE, deck = DcfCopy.PICK_DECK)
            Spacer(Modifier.height(ThesisSpace.headerToSection))
            CompanyField(
                label = DcfCopy.PICK_FIELD,
                actionLabel = DcfCopy.PICK_OPEN,
                how = DcfCopy.PICK_FIELD_HOW,
                search = search,
                watchlist = watchlist,
                companyNames = companyNames,
                onPick = { ticker, _ -> onPick(ticker) },
            )
            if (rows.isNotEmpty()) {
                Spacer(Modifier.height(ThesisSpace.sectionGapData))
                SectionHeader(kicker = DcfCopy.PICK_KICKER, headline = DcfCopy.PICK_HEADLINE)
                Spacer(Modifier.height(ThesisSpace.m))
                RowGroup {
                    rows.forEach { option ->
                        row {
                            ActionRow(
                                icon = null,
                                title = option.name?.let { "${option.ticker} · $it" } ?: option.ticker,
                                caption = option.note,
                                onClick = { onPick(option.ticker) },
                            )
                        }
                    }
                }
            }
        }
    }
}

/** [options] with the company of the [last] sum first, also when the person neither follows it nor has a Deep Dive on it. */
internal fun dcfPicks(options: List<CompanyOption>, last: String?, companyNames: Map<String, String>): List<CompanyOption> {
    if (last == null) return options
    val name = options.firstOrNull { it.ticker == last }?.name ?: companyNames[last]
    return listOf(CompanyOption(last, name, DcfCopy.PICK_LAST)) + options.filter { it.ticker != last }
}

/**
 * The DCF calculator on one company: the value per share on top follows every change below it, and stays in a bar at
 * the bottom once it is scrolled away. The company's own figures come from [company]; what the person changed is
 * [choice] and is theirs to undo with "Start over". The price is typed: Thesis shows no live share prices.
 */
@Composable
fun DcfScreen(
    ticker: String,
    /** Null, or still another company: this one is on its way. */
    company: DcfCompany?,
    choice: DcfChoice,
    onChoice: (DcfChoice) -> Unit,
    onOtherCompany: () -> Unit,
    onRetry: () -> Unit,
    onBack: () -> Unit,
    companyName: String? = null,
    /** Opens Compare with this company ticked; null hides the row. */
    onCompare: (() -> Unit)? = null,
    padding: PaddingValues = PaddingValues(),
) {
    val scroll = rememberScrollState()
    val collapsed by rememberTopBarCollapsed(scroll)
    val held = company?.takeIf { it.ticker == ticker }
    val start = remember(held?.rows) { held?.let { dcfStart(it.rows) } }
    val case = DcfCase(start, choice)
    val result = case.result
    val currency = held?.currency ?: "USD"
    var resultEnd by remember { mutableIntStateOf(0) }
    val away by remember { derivedStateOf { resultEnd > 0 && scroll.value > resultEnd } }
    val ready = held != null && !held.isLoading && held.error == null

    ResearchBarPage(
        title = DcfCopy.TITLE,
        subtitle = ticker,
        titleAlwaysVisible = true,
        onBack = onBack,
        padding = padding,
        collapsed = collapsed,
        bottomBar = {
            LiveBar(
                label = DcfCopy.VALUE_SHORT,
                value = result?.let { priceText(it.perShare, currency) }.orEmpty(),
                visible = ready && result != null && away,
                caption = result?.let { priceLine(case, currency) },
            )
        },
    ) { inner ->
        DcfColumn(Modifier.verticalScroll(scroll), inner) {
            val name = held?.name ?: companyName
            ScreenHeader(
                eyebrow = DcfCopy.eyebrow(ticker),
                title = name ?: ticker,
                deck = DcfCopy.DECK,
            )
            Spacer(Modifier.height(ThesisSpace.m))
            SecondaryButton(DcfCopy.OTHER_COMPANY, onOtherCompany, leadingIcon = ThesisIcons.Small.Search)
            Spacer(Modifier.height(ThesisSpace.l))
            when {
                held == null || held.isLoading -> {
                    SkeletonCard(bodyLines = 3)
                    Spacer(Modifier.height(ThesisSpace.cardGap))
                    SkeletonCard(bodyLines = 5)
                }
                held.error != null -> ErrorState(
                    title = KitCopy.couldNotLoad(DcfCopy.LOAD_SUBJECT),
                    cause = held.error,
                    onRetry = onRetry,
                )
                else -> {
                    if (start == null) {
                        InlineBanner(DcfCopy.NO_FIGURES)
                        Spacer(Modifier.height(ThesisSpace.m))
                    }
                    if (result != null) {
                        ResultCard(case, result, currency, Modifier.onPlaced { resultEnd = it.boundsInParent().bottom.toInt() })
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        PriceSection(ticker, case, currency, onChoice)
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        ExpectSection(case, currency)
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        GuessSection(case, onChoice)
                    } else {
                        MissingStart(name ?: ticker, case, currency, onChoice)
                    }
                    Spacer(Modifier.height(ThesisSpace.sectionGapData))
                    StartSection(ticker, case, currency, onChoice)
                    if (result != null) {
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        PathChart(result, currency)
                        Spacer(Modifier.height(ThesisSpace.sectionGapData))
                        PartsSection(case, result, currency)
                    }
                    Spacer(Modifier.height(ThesisSpace.sectionGapData))
                    Callout(DcfCopy.NOTE)
                    if (onCompare != null) {
                        Spacer(Modifier.height(ThesisSpace.m))
                        CompareTheseRow(onCompare)
                    }
                }
            }
        }
    }
}

@Composable
private fun DcfColumn(modifier: Modifier, inner: PaddingValues, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .then(modifier)
            .researchWidth(data = false)
            .padding(top = inner.calculateTopPadding() + ThesisSpace.headerTop, bottom = inner.calculateBottomPadding())
            .padding(horizontal = ThesisSpace.gutter),
        content = content,
    )
}

/** How far the typed price is from the value; null without a price, or when the value is not above zero. */
private fun priceLine(case: DcfCase, currency: String): String? {
    val price = case.price ?: return null
    return case.priceGap?.let { DcfCopy.gapLine(it, priceText(price, currency)) }
}

@Composable
private fun ResultCard(case: DcfCase, result: DcfResult, currency: String, modifier: Modifier = Modifier) {
    val p = LocalThesisPalette.current
    ThesisCard(modifier) {
        Column(Modifier.semantics(mergeDescendants = true) { }) {
            Text(DcfCopy.VALUE_LABEL, style = ThesisType.caption, color = p.ink2)
            Spacer(Modifier.height(ThesisSpace.xs))
            if (result.perShare > 0) {
                RollingNumber(
                    value = result.perShare,
                    format = { priceText(it, currency) },
                    style = ThesisType.capped(ThesisType.figure),
                    color = p.ink,
                )
                Spacer(Modifier.height(ThesisSpace.xs))
                Text(DcfCopy.wholeCompany(Fmt.money(result.total, currency)), style = ThesisType.bodySmall, color = p.ink2)
            } else {
                Text(DcfCopy.BELOW_ZERO, style = ThesisType.capped(ThesisType.figure), color = p.ink)
                Spacer(Modifier.height(ThesisSpace.xs))
                Text(DcfCopy.BELOW_ZERO_HOW, style = ThesisType.bodySmall, color = p.ink2)
            }
        }
        if (case.price == null) {
            Text(DcfCopy.TYPE_A_PRICE, style = ThesisType.bodySmall, color = p.ink2)
        } else {
            priceLine(case, currency)?.let { Text(it, style = ThesisType.body, color = p.ink) }
        }
    }
}

@Composable
private fun PriceSection(ticker: String, case: DcfCase, currency: String, onChoice: (DcfChoice) -> Unit) {
    val p = LocalThesisPalette.current
    val choice = case.choice
    var byCompany by rememberSaveable(ticker) { mutableStateOf(choice.marketCap != null) }
    val unit = if (byCompany) AmountUnit.Billions.scale else 1.0
    fun set(value: Double?) =
        onChoice(if (byCompany) choice.copy(price = null, marketCap = value) else choice.copy(price = value, marketCap = null))

    Column(Modifier.fillMaxWidth()) {
        SectionHeader(kicker = DcfCopy.PRICE_KICKER, headline = DcfCopy.PRICE_HEADLINE, deck = DcfCopy.PRICE_DECK)
        Spacer(Modifier.height(ThesisSpace.m))
        SegmentedControl(
            options = listOf(DcfCopy.BY_SHARE, DcfCopy.BY_COMPANY),
            selectedIndex = if (byCompany) 1 else 0,
            onSelect = { i ->
                // The same price, said the other way: nothing on the page moves.
                val next = i == 1
                if (next != byCompany) {
                    val moved = if (next) case.marketCap else case.price
                    byCompany = next
                    onChoice(if (next) choice.copy(price = null, marketCap = moved) else choice.copy(price = moved, marketCap = null))
                }
            },
        )
        Spacer(Modifier.height(ThesisSpace.m))
        AmountField(
            key = "$ticker-price-$byCompany",
            chosen = if (byCompany) choice.marketCap else choice.price,
            own = null,
            scale = unit,
            label = if (byCompany) DcfCopy.inUnit(DcfCopy.CAP_FIELD, DcfCopy.BILLIONS) else DcfCopy.PRICE_FIELD,
            unit = currency,
            helper = if (byCompany) DcfCopy.CAP_HOW else null,
            digits = PRICE_DIGITS,
            asksMeaning = true,
            onAmount = ::set,
        )
        val amount = if (byCompany) choice.marketCap else choice.price
        if (amount != null) {
            Spacer(Modifier.height(ThesisSpace.xs))
            Row(horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                ThesisChip(DcfCopy.MINUS_TEN, selected = false, onClick = { set(amount * 0.9) }, role = Role.Button)
                ThesisChip(DcfCopy.PLUS_TEN, selected = false, onClick = { set(amount * 1.1) }, role = Role.Button)
            }
            val line = if (byCompany) {
                case.price?.let { DcfCopy.priceLine(priceText(it, currency)) }
            } else {
                case.marketCap?.let { DcfCopy.capLine(Fmt.money(it, currency)) }
            }
            if (line != null) Text(line, style = ThesisType.caption, color = p.ink2)
        }
    }
}

/** The sum turned around: the growth a year that makes the value equal to the typed price, next to the company's own past. */
@Composable
private fun ExpectSection(case: DcfCase, currency: String) {
    val p = LocalThesisPalette.current
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(kicker = DcfCopy.EXPECT_KICKER, headline = DcfCopy.EXPECT_HEADLINE)
        Spacer(Modifier.height(ThesisSpace.m))
        val price = case.price?.let { priceText(it, currency) }
        val expected = case.growthInPrice
        val past = case.start?.past
        when {
            price == null -> Text(DcfCopy.EXPECT_NO_PRICE, style = ThesisType.bodySmall, color = p.ink2)
            expected == null -> Text(
                if (case.priceOverReach == true) DcfCopy.priceOverReach(price) else DcfCopy.priceUnderReach(price),
                style = ThesisType.body,
                color = p.ink,
            )
            else -> ThesisCard {
                Column(Modifier.semantics(mergeDescendants = true) { }) {
                    Text(DcfCopy.expectLabel(price), style = ThesisType.caption, color = p.ink2)
                    Spacer(Modifier.height(ThesisSpace.xs))
                    RollingNumber(
                        value = expected,
                        format = { Fmt.signedPct(it, dp = 1) },
                        style = ThesisType.capped(ThesisType.figure),
                        color = p.ink,
                    )
                    Text(DcfCopy.EXPECT_FOR, style = ThesisType.caption, color = p.ink2)
                }
                if (past != null) {
                    Column(Modifier.semantics(mergeDescendants = true) { }) {
                        Text(DcfCopy.pastLabel(past), style = ThesisType.caption, color = p.ink2)
                        Text(DcfCopy.yearly(past.rate), style = ThesisType.subhead, color = p.ink)
                    }
                    Text(DcfCopy.expectLine(expected, past), style = ThesisType.body, color = p.ink)
                }
                Text(DcfCopy.expectHow(case.discount, case.terminal), style = ThesisType.caption, color = p.muted)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GuessSection(case: DcfCase, onChoice: (DcfChoice) -> Unit) {
    val choice = case.choice
    val own = case.start?.growth
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(
            kicker = DcfCopy.GUESSES_KICKER,
            headline = DcfCopy.GUESSES_HEADLINE,
            actionLabel = DcfCopy.RESET.takeIf { !choice.isEmpty },
            onAction = { onChoice(DcfChoice()) },
        )
        Spacer(Modifier.height(ThesisSpace.s))
        val picked = caseIndex(case)
        FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            caseGrowths(case.start).forEachIndexed { i, growth ->
                ThesisChip(
                    DcfCopy.CASES[i],
                    selected = i == picked,
                    onClick = { onChoice(choice.copy(growth = growth.takeIf { it != own })) },
                    role = Role.RadioButton,
                )
            }
        }
        Spacer(Modifier.height(ThesisSpace.s))
        ThesisCard {
            ValueSlider(
                label = DcfCopy.GROWTH,
                value = case.growth,
                valueText = Fmt.pct(case.growth, dp = 1),
                range = DcfRanges.growth,
                onValueChange = { onChoice(choice.copy(growth = it)) },
                helper = DcfCopy.growthHelper(own),
                usual = own,
            )
            ValueSlider(
                label = DcfCopy.SHARES,
                value = case.shareChange,
                valueText = shareChangeText(case.shareChange),
                range = DcfRanges.shares,
                onValueChange = { onChoice(choice.copy(shareChange = it.takeIf { change -> change != 0.0 })) },
                helper = case.shares?.let { DcfCopy.sharesHelper(countText(it), case.shareChange) },
                usual = 0.0,
            )
            ValueSlider(
                label = DcfCopy.DISCOUNT,
                value = case.discount,
                valueText = Fmt.pct(case.discount, dp = 1),
                range = DcfRanges.discount,
                onValueChange = { onChoice(choice.copy(discount = it.takeIf { rate -> rate != Dcf.DISCOUNT })) },
                helper = DcfCopy.DISCOUNT_HELPER,
                usual = Dcf.DISCOUNT,
            )
            ValueSlider(
                label = DcfCopy.TERMINAL,
                value = case.terminal,
                valueText = Fmt.pct(case.terminal, dp = 2),
                range = DcfRanges.terminal,
                onValueChange = { onChoice(choice.copy(terminal = it.takeIf { rate -> rate != Dcf.TERMINAL })) },
                helper = DcfCopy.TERMINAL_HELPER,
                usual = Dcf.TERMINAL,
            )
        }
    }
}

/** A company whose own figures give no fair start: says why, and offers its net profit instead. */
@Composable
private fun MissingStart(company: String, case: DcfCase, currency: String, onChoice: (DcfChoice) -> Unit) {
    val p = LocalThesisPalette.current
    ThesisCard(title = DcfCopy.NO_START_TITLE) {
        val needsCash = case.startCash == null
        Text(
            if (needsCash) DcfCopy.noStart(company, hasCash = case.start?.cashOnRecord == true) else DcfCopy.NO_SHARES,
            style = ThesisType.bodySmall,
            color = p.ink2,
        )
        val profit = case.start?.netIncome?.takeIf { it > 0 && needsCash }
        if (profit != null) {
            SecondaryButton(
                DcfCopy.useProfit(Fmt.money(profit, currency)),
                onClick = { onChoice(case.choice.copy(startCash = profit)) },
            )
        }
    }
}

@Composable
private fun StartSection(ticker: String, case: DcfCase, currency: String, onChoice: (DcfChoice) -> Unit) {
    val start = case.start
    val choice = case.choice
    val money = remember(start) { AmountUnit.of(start?.startCash, start?.netIncome, start?.cash, start?.debt) }
    val count = remember(start) { AmountUnit.of(start?.shares) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ThesisSpace.m)) {
        SectionHeader(
            kicker = DcfCopy.START_KICKER,
            headline = DcfCopy.startHeadline(start?.let { "${it.fiscalYear}" }),
        )
        AmountField(
            key = "$ticker-cash-flow",
            chosen = choice.startCash,
            own = start?.startCash,
            scale = money.scale,
            label = DcfCopy.inUnit(DcfCopy.START_CASH, money.word),
            unit = currency,
            helper = when {
                choice.startCash != null -> DcfCopy.START_CASH_TYPED
                start?.startCash != null -> DcfCopy.START_CASH_HOW
                else -> DcfCopy.START_CASH_WHAT
            },
            onAmount = { onChoice(choice.copy(startCash = it)) },
        )
        AmountField(
            key = "$ticker-shares",
            chosen = choice.shares,
            own = start?.shares,
            scale = count.scale,
            label = DcfCopy.inUnit(DcfCopy.START_SHARES, count.word),
            onAmount = { onChoice(choice.copy(shares = it)) },
        )
        AmountField(
            key = "$ticker-bank",
            chosen = choice.cash,
            own = start?.cash,
            scale = money.scale,
            label = DcfCopy.inUnit(DcfCopy.START_BANK, money.word),
            unit = currency,
            zeroAllowed = true,
            onAmount = { onChoice(choice.copy(cash = it)) },
        )
        AmountField(
            key = "$ticker-debt",
            chosen = choice.debt,
            own = start?.debt,
            scale = money.scale,
            label = DcfCopy.inUnit(DcfCopy.START_DEBT, money.word),
            unit = currency,
            helper = DcfCopy.NO_DEBT.takeIf { start != null && start.debt == null && choice.debt == null },
            zeroAllowed = true,
            onAmount = { onChoice(choice.copy(debt = it)) },
        )
    }
}

@Composable
private fun PathChart(result: DcfResult, currency: String) {
    ChartCard(
        title = DcfCopy.CHART_TITLE,
        subtitle = DcfCopy.chartSubtitle(currency),
        source = DcfCopy.CHART_SOURCE,
    ) {
        ColumnChart(
            series = listOf(ChartSeries(DcfCopy.CHART_SERIES, result.path, subject = true)),
            xLabels = result.path.indices.map { DcfCopy.yearLabel(it + 1) },
            valueFormat = { Fmt.money(it, currency) },
            highlightLast = false,
        )
    }
}

@Composable
private fun PartsSection(case: DcfCase, result: DcfResult, currency: String) {
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(
            kicker = DcfCopy.PARTS_KICKER,
            headline = DcfCopy.PARTS_HEADLINE,
            deck = (result.later / result.total * 100).takeIf { result.total > 0 && result.later in 0.0..result.total }
                ?.let(DcfCopy::mostlyLater),
        )
        Spacer(Modifier.height(ThesisSpace.m))
        RowGroup {
            row { DataRow(DcfCopy.PART_FIRST, Fmt.money(result.firstYears, currency), sub = DcfCopy.TODAYS_MONEY) }
            row { DataRow(DcfCopy.PART_LATER, Fmt.money(result.later, currency), sub = DcfCopy.TODAYS_MONEY) }
            row { DataRow(DcfCopy.PART_NET_CASH, Fmt.money(case.netCash, currency)) }
            row { DataRow(DcfCopy.PART_TOTAL, Fmt.money(result.total, currency)) }
            case.shares?.let { row { DataRow(DcfCopy.PART_SHARES, countText(it)) } }
            row { DataRow(DcfCopy.PART_PER_SHARE, priceText(result.perShare, currency)) }
        }
    }
}

/** A number of shares: "14.8B", "432M". */
internal fun countText(shares: Double): String = Fmt.money(shares).removePrefix("$")

/** Enough figures to keep the cents of a price such as 5,214.30. */
private const val PRICE_DIGITS = 6

/**
 * A number the person can type over the company's own one. [chosen] is theirs, [own] the company's; an emptied field
 * goes back to [own], which then shows as the placeholder. A value set elsewhere (a chip, "Start over") replaces the
 * text, but the person's own typing never changes under them.
 */
@Composable
private fun AmountField(
    key: String,
    chosen: Double?,
    own: Double?,
    scale: Double,
    label: String,
    onAmount: (Double?) -> Unit,
    unit: String? = null,
    helper: String? = null,
    zeroAllowed: Boolean = false,
    digits: Int = 4,
    /** "1.250" is a price of 1250 to one person and of 1.25 to another: the field asks, as a check does. */
    asksMeaning: Boolean = false,
) {
    var text by rememberSaveable(key) { mutableStateOf(plainAmount(chosen ?: own, scale, digits)) }
    var sent by rememberSaveable(key) { mutableStateOf(chosen) }
    LaunchedEffect(key, chosen) {
        if (chosen != sent) {
            sent = chosen
            text = plainAmount(chosen ?: own, scale, digits)
        }
    }
    // Not a number the page itself put there.
    fun meanings(next: String) = if (asksMeaning && next != plainAmount(chosen ?: own, scale, digits)) twoMeanings(next) else null
    val unclear = meanings(text)
    val typed = parseAmount(text)
    fun fits(value: Double) = value > 0 || (zeroAllowed && value == 0.0)
    NumberField(
        value = text,
        onValueChange = { next ->
            text = next
            sent = parseAmount(next)?.takeIf { meanings(next) == null && fits(it) }?.let { it * scale }
            onAmount(sent)
        },
        label = label,
        unit = unit,
        placeholder = plainAmount(own, scale, digits).ifEmpty { null },
        helper = helper,
        error = when {
            text.isBlank() -> null
            unclear != null -> ChecksCopy.unclear(unclear.first, unclear.second)
            typed == null -> DcfCopy.NOT_A_NUMBER
            !fits(typed) -> if (zeroAllowed) DcfCopy.ZERO_OR_MORE else DcfCopy.ABOVE_ZERO
            else -> null
        },
    )
}
