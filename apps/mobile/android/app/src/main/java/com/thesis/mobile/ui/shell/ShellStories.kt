package com.thesis.mobile.ui.shell

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.thesis.mobile.ui.screens.CompanyStoriesScreen

/** The weekly company stories, in the colours the companies have on Today. */
@Composable
internal fun ShellContentScope.CompanyStoriesEntry(padding: PaddingValues) = CompanyStoriesScreen(
    view = state.stories,
    failed = state.storiesFailed,
    seen = state.storiesSeen,
    followed = remember(state.today) { state.today?.companies.orEmpty().map { it.ticker } },
    padding = padding,
    onRefresh = actions::onRefreshStories,
    onSeen = actions::onStorySeen,
    onOpenCompany = { ticker -> actions.onOpenNameIn(ticker, null, null) },
    onClose = { actions.onBack() },
)
