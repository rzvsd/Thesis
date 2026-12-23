package com.thesis.mobile.ui.screens

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.TodayGuess
import java.time.LocalDate

/**
 * The company cards, stacked; [open] is the ticker of the open one. [onSalesSeen] once the sales of a card with
 * `engrave` have been shown.
 */
@Composable
internal fun CompanyCards(
    cards: List<CompanyCard>,
    open: String?,
    reminders: Set<String>,
    onToggle: (String) -> Unit,
    onOpenName: (String) -> Unit,
    onSetReminder: (TodayReminder, Boolean) -> Unit,
    onGuess: (TodayGuess) -> Unit,
    onSalesSeen: (String, LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) {}
