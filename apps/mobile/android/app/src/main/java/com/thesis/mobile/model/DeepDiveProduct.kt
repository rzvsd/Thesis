package com.thesis.mobile.model

/**
 * What a Deep Dive is sold as in Google Play; the server says which one (DECISIONS D35). The two updates are for a
 * person who has an older Deep Dive on the same company. The prices are only in the Play Console.
 */
enum class DeepDiveProduct(val id: String) {
    Full("deep_dive"),
    QuarterUpdate("deep_dive_update_quarter"),
    YearUpdate("deep_dive_update_year");

    val isUpdate: Boolean get() = this != Full

    companion object {
        /** An answer without a product, or with one this version does not know, is the whole Deep Dive. */
        fun of(id: String?): DeepDiveProduct = find(id) ?: Full

        fun find(id: String?): DeepDiveProduct? = entries.find { it.id == id }
    }
}
