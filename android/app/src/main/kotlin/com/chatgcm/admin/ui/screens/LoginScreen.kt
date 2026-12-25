package com.chatgcm.admin.ui.screens

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.R
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.AuthSession
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.ui.components.SiriAuraBorderBox
import com.chatgcm.admin.ui.components.SiriAuraRing
import com.chatgcm.admin.ui.components.SiriBlue
import com.chatgcm.admin.ui.components.SiriCyan
import com.chatgcm.admin.ui.components.SiriMagenta
import com.chatgcm.admin.ui.components.SiriViolet
import com.chatgcm.admin.ui.theme.ErrorBanner
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun LoginScreen(
    api: ChatGcmApiClient,
    initialBanner: String? = null,
    onLoggedIn: (AuthSession) -> Unit
) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }

    var challengeId by remember { mutableStateOf<String?>(null) }
    var maskedEmail by remember { mutableStateOf("") }
    var otpCode by remember { mutableStateOf("") }
    var otpSecondsLeft by remember { mutableIntStateOf(600) }
    var forgotMode by remember { mutableStateOf(false) }
    var recEmail by remember { mutableStateOf("") }
    var recChallengeId by remember { mutableStateOf<String?>(null) }
    var recCode by remember { mutableStateOf("") }
    var recNewPass by remember { mutableStateOf("") }
    var okMsg by remember { mutableStateOf<String?>(null) }

    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf(initialBanner) }
    val scope = rememberCoroutineScope()

    val inf = rememberInfiniteTransition(label = "ai_clouds")
    val orbit by inf.animateFloat(
        initialValue = 0f,
        targetValue = 6.28318f,
        animationSpec = infiniteRepeatable(tween(14000, easing = LinearEasing), RepeatMode.Restart),
        label = "cloud_orbit"
    )

    LaunchedEffect(challengeId) {
        if (challengeId != null) {
            otpSecondsLeft = 600
            while (otpSecondsLeft > 0 && challengeId != null) {
                delay(1000)
                otpSecondsLeft -= 1
            }
        }
    }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = Color.White,
        unfocusedTextColor = Color.White,
        focusedContainerColor = Color(0xCC0F172A),
        unfocusedContainerColor = Color(0x990F172A),
        focusedBorderColor = SiriCyan,
        unfocusedBorderColor = Color(0xFF334155),
        focusedLeadingIconColor = SiriCyan,
        unfocusedLeadingIconColor = Color(0xFF94A3B8),
        focusedTrailingIconColor = SiriCyan,
        unfocusedTrailingIconColor = Color(0xFF94A3B8),
        focusedLabelColor = SiriCyan,
        unfocusedLabelColor = Color(0xFF94A3B8)
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF030612))
    ) {
        // Animated 2026-27 Volumetric AI Nebula + Subtle Mesh Grid
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val c1 = Offset(w * 0.22f + cos(orbit) * w * 0.14f, h * 0.16f + sin(orbit) * h * 0.08f)
            val c2 = Offset(w * 0.78f + sin(orbit) * w * 0.14f, h * 0.84f + cos(orbit) * h * 0.08f)
            val c3 = Offset(w * 0.80f + cos(orbit + 2f) * w * 0.10f, h * 0.26f + sin(orbit + 1f) * h * 0.10f)
            val c4 = Offset(w * 0.20f + sin(orbit + 3f) * w * 0.10f, h * 0.74f + cos(orbit + 2f) * h * 0.08f)

            drawCircle(Brush.radialGradient(listOf(SiriCyan.copy(alpha = 0.36f), Color.Transparent), center = c1, radius = w * 0.65f), radius = w * 0.65f, center = c1)
            drawCircle(Brush.radialGradient(listOf(SiriViolet.copy(alpha = 0.42f), Color.Transparent), center = c2, radius = w * 0.70f), radius = w * 0.70f, center = c2)
            drawCircle(Brush.radialGradient(listOf(SiriBlue.copy(alpha = 0.40f), Color.Transparent), center = c3, radius = w * 0.56f), radius = w * 0.56f, center = c3)
            drawCircle(Brush.radialGradient(listOf(SiriMagenta.copy(alpha = 0.28f), Color.Transparent), center = c4, radius = w * 0.52f), radius = w * 0.52f, center = c4)

            val step = w / 8f
            var x = step
            while (x < w) {
                drawLine(Color.White.copy(alpha = 0.03f), Offset(x, 0f), Offset(x, h), strokeWidth = 1f)
                x += step
            }
            var y = step
            while (y < h) {
                drawLine(Color.White.copy(alpha = 0.03f), Offset(0f, y), Offset(w, y), strokeWidth = 1f)
                y += step
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            // Clean Monochrome B&W Emblem + Pure White Wordmark (No gradient)
            SiriAuraRing(active = true, strokeWidth = 2.5.dp, modifier = Modifier.size(78.dp)) {
                Box(
                    modifier = Modifier
                        .size(66.dp)
                        .clip(CircleShape)
                        .background(Color.White)
                        .padding(15.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.ic_launcher_fg_img),
                        contentDescription = "ChatGCM",
                        colorFilter = ColorFilter.tint(Color.Black),
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            Spacer(Modifier.height(14.dp))

            Image(
                painter = painterResource(id = R.drawable.gcm_full_logo),
                contentDescription = "ChatGCM",
                colorFilter = ColorFilter.tint(Color.White),
                modifier = Modifier
                    .fillMaxWidth(0.56f)
                    .height(46.dp)
            )

            Spacer(Modifier.height(6.dp))

            Surface(
                color = Color(0xFF10B981).copy(alpha = 0.14f),
                shape = RoundedCornerShape(50),
                modifier = Modifier.border(1.dp, Color(0xFF10B981).copy(alpha = 0.35f), RoundedCornerShape(50))
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(Color(0xFF10B981)))
                    Spacer(Modifier.width(7.dp))
                    Text(
                        text = "24 AI Agents & Voice Bridge Ready",
                        color = Color(0xFF6EE7B7),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            Spacer(Modifier.height(22.dp))

            SiriAuraBorderBox(
                active = true,
                cornerRadius = 28.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Surface(
                    color = Color(0xE6091126),
                    shape = RoundedCornerShape(26.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 22.dp, vertical = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = when {
                                forgotMode -> "Recover Access"
                                challengeId != null -> "Verify Identity"
                                else -> "Command Center Login"
                            },
                            color = Color.White,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = when {
                                forgotMode -> "Reset your ChatGCM administrator credentials"
                                challengeId != null -> "Enter the 6-digit OTP sent to ${maskedEmail.ifBlank { "your email" }}"
                                else -> "Sign in to manage calls, WhatsApp, quotes & AI"
                            },
                            color = Color(0xFF94A3B8),
                            fontSize = 12.5.sp,
                            textAlign = TextAlign.Center
                        )

                        Spacer(Modifier.height(16.dp))

                        if (!errorMsg.isNullOrBlank()) {
                            ErrorBanner(errorMsg!!)
                            Spacer(Modifier.height(12.dp))
                        }
                        if (!okMsg.isNullOrBlank()) {
                            Surface(
                                color = Color(0xFF065F46).copy(alpha = 0.35f),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(1.dp, Color(0xFF10B981).copy(alpha = 0.45f), RoundedCornerShape(12.dp))
                            ) {
                                Text(
                                    okMsg!!,
                                    color = Color(0xFF6EE7B7),
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            Spacer(Modifier.height(12.dp))
                        }

                        if (forgotMode) {
                            if (recChallengeId == null) {
                                OutlinedTextField(
                                    value = recEmail,
                                    onValueChange = { recEmail = it; errorMsg = null },
                                    label = { Text("Registered Admin Email") },
                                    leadingIcon = { Icon(Icons.Rounded.Email, contentDescription = null) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(16.dp)
                                )
                                Spacer(Modifier.height(16.dp))
                                GradientCtaButton(
                                    text = "Send Recovery Code",
                                    loading = loading,
                                    brush = Brush.horizontalGradient(listOf(SiriCyan, SiriBlue, SiriViolet))
                                ) {
                                    loading = true; errorMsg = null
                                    scope.launch {
                                        when (val r = api.requestForgotRecovery(recEmail)) {
                                            is ApiResult.Success -> recChallengeId = r.data
                                            is ApiResult.Error -> errorMsg = r.message
                                        }
                                        loading = false
                                    }
                                }
                            } else {
                                OutlinedTextField(
                                    value = recCode,
                                    onValueChange = { recCode = it.filter { c -> c.isDigit() }.take(6); errorMsg = null },
                                    label = { Text("6-Digit Recovery Code") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(16.dp)
                                )
                                Spacer(Modifier.height(12.dp))
                                OutlinedTextField(
                                    value = recNewPass,
                                    onValueChange = { recNewPass = it; errorMsg = null },
                                    label = { Text("New Password (min 6 chars)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(16.dp)
                                )
                                Spacer(Modifier.height(16.dp))
                                GradientCtaButton(
                                    text = "Update Password",
                                    loading = loading,
                                    brush = Brush.horizontalGradient(listOf(Color(0xFF10B981), Color(0xFF059669)))
                                ) {
                                    loading = true; errorMsg = null
                                    scope.launch {
                                        when (val r = api.resetPasswordWithCode(recChallengeId!!, recCode, recNewPass)) {
                                            is ApiResult.Success -> {
                                                username = r.data
                                                okMsg = "Password updated! Your username is ${r.data}."
                                                forgotMode = false; recChallengeId = null; recCode = ""; recNewPass = ""
                                            }
                                            is ApiResult.Error -> errorMsg = r.message
                                        }
                                        loading = false
                                    }
                                }
                            }
                            TextButton(onClick = { forgotMode = false; recChallengeId = null; errorMsg = null }) {
                                Text("← Back to Sign In", color = SiriCyan, fontSize = 13.sp)
                            }
                        } else if (challengeId == null) {
                            OutlinedTextField(
                                value = username,
                                onValueChange = { username = it; errorMsg = null },
                                label = { Text("Username") },
                                leadingIcon = { Icon(Icons.Rounded.Person, contentDescription = null) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                colors = fieldColors,
                                shape = RoundedCornerShape(16.dp)
                            )

                            Spacer(Modifier.height(12.dp))

                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it; errorMsg = null },
                                label = { Text("Password") },
                                leadingIcon = { Icon(Icons.Rounded.Lock, contentDescription = null) },
                                trailingIcon = {
                                    IconButton(onClick = { showPassword = !showPassword }) {
                                        Icon(
                                            if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                            contentDescription = null
                                        )
                                    }
                                },
                                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                colors = fieldColors,
                                shape = RoundedCornerShape(16.dp)
                            )

                            Spacer(Modifier.height(20.dp))

                            GradientCtaButton(
                                text = "Sign In to Workspace",
                                loading = loading,
                                brush = Brush.horizontalGradient(listOf(SiriCyan, SiriBlue, SiriViolet))
                            ) {
                                if (username.isBlank() || password.isBlank()) {
                                    errorMsg = "Enter username and password"
                                    return@GradientCtaButton
                                }
                                loading = true
                                errorMsg = null
                                scope.launch {
                                    when (val res = api.requestLoginOtp(username, password)) {
                                        is ApiResult.Success -> {
                                            challengeId = res.data.challengeId
                                            maskedEmail = res.data.maskedEmail
                                            otpCode = ""
                                        }
                                        is ApiResult.Error -> errorMsg = res.message
                                    }
                                    loading = false
                                }
                            }

                            Spacer(Modifier.height(4.dp))

                            TextButton(onClick = { forgotMode = true; errorMsg = null; okMsg = null }) {
                                Text("Forgot Username or Password?", color = Color(0xFF94A3B8), fontSize = 12.5.sp)
                            }
                        } else {
                            OutlinedTextField(
                                value = otpCode,
                                onValueChange = {
                                    otpCode = it.filter { ch -> ch.isDigit() }.take(6)
                                    errorMsg = null
                                },
                                label = { Text("6-Digit Verification Code") },
                                leadingIcon = { Icon(Icons.Rounded.Email, contentDescription = null) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                colors = fieldColors,
                                shape = RoundedCornerShape(16.dp)
                            )

                            Spacer(Modifier.height(10.dp))

                            val mins = otpSecondsLeft / 60
                            val secs = otpSecondsLeft % 60
                            Text(
                                text = if (otpSecondsLeft > 0) "Code expires in %02d:%02d".format(mins, secs) else "OTP expired — tap Resend",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (otpSecondsLeft > 0) SiriCyan else Color(0xFFF87171)
                            )

                            Spacer(Modifier.height(16.dp))

                            GradientCtaButton(
                                text = "Verify & Launch",
                                loading = loading,
                                brush = Brush.horizontalGradient(listOf(Color(0xFF10B981), Color(0xFF059669)))
                            ) {
                                if (otpCode.length != 6) {
                                    errorMsg = "Enter all 6 digits of the Email OTP"
                                    return@GradientCtaButton
                                }
                                loading = true
                                errorMsg = null
                                scope.launch {
                                    when (val res = api.verifyLoginOtp(challengeId!!, otpCode)) {
                                        is ApiResult.Success -> onLoggedIn(res.data)
                                        is ApiResult.Error -> errorMsg = res.message
                                    }
                                    loading = false
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                TextButton(onClick = { challengeId = null; otpCode = ""; errorMsg = null }) {
                                    Text("← Back", color = Color(0xFF94A3B8))
                                }
                                TextButton(onClick = {
                                    scope.launch {
                                        when (val r = api.resendLoginOtp(challengeId!!)) {
                                            is ApiResult.Success -> {
                                                otpSecondsLeft = 600
                                                errorMsg = null
                                            }
                                            is ApiResult.Error -> errorMsg = r.message
                                        }
                                    }
                                }) {
                                    Text("Resend OTP", color = SiriCyan)
                                }
                            }
                        }

                        Spacer(Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center
                        ) {
                            Icon(Icons.Rounded.Shield, contentDescription = null, tint = Color(0xFF64748B), modifier = Modifier.size(13.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = "Encrypted Enterprise Session • GCM Enterprises",
                                fontSize = 11.sp,
                                color = Color(0xFF64748B)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GradientCtaButton(
    text: String,
    loading: Boolean,
    brush: Brush,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(brush)
            .clickable(enabled = !loading) { onClick() },
        contentAlignment = Alignment.Center
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, modifier = Modifier.size(22.dp), strokeWidth = 2.2.dp)
        } else {
            Text(text = text, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp, letterSpacing = 0.3.sp)
        }
    }
}
