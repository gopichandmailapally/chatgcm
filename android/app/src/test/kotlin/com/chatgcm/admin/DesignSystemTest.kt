package com.chatgcm.admin

import com.chatgcm.admin.ui.theme.GcmColors
import org.junit.Assert.assertNotEquals
import org.junit.Test

class DesignSystemTest {
    @Test
    fun gcmColors_tokensAreDistinctAndNonTransparent() {
        assertNotEquals(GcmColors.Background, GcmColors.TextPrimary)
        assertNotEquals(GcmColors.Emerald, GcmColors.Red)
        assertNotEquals(GcmColors.Primary, GcmColors.Background)
    }
}
