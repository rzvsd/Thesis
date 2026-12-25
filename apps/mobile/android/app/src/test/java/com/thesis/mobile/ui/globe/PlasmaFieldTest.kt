package com.thesis.mobile.ui.globe

import kotlin.math.abs
import kotlin.math.hypot
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The lightning in the plasma globe, without its drawing. */
class PlasmaFieldTest {

    private val moments = (0..1200).map { it / 20f }

    private fun lines(field: PlasmaField) = field.arcs.flatMap { arc -> listOf(arc.stem) + arc.twigs.filter { it.light > 0f } }

    @Test
    fun theLightNeverLeavesTheGlass() {
        val field = PlasmaField()
        for (t in moments) {
            field.update(t, 0.6f, -0.4f, if (t > 30f) 1f else 0f)
            for (line in lines(field)) for (i in 0 until line.count) {
                assertTrue("t=$t", hypot(line.x(i), line.y(i)) <= PlasmaField.GLASS + 0.001f)
                assertTrue("t=$t", line.depth(i) in 0f..1f)
            }
        }
    }

    @Test
    fun thereIsAlwaysLight() {
        val field = PlasmaField()
        for (t in moments) {
            field.update(t)
            assertTrue("t=$t", field.arcs.count { it.stem.light > 0.5f } >= PlasmaField.ARCS / 2)
        }
    }

    @Test
    fun everyArcStartsAtTheBeadAndReachesTheGlass() {
        val field = PlasmaField()
        field.update(7.3f)
        for (arc in field.arcs) {
            assertTrue(hypot(arc.stem.x(0), arc.stem.y(0)) <= PlasmaField.BEAD + 0.01f)
            val end = arc.stem.count - 1
            val z = arc.stem.depth(end) * 2f - 1f
            val reach = kotlin.math.sqrt(arc.stem.x(end) * arc.stem.x(end) + arc.stem.y(end) * arc.stem.y(end) + z * z)
            assertTrue("$reach", reach > 0.9f)
        }
    }

    @Test
    fun theArcsThatAFingerPullsMeetUnderIt() {
        val field = PlasmaField()
        for (t in moments) {
            field.update(t, 0.5f, 0.3f, 1f)
            assertTrue("t=$t", field.arcs.any { it.pull > 0.6f })
            val pulled = field.arcs.filter { it.pull > 0.9f }
            for (arc in pulled) {
                val end = arc.stem.count - 1
                assertTrue("t=$t", hypot(arc.stem.x(end) - 0.5f, arc.stem.y(end) - 0.3f) < 0.35f)
            }
        }
    }

    @Test
    fun theSameMomentLooksTheSame() {
        val a = PlasmaField().apply { update(1f); update(12.5f) }
        val b = PlasmaField().apply { update(12.5f) }
        a.arcs.zip(b.arcs).forEach { (x, y) -> assertArrayEquals(x.stem.points, y.stem.points, 0f) }
    }

    /** No strobe: between two frames the whole globe's light changes only a little. */
    @Test
    fun theLightDoesNotFlash() {
        val field = PlasmaField()
        fun total(t: Float): Float = field.run { update(t); arcs.sumOf { it.stem.light.toDouble() }.toFloat() }
        var before = total(0f)
        for (frame in 1..3600) {
            val now = total(frame / 60f)
            assertTrue("frame $frame: $before to $now", abs(now - before) < PlasmaField.ARCS * 0.12f)
            before = now
        }
    }

    @Test
    fun chanceIsSteadyAndSpread() {
        assertEquals(PlasmaField.chance(3, 4, 5), PlasmaField.chance(3, 4, 5), 0f)
        val drawn = (0 until 1000).map { PlasmaField.chance(it, 1) }
        assertTrue(drawn.all { it in 0f..1f })
        assertEquals(0.5, drawn.average(), 0.05)
    }
}
