package com.chatgcm.admin.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.CallEnd
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PhoneInTalk
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Publish
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.TextButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.chatgcm.admin.data.AiOverview
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.AutonomousImprovementItem
import com.chatgcm.admin.data.ArchivedTopicItem
import com.chatgcm.admin.data.DoubtItem
import com.chatgcm.admin.data.GcmDocRefItem
import com.chatgcm.admin.ui.components.SiriAuraBorderBox
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.ui.theme.ErrorBanner
import com.chatgcm.admin.ui.theme.GcmCard
import com.chatgcm.admin.ui.theme.GcmColors
import com.chatgcm.admin.ui.theme.PillTone
import com.chatgcm.admin.ui.theme.PrimaryActionButton
import com.chatgcm.admin.ui.theme.SecondaryTonalButton
import com.chatgcm.admin.ui.theme.SectionHeader
import com.chatgcm.admin.ui.theme.StatusPill
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

@Composable
fun AiStudioScreen(
    api: ChatGcmApiClient,
    onUnauthorized: () -> Unit
) {
    val context = LocalContext.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    var subTab by remember { mutableIntStateOf(0) }
    var selectedLang by remember { mutableStateOf("te-IN") }
    var overview by remember { mutableStateOf(AiOverview()) }
    var error by remember { mutableStateOf<String?>(null) }
    var statusBanner by remember { mutableStateOf<String?>(null) }

    // Coach chat state (Continuous MediaRecorder Dictation -> Transcribe & Append -> Study -> Draft)
    var coachInput by remember { mutableStateOf("") }
    var coachMessages by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var archivedTopics by remember { mutableStateOf<List<ArchivedTopicItem>>(emptyList()) }
    var doubtsList by remember { mutableStateOf<List<DoubtItem>>(emptyList()) }
    var improvementsList by remember { mutableStateOf<List<AutonomousImprovementItem>>(emptyList()) }
    var pendingDoubtsCount by remember { mutableStateOf(0) }
    var doubtsBusy by remember { mutableStateOf(false) }
    var gcmDocsList by remember { mutableStateOf<List<GcmDocRefItem>>(emptyList()) }
    var gcmDocsNonTurnkey by remember { mutableStateOf(0) }
    var gcmDocsExcluded by remember { mutableStateOf(0) }
    var estDocType by remember { mutableStateOf("estimation") }
    var estSubtype by remember { mutableStateOf("supply_installation") }
    var estCustName by remember { mutableStateOf("") }
    var estCustPhone by remember { mutableStateOf("") }
    var estCustGstin by remember { mutableStateOf("") }
    var estItemDesc by remember { mutableStateOf("") }
    var estItemQty by remember { mutableStateOf("100") }
    var estItemRate by remember { mutableStateOf("180") }
    var estPartPay by remember { mutableStateOf("0") }
    var estIsGst by remember { mutableStateOf(false) }
    var estSendWa by remember { mutableStateOf(true) }
    var estBusy by remember { mutableStateOf(false) }
    var estResultMsg by remember { mutableStateOf<String?>(null) }


    var suggestedTitle by remember { mutableStateOf("") }
    var suggestedRule by remember { mutableStateOf("") }
    var isDraftFinal by remember { mutableStateOf(false) }
    var coachBusy by remember { mutableStateOf(false) }
    val coachListState = rememberLazyListState()

    // Continuous Audio Recorder for up to 3:00 safe clips (auto-appends cleanly)
    var isRecordingAudio by remember { mutableStateOf(false) }
    var isRecordingPaused by remember { mutableStateOf(false) }
    var isTranscribing by remember { mutableStateOf(false) }
    var isAiSpeaking by remember { mutableStateOf(false) }
    var isAiPaused by remember { mutableStateOf(false) }
    var deleteConfirmStep by remember { mutableIntStateOf(0) }
    var recordSeconds by remember { mutableIntStateOf(0) }
    var mediaRecorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recordedFile by remember { mutableStateOf<File?>(null) }
    var failedAudioFile by remember { mutableStateOf<File?>(null) }
    var speakGeneration by remember { mutableIntStateOf(0) }
    var activeAudioCont by remember { mutableStateOf<kotlinx.coroutines.CancellableContinuation<Boolean>?>(null) }
    val replyPlayer = remember { MediaPlayer() }

    // Practice voice state (Hands-free Customer Call Simulator)
    var practiceInput by remember { mutableStateOf("") }
    var practiceTurns by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var practiceBusy by remember { mutableStateOf(false) }
    val practiceListState = rememberLazyListState()
    val sessionId = remember { "mobile_practice_${System.currentTimeMillis()}" }

    var livePracticeActive by remember { mutableStateOf(false) }
    var isListening by remember { mutableStateOf(false) }
    var isMuted by remember { mutableStateOf(false) }
    var voiceState by remember { mutableStateOf("Ready") }
    var liveTranscript by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun loadDoubtsAndDocs() {
        scope.launch {
            when (val r = api.fetchDoubts()) {
                is ApiResult.Success -> { pendingDoubtsCount = r.data.first; doubtsList = r.data.second }
                else -> {}
            }
            when (val imp = api.fetchAutonomousImprovements()) {
                is ApiResult.Success -> improvementsList = imp.data
                else -> {}
            }
            when (val d = api.fetchGcmDocsReference()) {
                is ApiResult.Success -> {
                    gcmDocsNonTurnkey = d.data.first
                    gcmDocsExcluded = d.data.second
                    gcmDocsList = d.data.third
                }
                else -> {}
            }
        }
    }

    fun releaseRecorder() {
        runCatching {
            mediaRecorder?.stop()
        }
        runCatching {
            mediaRecorder?.release()
        }
        mediaRecorder = null
        isRecordingAudio = false
        isRecordingPaused = false
    }

    fun transcribeAudioFile(file: File) {
        isTranscribing = true
        voiceState = "Transcribing..."
        error = null
        scope.launch {
            when (val res = api.transcribeAudio(file, selectedLang)) {
                is ApiResult.Success -> {
                    val t = res.data.trim()
                    if (t.isNotBlank()) {
                        coachInput = if (coachInput.isBlank()) t else "${coachInput.trimEnd()} $t"
                    }
                    failedAudioFile = null
                    runCatching { file.delete() }
                }
                is ApiResult.Error -> {
                    failedAudioFile = file
                    if (res.unauthorized) onUnauthorized()
                    else error = "${res.message} (Audio saved — tap Retry below)"
                }
            }
            isTranscribing = false
            voiceState = "Ready"
        }
    }

    fun stopAndTranscribeDictation() {
        val file = recordedFile
        releaseRecorder()
        if (file == null || !file.exists() || file.length() < 512L) {
            runCatching { file?.delete() }
            failedAudioFile = null
            voiceState = "Ready"
            return
        }
        transcribeAudioFile(file)
    }

    LaunchedEffect(isRecordingAudio) {
        if (isRecordingAudio) {
            recordSeconds = 0
            while (isRecordingAudio) {
                delay(1000)
                if (!isRecordingPaused) {
                    recordSeconds += 1
                    if (recordSeconds >= 180 && isRecordingAudio) {
                        stopAndTranscribeDictation()
                    }
                }
            }
        }
    }

    val tts = remember {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                engine?.language = Locale.forLanguageTag("te-IN")
            }
        }
        engine
    }

    val recognizer = remember {
        if (SpeechRecognizer.isRecognitionAvailable(context)) {
            SpeechRecognizer.createSpeechRecognizer(context)
        } else null
    }

    fun stopAllVoice() {
        releaseRecorder()
        speakGeneration += 1
        livePracticeActive = false
        isListening = false
        isAiSpeaking = false
        isAiPaused = false
        liveTranscript = ""
        voiceState = "Ready"
        runCatching { recognizer?.stopListening() }
        activeAudioCont?.let { if (it.isActive) it.resumeWith(Result.success(false)) }
        activeAudioCont = null
        runCatching { if (replyPlayer.isPlaying) replyPlayer.stop(); replyPlayer.reset() }
        runCatching { tts.stop() }
    }

    DisposableEffect(Unit) {
        onDispose {
            releaseRecorder()
            runCatching { recognizer?.destroy() }
            runCatching { if (replyPlayer.isPlaying) replyPlayer.stop(); replyPlayer.release() }
            runCatching {
                tts.stop()
                tts.shutdown()
            }
        }
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) {
            livePracticeActive = false
            isRecordingAudio = false
            error = "Microphone permission is required for voice dictation & AI talk."
        }
    }

    fun startContinuousDictation() {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        runCatching { tts.stop() }
        val outFile = File(context.filesDir, "pending_dictation_vault.m4a")
        recordedFile = outFile
        try {
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            rec.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(32000)
                setAudioSamplingRate(16000)
                setOutputFile(outFile.absolutePath)
                prepare()
                start()
            }
            mediaRecorder = rec
            isRecordingAudio = true
            voiceState = "Recording..."
            error = null
        } catch (e: Exception) {
            isRecordingAudio = false
            error = "Could not start mic: ${e.localizedMessage}"
        }
    }

    lateinit var startPracticeListeningFn: () -> Unit

    fun splitIntoVoiceChunks(text: String, maxLen: Int = 1100): List<String> {
        val sentences = text.split(Regex("(?<=[.!?\\n|])\\s+"))
        val chunks = mutableListOf<String>()
        var cur = StringBuilder()
        for (s in sentences) {
            if (s.isBlank()) continue
            if (cur.length + s.length + 1 > maxLen) {
                if (cur.isNotBlank()) chunks.add(cur.toString().trim())
                if (s.length > maxLen) {
                    var idx = 0
                    while (idx < s.length) {
                        chunks.add(s.substring(idx, minOf(idx + maxLen, s.length)))
                        idx += maxLen
                    }
                    cur = StringBuilder()
                } else {
                    cur = StringBuilder(s)
                }
            } else {
                if (cur.isNotEmpty()) cur.append(' ')
                cur.append(s)
            }
        }
        if (cur.isNotBlank()) chunks.add(cur.toString().trim())
        return chunks
    }

    suspend fun playWavSuspend(wavFile: File): Boolean = kotlinx.coroutines.suspendCancellableCoroutine { cont ->
        activeAudioCont = cont
        runCatching {
            replyPlayer.reset()
            replyPlayer.setAudioAttributes(
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .build()
            )
            replyPlayer.setDataSource(wavFile.absolutePath)
            replyPlayer.setOnCompletionListener {
                activeAudioCont = null
                runCatching { wavFile.delete() }
                if (cont.isActive) cont.resumeWith(Result.success(true))
            }
            replyPlayer.setOnErrorListener { _, _, _ ->
                activeAudioCont = null
                runCatching { wavFile.delete() }
                if (cont.isActive) cont.resumeWith(Result.success(false))
                true
            }
            replyPlayer.prepare()
            replyPlayer.start()
        }.onFailure {
            activeAudioCont = null
            runCatching { wavFile.delete() }
            if (cont.isActive) cont.resumeWith(Result.success(false))
        }
    }

    fun speakReply(text: String, restartPracticeLoop: Boolean) {
        val clean = text.replace(Regex("[*_#`]+"), " ").replace(Regex("\\s+"), " ").trim()
        if (isMuted || clean.isBlank()) {
            if (restartPracticeLoop && livePracticeActive) {
                mainHandler.postDelayed({ if (livePracticeActive) startPracticeListeningFn() }, 250)
            } else {
                voiceState = "Ready"
            }
            return
        }
        speakGeneration += 1
        val myGen = speakGeneration
        val chunks = splitIntoVoiceChunks(clean, 360)
        isAiSpeaking = true
        isAiPaused = false
        scope.launch {
            var playedServerAudio = false
            for ((i, chunk) in chunks.withIndex()) {
                if (myGen != speakGeneration || isMuted) return@launch
                voiceState = "AI Speaking (${i + 1}/${chunks.size})..."
                val res = api.synthesizeAoedeSpeech(chunk, context.cacheDir)
                if (myGen != speakGeneration || isMuted) return@launch
                if (res is ApiResult.Success) {
                    val ok = playWavSuspend(res.data)
                    if (ok) playedServerAudio = true
                    else break
                } else {
                    break
                }
            }
            if (playedServerAudio) {
                if (myGen == speakGeneration) {
                    isAiSpeaking = false
                    isAiPaused = false
                    if (restartPracticeLoop && livePracticeActive) startPracticeListeningFn()
                    else voiceState = "Ready"
                }
                return@launch
            }
            isAiSpeaking = false
            isAiPaused = false
            // Fallback only if server TTS is unreachable
            val containsTelugu = clean.any { it in '\u0C00'..'\u0C7F' }
            val containsHindi = clean.any { it in '\u0900'..'\u097F' }
            tts.language = when {
                containsTelugu -> Locale.forLanguageTag("te-IN")
                containsHindi -> Locale.forLanguageTag("hi-IN")
                else -> Locale.forLanguageTag(selectedLang)
            }
            tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) { mainHandler.post { voiceState = "AI Speaking..." } }
                override fun onDone(utteranceId: String?) {
                    mainHandler.post {
                        if (restartPracticeLoop && livePracticeActive) startPracticeListeningFn()
                        else voiceState = "Ready"
                    }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) { mainHandler.post { voiceState = "Ready" } }
            })
            tts.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "gcm_utter_${System.currentTimeMillis()}")
        }
    }

    fun sendCoachMessage(rawText: String, onSuccessClear: () -> Unit = {}) {
        val text = rawText.trim()
        if (text.isBlank() || coachBusy) return
        coachBusy = true
        voiceState = "AI Studying..."
        val nextHistory = coachMessages + ("user" to text)
        scope.launch {
            when (val res = api.coachChat(text, nextHistory)) {
                is ApiResult.Success -> {
                    onSuccessClear()
                    coachMessages = nextHistory + ("assistant" to res.data.reply)
                    if (res.data.suggestedLesson.isNotBlank()) {
                        suggestedTitle = res.data.suggestedTitle.ifBlank { "Owner Coaching Rule" }
                        suggestedRule = res.data.suggestedLesson
                        isDraftFinal = res.data.isFinal
                    }
                    if (coachMessages.isNotEmpty()) coachListState.animateScrollToItem(coachMessages.size - 1)
                    coachBusy = false
                    voiceState = "Ready"
                    speakReply(res.data.reply, restartPracticeLoop = false)
                }
                is ApiResult.Error -> {
                    coachBusy = false
                    voiceState = "Ready"
                    if (res.unauthorized) onUnauthorized()
                    else error = "${res.message} (Your message is preserved in the box)"
                }
            }
        }
    }

    fun sendPracticeMessage(rawText: String) {
        val text = rawText.trim()
        if (text.isBlank() || practiceBusy) return
        practiceBusy = true
        liveTranscript = ""
        voiceState = "Thinking..."
        practiceTurns = practiceTurns + ("Customer" to text)
        scope.launch {
            if (practiceTurns.isNotEmpty()) practiceListState.animateScrollToItem(practiceTurns.size - 1)
            val langCode = if (selectedLang.startsWith("te")) "te" else if (selectedLang.startsWith("hi")) "hi" else "en"
            when (val res = api.practiceChat(sessionId, text, langCode)) {
                is ApiResult.Success -> {
                    val reply = res.data.reply
                    practiceTurns = practiceTurns + ("GCM AI" to reply)
                    if (practiceTurns.isNotEmpty()) practiceListState.animateScrollToItem(practiceTurns.size - 1)
                    practiceBusy = false
                    speakReply(reply, restartPracticeLoop = true)
                }
                is ApiResult.Error -> {
                    practiceBusy = false
                    voiceState = "Ready"
                    if (res.unauthorized) onUnauthorized() else error = res.message
                }
            }
        }
    }

    startPracticeListeningFn = {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            livePracticeActive = false
            micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
        } else if (recognizer == null) {
            livePracticeActive = false
            error = "Speech recognition unavailable on this device."
        } else {
            runCatching { tts.stop() }
            isListening = true
            liveTranscript = ""
            voiceState = "Listening..."
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() { isListening = false }
                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (partial.isNotBlank()) liveTranscript = partial
                }
                override fun onError(err: Int) {
                    isListening = false
                    liveTranscript = ""
                    if (livePracticeActive && !practiceBusy) {
                        mainHandler.postDelayed({ if (livePracticeActive) startPracticeListeningFn() }, 300)
                    } else {
                        voiceState = "Ready"
                    }
                }
                override fun onResults(results: Bundle?) {
                    val spoken = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()
                    isListening = false
                    liveTranscript = ""
                    if (spoken.isNotBlank()) {
                        sendPracticeMessage(spoken)
                    } else if (livePracticeActive) {
                        mainHandler.postDelayed({ if (livePracticeActive) startPracticeListeningFn() }, 250)
                    } else {
                        voiceState = "Ready"
                    }
                }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, selectedLang)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L)
            }
            recognizer.startListening(intent)
        }
    }

    fun loadOverview() {
        loadDoubtsAndDocs()
        scope.launch {
            when (val res = api.fetchAiOverview()) {
                is ApiResult.Success -> overview = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            val logsRes = api.fetchCoachLogsFull()
            if (logsRes is ApiResult.Success) {
                coachMessages = logsRes.data.first
                archivedTopics = logsRes.data.second
            }
        }
    }

    LaunchedEffect(Unit) {
        loadOverview()
        val vault = File(context.filesDir, "pending_dictation_vault.m4a")
        if (vault.exists() && vault.length() > 512L) {
            failedAudioFile = vault
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
            .imePadding()
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("AI Training Studio", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "Bundle ${overview.activeBundleVersion} • ${overview.lessons.count { it.status == "approved" }} rules live",
                            fontSize = 12.sp,
                            color = GcmColors.TextMuted
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        FilterChip(
                            selected = selectedLang == "te-IN",
                            onClick = { selectedLang = "te-IN" },
                            label = { Text("తెలుగు", fontSize = 12.sp) }
                        )
                        FilterChip(
                            selected = selectedLang == "en-IN",
                            onClick = { selectedLang = "en-IN" },
                            label = { Text("EN", fontSize = 12.sp) }
                        )
                        IconButton(onClick = {
                            isMuted = !isMuted
                            if (isMuted) runCatching { tts.stop() }
                        }) {
                            Icon(
                                if (isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                                contentDescription = "Mute",
                                tint = if (isMuted) GcmColors.TextMuted else GcmColors.Primary
                            )
                        }
                    }
                }
                PrimaryScrollableTabRow(selectedTabIndex = subTab, containerColor = GcmColors.Surface, edgePadding = 8.dp) {
                    Tab(selected = subTab == 0, onClick = { stopAllVoice(); subTab = 0 }, text = { Text("Train AI Agents") })
                    Tab(selected = subTab == 1, onClick = { stopAllVoice(); subTab = 1; loadDoubtsAndDocs() }, text = { Text("AI Doubts ($pendingDoubtsCount)") })
                    Tab(selected = subTab == 2, onClick = { stopAllVoice(); subTab = 2; loadDoubtsAndDocs() }, text = { Text("Estimations & Bills") })
                    Tab(selected = subTab == 3, onClick = { stopAllVoice(); subTab = 3 }, text = { Text("Talk to AI") })
                    Tab(selected = subTab == 4, onClick = { stopAllVoice(); subTab = 4 }, text = { Text("Lessons (${overview.lessons.size})") })
                    Tab(selected = subTab == 5, onClick = { stopAllVoice(); subTab = 5; loadDoubtsAndDocs() }, text = { Text("Self-Learning (${improvementsList.size})") })
                }
            }
        }

        if (!error.isNullOrBlank()) {
            Box(Modifier.padding(12.dp)) { ErrorBanner(error!!, onRetry = { error = null; loadOverview() }) }
        }
        if (failedAudioFile != null && !isRecordingAudio && !isTranscribing) {
            Box(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    PrimaryActionButton(
                        text = "Retry Transcribe Saved Audio",
                        containerColor = GcmColors.Amber,
                        modifier = Modifier.weight(1f),
                        onClick = { failedAudioFile?.let { transcribeAudioFile(it) } }
                    )
                    SecondaryTonalButton(
                        text = "Delete",
                        icon = Icons.Rounded.Delete,
                        onClick = { deleteConfirmStep = 1 }
                    )
                }
            }
        }
        if (isAiSpeaking) {
            Surface(color = GcmColors.EmeraldBg) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(if (isAiPaused) "AI Voice Paused" else voiceState, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = GcmColors.EmeraldText, modifier = Modifier.weight(1f))
                    SecondaryTonalButton(
                        text = if (isAiPaused) "Resume" else "Pause",
                        icon = if (isAiPaused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause,
                        onClick = {
                            if (isAiPaused) {
                                runCatching { replyPlayer.start() }
                                isAiPaused = false
                            } else {
                                runCatching { if (replyPlayer.isPlaying) replyPlayer.pause() }
                                isAiPaused = true
                            }
                        }
                    )
                    SecondaryTonalButton(
                        text = "Stop",
                        icon = Icons.Rounded.Stop,
                        onClick = { stopAllVoice() }
                    )
                }
            }
        }
        if (!statusBanner.isNullOrBlank()) {
            Box(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                StatusPill(text = statusBanner!!, tone = PillTone.SUCCESS, showDot = true)
            }
        }

        if (subTab == 0) {
            val timerText = "%02d:%02d".format(recordSeconds / 60, recordSeconds % 60)
            SiriAuraBorderBox(
                active = isRecordingAudio || isTranscribing || isAiSpeaking || coachBusy,
                cornerRadius = 14.dp
            ) {
                Surface(color = if (isRecordingAudio) GcmColors.RedBg else GcmColors.SurfaceTinted) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = when {
                                isRecordingAudio -> "Recording $timerText (No Cutoffs!)"
                                isTranscribing -> "Transcribing your voice..."
                                else -> "Face-to-Face AI Coaching (Up to 3 min)"
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = if (isRecordingAudio) GcmColors.RedText else GcmColors.TextPrimary
                        )
                        Text(
                            text = if (isRecordingAudio) "Tap Done when finished — appends to box" else "Status: $voiceState • Multiple rounds append cleanly",
                            fontSize = 11.sp,
                            color = GcmColors.TextSecondary
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (isRecordingAudio) {
                            SecondaryTonalButton(
                                text = if (isRecordingPaused) "Resume" else "Pause",
                                icon = if (isRecordingPaused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause,
                                onClick = {
                                    if (isRecordingPaused) {
                                        runCatching { mediaRecorder?.resume() }
                                        isRecordingPaused = false
                                        voiceState = "Recording..."
                                    } else {
                                        runCatching { mediaRecorder?.pause() }
                                        isRecordingPaused = true
                                        voiceState = "Paused"
                                    }
                                }
                            )
                        }
                        PrimaryActionButton(
                            text = if (isRecordingAudio) "Done ($timerText)" else if (isTranscribing) "Wait..." else "Start Dictating",
                            icon = if (isRecordingAudio) Icons.Rounded.Stop else Icons.Rounded.Mic,
                            enabled = !isTranscribing,
                            containerColor = if (isRecordingAudio) GcmColors.Red else GcmColors.Emerald,
                            onClick = {
                                if (isRecordingAudio) {
                                    stopAndTranscribeDictation()
                                } else {
                                    startContinuousDictation()
                                }
                            }
                        )
                    }
                }
            }
            }
        } else if (subTab == 1) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    PrimaryActionButton(
                        text = if (doubtsBusy) "Scanning Topics..." else "Scan All Topics for New Doubts",
                        icon = Icons.Rounded.PlayArrow,
                        enabled = !doubtsBusy,
                        onClick = {
                            doubtsBusy = true
                            scope.launch {
                                api.generateNewDoubts()
                                loadDoubtsAndDocs()
                                doubtsBusy = false
                            }
                        }
                    )
                }
                if (doubtsList.isEmpty()) {
                    item {
                        GcmCard { Text("No pending AI doubts! Tap Scan All Topics above to check for any open gaps.", color = GcmColors.TextSecondary) }
                    }
                } else {
                    items(doubtsList, key = { it.id }) { q ->
                        GcmCard {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                StatusPill(text = q.topicTitle, tone = PillTone.WARNING)
                                Text(q.questionTe, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GcmColors.TextPrimary)
                                if (q.contextSnippet.isNotBlank()) {
                                    Text(q.contextSnippet, fontSize = 12.sp, color = GcmColors.TextSecondary)
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    PrimaryActionButton(
                                        text = "Go to Train AI Agents (Voice)",
                                        icon = Icons.Rounded.Mic,
                                        modifier = Modifier.weight(1f),
                                        onClick = {
                                            coachMessages = listOf("assistant" to "[Doubt - ${q.topicTitle}]\n${q.questionTe}")
                                            coachInput = "[Doubt: ${q.questionTe}]\nMy Answer: "
                                            subTab = 0
                                            speakReply(q.questionTe, false)
                                        }
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    SecondaryTonalButton(
                                        text = "Skip",
                                        icon = Icons.Rounded.PlayArrow,
                                        modifier = Modifier.weight(1f),
                                        onClick = { scope.launch { api.actOnDoubt(q.id, "skip"); loadDoubtsAndDocs() } }
                                    )
                                    SecondaryTonalButton(
                                        text = "Not Needed",
                                        icon = Icons.Rounded.Delete,
                                        modifier = Modifier.weight(1f),
                                        onClick = { scope.launch { api.actOnDoubt(q.id, "dismiss"); loadDoubtsAndDocs() } }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        } else if (subTab == 2) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    GcmCard {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Create gcm.enterprises Doc & Share on WhatsApp", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text("Synced $gcmDocsNonTurnkey Non-Turnkey docs (Excluded $gcmDocsExcluded Turnkey)", fontSize = 12.sp, color = GcmColors.TextSecondary)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("estimation" to "Estimation", "bill" to "Cash Bill", "tax_invoice" to "GST Invoice").forEach { (k, lbl) ->
                                    PrimaryActionButton(
                                        text = lbl,
                                        containerColor = if (estDocType == k) GcmColors.Primary else GcmColors.TextMuted,
                                        modifier = Modifier.weight(1f),
                                        onClick = { estDocType = k; if (k == "tax_invoice") estIsGst = true }
                                    )
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("supply_installation" to "Supply+Install", "supply_only" to "Supply Only (GST)").forEach { (k, lbl) ->
                                    PrimaryActionButton(
                                        text = lbl,
                                        containerColor = if (estSubtype == k) GcmColors.Emerald else GcmColors.TextMuted,
                                        modifier = Modifier.weight(1f),
                                        onClick = { estSubtype = k; if (k == "supply_only") estIsGst = true }
                                    )
                                }
                            }
                            OutlinedTextField(value = estCustName, onValueChange = { estCustName = it }, label = { Text("Customer / Company Name *") }, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = estCustPhone, onValueChange = { estCustPhone = it }, label = { Text("WhatsApp Phone *") }, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = estCustGstin, onValueChange = { estCustGstin = it }, label = { Text("Customer GSTIN (optional)") }, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = estItemDesc, onValueChange = { estItemDesc = it }, label = { Text("Product (e.g. 3mm SS316 Invisible Grill)") }, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(value = estItemQty, onValueChange = { estItemQty = it }, label = { Text("Qty/SFT") }, modifier = Modifier.weight(1f))
                                OutlinedTextField(value = estItemRate, onValueChange = { estItemRate = it }, label = { Text("Rate ₹") }, modifier = Modifier.weight(1f))
                            }
                            OutlinedTextField(value = estPartPay, onValueChange = { estPartPay = it }, label = { Text("Part Payment / Advance ₹") }, modifier = Modifier.fillMaxWidth())
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = estIsGst, onCheckedChange = { estIsGst = it })
                                Text("Include GST (Auto 5% Nets/Grass, 18% Grills)", fontSize = 12.5.sp)
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = estSendWa, onCheckedChange = { estSendWa = it })
                                Text("Share Official Link on WhatsApp", fontSize = 12.5.sp)
                            }
                            if (!estResultMsg.isNullOrBlank()) {
                                Surface(color = GcmColors.EmeraldBg, shape = RoundedCornerShape(10.dp)) {
                                    Text(estResultMsg!!, color = GcmColors.EmeraldText, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(10.dp))
                                }
                            }
                            PrimaryActionButton(
                                text = if (estBusy) "Creating..." else "Create in gcm.enterprises & Share",
                                icon = Icons.AutoMirrored.Rounded.Send,
                                enabled = !estBusy,
                                onClick = {
                                    if (estCustName.isBlank() || estItemDesc.isBlank()) {
                                        estResultMsg = "Enter Customer Name & Product"; return@PrimaryActionButton
                                    }
                                    estBusy = true
                                    scope.launch {
                                        when (val res = api.createAndShareGcmDoc(
                                            estDocType, estSubtype, estCustName, estCustPhone, estCustGstin,
                                            estItemDesc, estItemQty.toDoubleOrNull() ?: 100.0, estItemRate.toDoubleOrNull() ?: 180.0,
                                            estIsGst, estPartPay.toDoubleOrNull() ?: 0.0, estSendWa
                                        )) {
                                            is ApiResult.Success -> {
                                                val d = res.data
                                                estResultMsg = "Created ${d.optString("doc_id")} • Total: ₹${d.optDouble("grand_total", 0.0).toInt()} • WhatsApp: ${if (d.optBoolean("whatsapp_sent")) "Sent" else "Saved"}"
                                                loadDoubtsAndDocs()
                                            }
                                            is ApiResult.Error -> estResultMsg = res.message
                                        }
                                        estBusy = false
                                    }
                                }
                            )
                        }
                    }
                }
                items(gcmDocsList.take(15), key = { it.id }) { doc ->
                    GcmCard {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("${doc.id} (${doc.type})", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                                Text("₹${doc.grandTotal.toInt()} ${if (doc.isGst) "(GST)" else "(Cash)"}", fontWeight = FontWeight.Bold, color = GcmColors.EmeraldText)
                            }
                            Text("${doc.customerName} • ${doc.subtype}", fontSize = 12.sp, color = GcmColors.TextSecondary)
                            if (doc.itemsSummary.isNotBlank()) Text(doc.itemsSummary, fontSize = 12.sp, color = GcmColors.TextMuted)
                        }
                    }
                }
            }
        } else if (subTab == 3) {
            Surface(color = if (livePracticeActive) GcmColors.EmeraldBg else GcmColors.SurfaceTinted) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (livePracticeActive) "Live Customer Call Active" else "Test Customer Call (AI Voice)",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = if (livePracticeActive) GcmColors.EmeraldText else GcmColors.TextPrimary
                        )
                        Text(
                            text = "Status: $voiceState • Auto-replies like a phone call",
                            fontSize = 11.sp,
                            color = GcmColors.TextSecondary
                        )
                    }
                    PrimaryActionButton(
                        text = if (livePracticeActive) "End Call" else "Start Call",
                        icon = if (livePracticeActive) Icons.Rounded.CallEnd else Icons.Rounded.PhoneInTalk,
                        containerColor = if (livePracticeActive) GcmColors.Red else GcmColors.Emerald,
                        onClick = {
                            if (livePracticeActive) {
                                stopAllVoice()
                            } else {
                                livePracticeActive = true
                                startPracticeListeningFn()
                            }
                        }
                    )
                }
            }
        }

        if (liveTranscript.isNotBlank()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GcmColors.AmberBg)
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            ) {
                Text(
                    text = "Hearing: $liveTranscript",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GcmColors.AmberText
                )
            }
        }

        when (subTab) {
            0 -> {
                LazyColumn(
                    state = coachListState,
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (coachMessages.isEmpty()) {
                        item {
                            GcmCard(containerColor = GcmColors.SurfaceTinted, borderColor = GcmColors.Primary.copy(alpha = 0.25f)) {
                                Text("Speak 3-5 minutes non-stop — Zero interruptions!", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    "1. 'Dictate' నొక్కి మీ రూల్స్ మొత్తం చెప్పండి -> 'Done' నొక్కగానే బాక్స్‌లో యాడ్ అవుతుంది.\n2. ఇంకొంచెం చెప్పాలంటే మళ్ళీ 'Dictate' నొక్కండి — పాత టెక్స్ట్ పోకుండా దాని కిందే యాడ్ అవుతుంది!\n3. మొత్తం అయ్యాక Send నొక్కండి.",
                                    fontSize = 12.sp,
                                    color = GcmColors.TextSecondary
                                )
                            }
                        }
                    }

                    items(coachMessages) { (role, msg) ->
                        GcmCard(containerColor = if (role == "user") GcmColors.Surface else GcmColors.SurfaceTinted) {
                            Text(if (role == "user") "You (Owner)" else "Lalitha (GCM Coach)", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = GcmColors.Primary)
                            Spacer(Modifier.height(4.dp))
                            Text(msg, fontSize = 14.sp, color = GcmColors.TextPrimary)
                        }
                    }

                    if (suggestedRule.isNotBlank()) {
                        item {
                            GcmCard(
                                borderColor = (if (isDraftFinal) GcmColors.Emerald else GcmColors.Amber).copy(alpha = 0.55f)
                            ) {
                                StatusPill(
                                    text = if (isDraftFinal) "Final Draft Ready to Save" else "Draft in Progress (Answer doubts first)",
                                    tone = if (isDraftFinal) PillTone.SUCCESS else PillTone.WARNING
                                )
                                Spacer(Modifier.height(8.dp))
                                OutlinedTextField(
                                    value = suggestedTitle,
                                    onValueChange = { suggestedTitle = it },
                                    label = { Text("Rule Title") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(Modifier.height(8.dp))
                                OutlinedTextField(
                                    value = suggestedRule,
                                    onValueChange = { suggestedRule = it },
                                    label = { Text("Complete AI Behavior / Rule") },
                                    modifier = Modifier.fillMaxWidth(),
                                    minLines = 3
                                )
                                Spacer(Modifier.height(10.dp))
                                PrimaryActionButton(
                                    text = if (isDraftFinal) "Approve & Save Final Rule" else "Save Draft Early",
                                    icon = Icons.Rounded.Publish,
                                    containerColor = if (isDraftFinal) GcmColors.Emerald else GcmColors.Amber,
                                    modifier = Modifier.fillMaxWidth(),
                                    onClick = {
                                        scope.launch {
                                            val titleToSave = suggestedTitle.ifBlank { "Owner Coaching Rule" }
                                            val langCode = if (selectedLang.startsWith("te")) "te" else "en"
                                            api.saveAndApproveLesson(titleToSave, langCode, suggestedRule)
                                            api.publishBundle()
                                            api.archiveActiveCoachTopic(titleToSave)
                                            suggestedTitle = ""
                                            suggestedRule = ""
                                            isDraftFinal = false
                                            coachMessages = emptyList()
                                            statusBanner = "Rule saved & moved to Archive! Ready for next topic."
                                            loadOverview()
                                        }
                                    }
                                )
                            }
                        }
                    }

                    if (archivedTopics.isNotEmpty()) {
                        item {
                            Spacer(Modifier.height(6.dp))
                            SectionHeader("Saved Training Topics Archive", "Tap Reopen to edit any completed topic")
                        }
                        items(archivedTopics, key = { it.topicId }) { arch ->
                            GcmCard(contentPadding = PaddingValues(12.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(arch.topicTitle, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("${arch.turns} turns • ${arch.archivedAt}", fontSize = 11.sp, color = GcmColors.TextMuted)
                                    }
                                    SecondaryTonalButton(
                                        text = "Reopen",
                                        icon = Icons.Rounded.Restore,
                                        onClick = {
                                            scope.launch {
                                                api.reopenCoachTopic(arch.topicId)
                                                loadOverview()
                                            }
                                        }
                                    )
                                }
                            }
                        }
                    }
                }

                Surface(color = GcmColors.Surface, shadowElevation = 4.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = coachInput,
                            onValueChange = { coachInput = it },
                            placeholder = { Text("Dictated speech appends here... Edit & Send") },
                            minLines = 3,
                            maxLines = 6,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp)
                        )
                        IconButton(
                            onClick = {
                                if (isRecordingAudio || coachBusy) return@IconButton
                                val text = coachInput.trim()
                                if (text.isNotBlank()) {
                                    sendCoachMessage(text) { coachInput = "" }
                                }
                            },
                            modifier = Modifier.size(48.dp).clip(CircleShape).background(GcmColors.Primary)
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = Color.White)
                        }
                    }
                }
            }

            1 -> {
                LazyColumn(
                    state = practiceListState,
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (practiceTurns.isEmpty()) {
                        item {
                            GcmCard(containerColor = GcmColors.SurfaceTinted) {
                                Text("In-App AI Voice Sandbox", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text("Test your AI as a customer in Telugu/English. Zero live customers touched.", fontSize = 12.sp, color = GcmColors.TextSecondary)
                            }
                        }
                    }

                    items(practiceTurns) { (speaker, msg) ->
                        GcmCard(containerColor = if (speaker == "Customer") GcmColors.Surface else Color(0xFFEFF6FF)) {
                            Text(speaker, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = GcmColors.Primary)
                            Spacer(Modifier.height(4.dp))
                            Text(msg, fontSize = 14.sp)
                            if (speaker != "Customer") {
                                Spacer(Modifier.height(8.dp))
                                SecondaryTonalButton(
                                    text = "Correct This Reply",
                                    icon = Icons.Rounded.Edit,
                                    onClick = {
                                        stopAllVoice()
                                        suggestedTitle = "Practice Correction"
                                        suggestedRule = "Instead of: \"$msg\", respond accurately."
                                        subTab = 0
                                    }
                                )
                            }
                        }
                    }
                }

                Surface(color = GcmColors.Surface, shadowElevation = 4.dp) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        IconButton(
                            onClick = {
                                if (isListening) recognizer?.stopListening() else startPracticeListeningFn()
                            },
                            modifier = Modifier.size(48.dp).clip(CircleShape).background(if (isListening) GcmColors.Red else GcmColors.Primary)
                        ) {
                            Icon(if (isListening) Icons.Rounded.Stop else Icons.Rounded.Mic, contentDescription = "Speak", tint = Color.White)
                        }
                        OutlinedTextField(
                            value = practiceInput,
                            onValueChange = { practiceInput = it },
                            placeholder = { Text("Speak or type as customer...") },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp)
                        )
                        IconButton(
                            onClick = {
                                val text = practiceInput.trim()
                                if (text.isNotBlank()) {
                                    practiceInput = ""
                                    sendPracticeMessage(text)
                                }
                            },
                            modifier = Modifier.size(48.dp).clip(CircleShape).background(GcmColors.Emerald)
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = Color.White)
                        }
                    }
                }
            }

            4 -> {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item {
                        SectionHeader("Approved & Pending Lessons", "Synced with Voice & WhatsApp AI")
                    }
                    items(overview.lessons, key = { it.id }) { lesson ->
                        GcmCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(lesson.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                                StatusPill(
                                    text = lesson.status.uppercase(),
                                    tone = if (lesson.status == "approved") PillTone.SUCCESS else PillTone.WARNING
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(lesson.correctedTranscript, fontSize = 13.sp, color = GcmColors.TextSecondary)
                        }
                    }

                    if (overview.bundles.isNotEmpty()) {
                        item {
                            Spacer(Modifier.height(6.dp))
                            SectionHeader("Prompt Bundle Versions", "Tap rollback if needed")
                        }
                        items(overview.bundles, key = { it.id }) { b ->
                            GcmCard {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${b.version} (${b.status})", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text(b.createdAt, fontSize = 11.sp, color = GcmColors.TextMuted)
                                    }
                                    if (b.version != overview.activeBundleVersion) {
                                        SecondaryTonalButton(
                                            text = "Rollback",
                                            icon = Icons.Rounded.Restore,
                                            onClick = {
                                                scope.launch {
                                                    api.rollbackBundle(b.id)
                                                    statusBanner = "Rolled back to ${b.version}"
                                                    loadOverview()
                                                }
                                            }
                                        )
                                    } else {
                                        StatusPill("ACTIVE", PillTone.SUCCESS, showDot = true)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            5 -> {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item {
                        SectionHeader("Autonomous 24-Agent Self-Learning", "Call recording audits, new doubts & resource alerts")
                    }
                    item {
                        PrimaryActionButton(
                            text = "Audit Pending Recordings & Scan Doubts",
                            icon = Icons.Rounded.Refresh,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                scope.launch {
                                    when (val r = api.triggerPendingRecordingAudit(5)) {
                                        is ApiResult.Success -> {
                                            statusBanner = r.data
                                            loadDoubtsAndDocs()
                                            loadOverview()
                                        }
                                        is ApiResult.Error -> error = r.message
                                    }
                                }
                            }
                        )
                    }
                    item {
                        SecondaryTonalButton(
                            text = "Refresh Self-Learning Report",
                            icon = Icons.Rounded.Refresh,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = { loadDoubtsAndDocs(); loadOverview() }
                        )
                    }
                    if (improvementsList.isEmpty()) {
                        item {
                            GcmCard { Text("No autonomous call reviews yet. Reports appear automatically after every call.", color = GcmColors.TextSecondary) }
                        }
                    } else {
                        items(improvementsList, key = { it.id }) { imp ->
                            val tone = when (imp.status) {
                                "needs_owner_resource" -> PillTone.CRITICAL
                                "clean" -> PillTone.SUCCESS
                                else -> PillTone.INFO
                            }
                            val label = when (imp.status) {
                                "needs_owner_resource" -> "Needs Owner Resource"
                                "clean" -> "Clean Call"
                                else -> if (imp.appliedToAll24) "Applied to 24 Agents" else "Self-Fixed"
                            }
                            GcmCard(
                                borderColor = if (imp.status == "needs_owner_resource") GcmColors.Red else GcmColors.Border
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(imp.callAgentName, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                                    StatusPill(text = label, tone = tone)
                                }
                                if (imp.peerDiscussion.isNotBlank()) {
                                    Spacer(Modifier.height(6.dp))
                                    Text(imp.peerDiscussion, fontSize = 12.sp, color = GcmColors.TextSecondary)
                                }
                                if (imp.selfLearnedRule.isNotBlank()) {
                                    Spacer(Modifier.height(6.dp))
                                    Text("Self-Learned Rule: ${imp.selfLearnedRule}", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = GcmColors.EmeraldText)
                                }
                                if (imp.resourceRequest.isNotBlank()) {
                                    Spacer(Modifier.height(6.dp))
                                    Text("Owner Action Needed: ${imp.resourceRequest}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GcmColors.Red)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (deleteConfirmStep > 0) {
        AlertDialog(
            onDismissRequest = { deleteConfirmStep = 0 },
            title = {
                Text(
                    if (deleteConfirmStep == 1) "Delete Saved Audio?" else "Final Confirmation",
                    fontWeight = FontWeight.Bold
                )
            },
            text = {
                Text(
                    if (deleteConfirmStep == 1)
                        "Are you sure you want to delete your recorded voice note before transcribing?"
                    else
                        "Second check: Permanently delete this saved recording? This cannot be undone."
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    if (deleteConfirmStep == 1) {
                        deleteConfirmStep = 2
                    } else {
                        runCatching { failedAudioFile?.delete() }
                        failedAudioFile = null
                        deleteConfirmStep = 0
                    }
                }) {
                    Text(if (deleteConfirmStep == 1) "Yes, Continue" else "Delete Permanently", color = GcmColors.Red)
                }
            },
            dismissButton = {
                TextButton(onClick = { deleteConfirmStep = 0 }) {
                    Text("Keep Recording")
                }
            }
        )
    }
}
