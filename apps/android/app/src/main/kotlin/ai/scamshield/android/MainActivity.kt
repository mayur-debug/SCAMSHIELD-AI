package ai.scamshield.android

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ai.scamshield.android.ui.*

class MainActivity : ComponentActivity() {
    private val model: ScamViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) model.receive(intent)
        // Preserve launcher identity for Android lifecycle tracking while
        // removing payloads from Activity state and configuration recreation.
        setIntent(Intent(intent).apply { replaceExtras(null as Bundle?); clipData = null; data = null; selector = null })
        setContent {
            val state = model.state.collectAsStateWithLifecycle().value
            LaunchedEffect(state.content, state.sender, state.replyTo) {
                if (state.content.isNotEmpty() || state.sender.isNotEmpty() || state.replyTo.isNotEmpty()) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
            ScamTheme(state.local.settings.theme) { ScamApp(model, state) }
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        model.receive(intent)
    }
}
