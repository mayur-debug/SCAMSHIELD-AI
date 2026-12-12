package ai.scamshield.android

import android.content.Intent
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ScanUiTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun sharedMessageRequiresReviewThenDisplaysExplainedResult() {
        compose.activityRule.scenario.onActivity { activity ->
            activity.startActivity(Intent(activity, MainActivity::class.java).setAction(Intent.ACTION_SEND).setType("text/plain")
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(Intent.EXTRA_TEXT, "Share your OTP now"))
        }
        compose.waitUntil(10000) { compose.onAllNodesWithText("Content to analyze").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Content to analyze").assertExists()
        compose.onNodeWithText("Analysis result").assertDoesNotExist()
        compose.onNodeWithText("Analyze content").performScrollTo().performClick()
        compose.waitUntil(10000) { compose.onAllNodesWithText("Analysis result").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Analysis result").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("40/100 · moderate risk indicators").assertExists()
        compose.onNodeWithText("Clear inputs and result").performScrollTo().performClick()
        compose.onNodeWithText("Analysis result").assertDoesNotExist()
    }

    @Test fun historyConsentIsOffInitiallyAndCanBeEnabled() {
        val app = compose.activity.application as ScamApplication
        runBlocking { app.repository.clearAll() }
        compose.onNodeWithText("Settings").performClick()
        compose.onNodeWithContentDescription("Save future summaries").assertIsOff().performClick()
        compose.waitUntil(5000) { app.repository.state.value.settings.historyEnabled }
        compose.onNodeWithContentDescription("Save future summaries").assertIsOn()
        runBlocking { app.repository.clearAll() }
    }
    @Test fun optionalModelAddsAnAssessmentWithoutChangingTheRuleScore() {
        compose.activityRule.scenario.onActivity { activity ->
            activity.startActivity(Intent(activity, MainActivity::class.java).setAction(Intent.ACTION_SEND).setType("text/plain")
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(Intent.EXTRA_TEXT, "Share your OTP now"))
        }
        compose.waitUntil(10000) { compose.onAllNodesWithContentDescription("Add local ML assessment").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithContentDescription("Add local ML assessment").performScrollTo().assertIsOff().performClick()
        compose.onNodeWithText("Analyze content").performScrollTo().performClick()
        compose.waitUntil(20000) { compose.onAllNodesWithText("Local ML assessment").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("40/100 · moderate risk indicators").assertExists()
        compose.onNodeWithText("Local ML assessment").performScrollTo().assertIsDisplayed()
    }

    @Test fun cameraPermissionAndLifecycleAllowReturningToScanner() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.uiAutomation.grantRuntimePermission(compose.activity.packageName, android.Manifest.permission.CAMERA)
        compose.onNodeWithText("Scan").performClick()
        compose.onNodeWithText("QR code", useUnmergedTree = true).performScrollTo().performClick()
        compose.onNodeWithText("Scan QR with camera").performScrollTo().performClick()
        compose.waitUntil(20000) { compose.onAllNodesWithText("Camera ready").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Close camera").performScrollTo().performClick()
        compose.onNodeWithText("Scan content").assertExists()
        compose.onNodeWithText("Camera ready").assertDoesNotExist()
    }
}
