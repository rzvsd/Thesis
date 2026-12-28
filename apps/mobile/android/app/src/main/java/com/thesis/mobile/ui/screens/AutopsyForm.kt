package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.SharePurchase
import com.thesis.mobile.ui.components.BannerTone
import com.thesis.mobile.ui.components.DialogAction
import com.thesis.mobile.ui.components.InlineBanner
import com.thesis.mobile.ui.components.NumberField
import com.thesis.mobile.ui.components.PrimaryButton
import com.thesis.mobile.ui.components.SecondaryButton
import com.thesis.mobile.ui.components.TertiaryButton
import com.thesis.mobile.ui.components.ThesisDialog
import com.thesis.mobile.ui.components.ThesisTextField
import com.thesis.mobile.ui.copy.AutopsyCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import java.time.LocalDate
import kotlinx.coroutines.launch

internal const val MAX_REASON = 1000
private const val FIRST_YEAR = 2010
private const val MAX_PRICE = 10_000_000.0
private const val REASON_LINES = 3

/** What was typed in the form, and what is wrong with it. */
internal data class PurchaseInput(
    val day: String = "",
    val month: String = "",
    val year: String = "",
    val paid: String = "",
    val now: String = "",
    val reason: String = "",
) {
    val isDayTyped: Boolean get() = day.isNotBlank() && month.isNotBlank() && year.length == 4

    /** Null while it is not a day. */
    val boughtOn: LocalDate? get() = runCatching { LocalDate.of(year.toInt(), month.toInt(), day.toInt()) }.getOrNull()

    /** [taken]: the days of the person's other purchases of this company. */
    fun dayProblem(today: LocalDate, taken: Collection<LocalDate> = emptyList()): String? {
        if (!isDayTyped) return null
        val on = boughtOn ?: return AutopsyCopy.BAD_DAY
        return when {
            on > today -> AutopsyCopy.FUTURE
            on.year < FIRST_YEAR -> AutopsyCopy.TOO_EARLY
            on in taken -> AutopsyCopy.TAKEN
            else -> null
        }
    }

    val paidProblem: String? get() = priceProblem(paid)
    val nowProblem: String? get() = priceProblem(now)
    val reasonProblem: String? get() = AutopsyCopy.tooLong(MAX_REASON).takeIf { reason.trim().length > MAX_REASON }

    /** Null while something is missing or wrong. */
    fun draft(today: LocalDate, taken: Collection<LocalDate> = emptyList()): PurchaseDraft? {
        if (!isDayTyped || listOfNotNull(dayProblem(today, taken), paidProblem, nowProblem, reasonProblem).isNotEmpty()) return null
        return PurchaseDraft(boughtOn ?: return null, price(paid), reason.trim(), price(now))
    }

    companion object {
        fun of(purchase: SharePurchase?): PurchaseInput = if (purchase == null) PurchaseInput() else PurchaseInput(
            day = purchase.boughtOn.dayOfMonth.toString(),
            month = purchase.boughtOn.monthValue.toString(),
            year = purchase.boughtOn.year.toString(),
            paid = purchase.paid?.let(::typed).orEmpty(),
            now = purchase.priceNow?.let(::typed).orEmpty(),
            reason = purchase.reason,
        )

        /** "75.67", "1,234.50" and "0.0125": as the person can type it again. */
        private fun typed(value: Double): String {
            val two = Fmt.number(value, 2)
            if (parseAmount(two) == value) return two
            val exact = value.toBigDecimal().stripTrailingZeros().toPlainString()
            // "1.234" would be asked about: a zero after it says what it is.
            return if (hasTwoMeanings(exact)) exact + "0" else exact
        }

        private fun number(text: String): String = text.trim().removePrefix("\$").trim()

        private fun price(text: String): Double? = parseAmount(number(text))

        private fun priceProblem(text: String): String? {
            if (text.isBlank()) return null
            // "1.250" is 1,250 dollars to one person and 1.25 to another: ask, never guess.
            twoMeanings(number(text))?.let { (whole, decimal) -> return AutopsyCopy.unclearPrice(whole, decimal) }
            return AutopsyCopy.BAD_PRICE.takeIf { price(text)?.let { it >= 0.0001 && it <= MAX_PRICE } != true }
        }
    }
}

/** Day, price and reason of a purchase; [purchase] null: a new one. What was typed stays when a save fails or the phone is turned. */
@Composable
internal fun PurchaseForm(
    purchase: SharePurchase?,
    /** The first day with a price from the SEC; null when it has none for this company. */
    pricesFrom: LocalDate?,
    taken: Collection<LocalDate>,
    today: LocalDate,
    onSave: suspend (PurchaseDraft) -> String?,
    onSaved: () -> Unit,
    onCancel: (() -> Unit)?,
    onDelete: (suspend () -> String?)?,
) {
    val p = LocalThesisPalette.current
    val start = remember(purchase) { PurchaseInput.of(purchase) }
    var day by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.day) }
    var month by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.month) }
    var year by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.year) }
    var paid by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.paid) }
    var now by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.now) }
    var reason by rememberSaveable(purchase?.boughtOn) { mutableStateOf(start.reason) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var isBusy by remember { mutableStateOf(false) }
    var isAsking by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val input = PurchaseInput(day, month, year, paid, now, reason)
    val draft = input.draft(today, taken)
    val run: (suspend () -> String?) -> Unit = { work ->
        if (!isBusy) {
            isBusy = true
            error = null
            scope.launch {
                val failure = try { work() } finally { isBusy = false }
                error = failure
                if (failure == null) onSaved()
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.l)) {
        Column(verticalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
            Text(AutopsyCopy.WHEN, Modifier.semantics { heading() }, style = ThesisType.cardTitle, color = p.ink)
            if (LocalDensity.current.fontScale > ThesisType.MAX_DISPLAY_SCALE) {
                // Large letters: one under the other, so "Month" stays one word.
                DigitsField(day, { day = it }, AutopsyCopy.DAY, 2, Modifier.fillMaxWidth())
                DigitsField(month, { month = it }, AutopsyCopy.MONTH, 2, Modifier.fillMaxWidth())
                DigitsField(year, { year = it }, AutopsyCopy.YEAR, 4, Modifier.fillMaxWidth())
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ThesisSpace.s)) {
                    DigitsField(day, { day = it }, AutopsyCopy.DAY, 2, Modifier.weight(1f))
                    DigitsField(month, { month = it }, AutopsyCopy.MONTH, 2, Modifier.weight(1f))
                    DigitsField(year, { year = it }, AutopsyCopy.YEAR, 4, Modifier.weight(YEAR_WEIGHT))
                }
            }
            val problem = input.dayProblem(today, taken)
            Text(
                problem ?: AutopsyCopy.WHEN_HOW,
                Modifier.semantics { if (problem != null) liveRegion = LiveRegionMode.Polite },
                style = ThesisType.caption,
                color = if (problem != null) p.neg else p.ink2,
            )
        }
        // A month at most between the day and a price: the server then finds one.
        val hasPrice = pricesFrom != null && (input.boughtOn?.let { it >= pricesFrom.minusDays(NEAR_DAYS) } ?: true)
        NumberField(
            paid, { paid = it }, AutopsyCopy.PAID,
            helper = AutopsyCopy.paidHow(hasPrice), error = input.paidProblem, unit = "\$", imeAction = ImeAction.Next,
        )
        NumberField(
            now, { now = it }, AutopsyCopy.NOW,
            helper = AutopsyCopy.nowHow(pricesFrom != null), error = input.nowProblem, unit = "\$", imeAction = ImeAction.Next,
        )
        ThesisTextField(
            reason, { reason = it }, AutopsyCopy.REASON,
            helper = AutopsyCopy.REASON_HOW, error = input.reasonProblem, singleLine = false,
            placeholder = "\n".repeat(REASON_LINES - 1),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        )
        error?.let { InlineBanner(it, tone = BannerTone.Error) }
        PrimaryButton(
            AutopsyCopy.SAVE,
            onClick = { draft?.let { run { onSave(it) } } },
            modifier = Modifier.fillMaxWidth(),
            enabled = draft != null,
            loading = isBusy,
        )
        if (onCancel != null) SecondaryButton(AutopsyCopy.CANCEL, onCancel, Modifier.fillMaxWidth(), enabled = !isBusy)
        if (onDelete != null) TertiaryButton(AutopsyCopy.DELETE, { isAsking = true }, Modifier.fillMaxWidth(), enabled = !isBusy)
        Text(AutopsyCopy.PRIVATE, style = ThesisType.caption, color = p.muted)
    }
    if (isAsking && onDelete != null) {
        ThesisDialog(
            onDismissRequest = { isAsking = false },
            title = AutopsyCopy.DELETE_TITLE,
            body = AutopsyCopy.DELETE_TEXT,
            confirm = DialogAction(AutopsyCopy.DELETE_YES, {
                isAsking = false
                run(onDelete)
            }),
            dismiss = DialogAction(AutopsyCopy.KEEP, { isAsking = false }),
            destructive = true,
        )
    }
}

private const val YEAR_WEIGHT = 1.4f
private const val NEAR_DAYS = 45L

/** A field for [max] digits. */
@Composable
private fun DigitsField(value: String, onValue: (String) -> Unit, label: String, max: Int, modifier: Modifier) {
    ThesisTextField(
        value = value,
        onValueChange = { text -> onValue(plainDigits(text).filter { it in '0'..'9' }.take(max)) },
        label = label,
        modifier = modifier,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
    )
}
