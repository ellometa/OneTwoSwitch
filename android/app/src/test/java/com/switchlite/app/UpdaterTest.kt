package com.switchlite.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterTest {
    @Test
    fun offersOnlyNewerBuilds() {
        assertTrue(isNewer("29700001\n", 29700000))
        assertFalse(isNewer("29700000", 29700000))
        assertFalse(isNewer("", 1))
        assertFalse(isNewer("<html>", 1))
    }
}
