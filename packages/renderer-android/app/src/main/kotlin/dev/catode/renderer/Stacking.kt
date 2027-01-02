package dev.catode.renderer

import kotlin.math.roundToInt

/** In percent of the screen, as the page sends it. */
data class Frame(val x: Double, val y: Double, val width: Double, val height: Double) {
    fun toPixels(screenWidth: Int, screenHeight: Int): PixelRect {
        // Both edges are rounded, not the size: two frames that share an edge then share a pixel column too.
        val left = (screenWidth * x / 100).roundToInt()
        val top = (screenHeight * y / 100).roundToInt()
        val right = (screenWidth * (x + width) / 100).roundToInt()
        val bottom = (screenHeight * (y + height) / 100).roundToInt()
        return PixelRect(left, top, maxOf(right - left, 0), maxOf(bottom - top, 0))
    }
}

data class PixelRect(val left: Int, val top: Int, val width: Int, val height: Int)

/** Element by element; of two orders where one starts with the other, the shorter is below. */
fun compareOrder(a: List<Double>, b: List<Double>): Int {
    for (index in 0 until minOf(a.size, b.size)) {
        val difference = a[index].compareTo(b[index])
        if (difference != 0) {
            return difference
        }
    }
    return a.size.compareTo(b.size)
}

/** The ids from the lowest surface to the one on top. Of two with the same order, the greater id is on top. */
fun stackingOf(orders: Map<Int, List<Double>>): List<Int> =
    orders.entries
        .sortedWith { a, b -> compareOrder(a.value, b.value).takeIf { it != 0 } ?: a.key.compareTo(b.key) }
        .map { it.key }
