package dev.catode.renderer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class StackingTest {
    @Test
    fun `a frame is placed in percent of the screen`() {
        assertEquals(PixelRect(960, 0, 960, 1080), Frame(50.0, 0.0, 50.0, 100.0).toPixels(1920, 1080))
        assertEquals(PixelRect(192, 864, 1536, 216), Frame(10.0, 80.0, 80.0, 20.0).toPixels(1920, 1080))
    }

    @Test
    fun `frames that share an edge leave no gap and do not overlap`() {
        val left = Frame(0.0, 0.0, 33.3, 100.0).toPixels(1001, 500)
        val right = Frame(33.3, 0.0, 66.7, 100.0).toPixels(1001, 500)
        assertEquals(left.left + left.width, right.left)
        assertEquals(1001, right.left + right.width)
    }

    @Test
    fun `orders are compared element by element`() {
        assertTrue(compareOrder(listOf(1.0, 5.0), listOf(3.0, 0.0)) < 0)
        assertTrue(compareOrder(listOf(1.0, 2.0, 1.0), listOf(1.0, 2.0, 0.0)) > 0)
        assertEquals(0, compareOrder(listOf(4.0, 1.0), listOf(4.0, 1.0)))
    }

    @Test
    fun `an order is below the ones that start with it`() {
        assertTrue(compareOrder(listOf(1.0, 0.0, 0.0), listOf(1.0, 0.0, 0.0, 2.0)) < 0)
    }

    @Test
    fun `surfaces are stacked by order, then by id`() {
        val stacking = stackingOf(
            mapOf(
                5 to listOf(4.0, 0.0),
                1 to listOf(1.0, 0.0, 0.0),
                4 to listOf(1.0, 0.0, 0.0),
                3 to listOf(1.0, 0.0, 0.0, 2.0),
                2 to listOf(1.0, 0.0, 1.0),
            ),
        )
        assertEquals(listOf(1, 4, 3, 2, 5), stacking)
    }
}
