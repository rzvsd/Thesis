package com.thesis.mobile.model

import org.json.JSONObject

/** Reads the `shock` of a scenario template: the one number of the scenario the person can change. */
object ScenarioShockParser {
    /** Null when there is none, or when its numbers make no slider. */
    fun parse(json: JSONObject?): ScenarioShockView? {
        if (json == null) return null
        val question = json.optString("question").trim().ifBlank { return null }
        val min = json.optDouble("min")
        val max = json.optDouble("max")
        val step = json.optDouble("step")
        val usual = json.optDouble("default")
        if (listOf(min, max, step, usual).any { !it.isFinite() } || max <= min || step <= 0 || usual !in min..max) return null
        return ScenarioShockView(
            question = question,
            note = json.optString("note").trim(),
            label = json.optString("label").ifBlank { "{value}" },
            title = if (json.isNull("title")) null else json.optString("title").trim().ifBlank { null },
            min = min,
            max = max,
            step = step,
            default = usual,
        )
    }
}
