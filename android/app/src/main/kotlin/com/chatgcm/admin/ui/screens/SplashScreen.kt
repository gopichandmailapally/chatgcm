package com.chatgcm.admin.ui.screens

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.R
import com.chatgcm.admin.ui.components.SiriAuraRing
import com.chatgcm.admin.ui.components.SiriBlue
import com.chatgcm.admin.ui.components.SiriCyan
import com.chatgcm.admin.ui.components.SiriMagenta
import com.chatgcm.admin.ui.components.SiriViolet
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun SplashScreen(onFinished: () -> Unit) {
    var targetProgress by remember { mutableFloatStateOf(0.14f) }
    var statusLabel by remember { mutableStateOf("Initializing AI Command Core...") }
    var visibleAlpha by remember { mutableFloatStateOf(0f) }

    val progress by animateFloatAsState(
        targetValue = targetProgress,
        animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing),
        label = "splash_progress"
    )
    val fadeIn by animateFloatAsState(
        targetValue = visibleAlpha,
        animationSpec = tween(durationMillis = 600),
        label = "splash_fade"
    )

    val inf = rememberInfiniteTransition(label = "neural_bg")
    val drift by inf.animateFloat(
        initialValue = 0f,
        targetValue = 6.28318f,
        animationSpec = infiniteRepeatable(tween(9500, easing = LinearEasing)),
        label = "neural_drift"
    )

    LaunchedEffect(Unit) {
        visibleAlpha = 1f
        delay(500)
        targetProgress = 0.48f
        statusLabel = "Connecting 24 Agents & Exotel Voice..."
        delay(750)
        targetProgress = 0.84f
        statusLabel = "Syncing WhatsApp, Pricing & Live Audits..."
        delay(700)
        targetProgress = 1.0f
        statusLabel = "Enterprise AI Workspace Ready"
        delay(450)
        onFinished()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF030612))
    ) {
        // Volumetric Aurora + Neural Constellation Canvas
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val orb1 = Offset(w * 0.25f + cos(drift) * w * 0.1f, h * 0.22f + sin(drift) * h * 0.06f)
            val orb2 = Offset(w * 0.78f + sin(drift) * w * 0.1f, h * 0.76f + cos(drift) * h * 0.06f)
            drawCircle(
                brush = Brush.radialGradient(listOf(SiriBlue.copy(alpha = 0.34f), Color.Transparent), center = orb1, radius = w * 0.75f),
                radius = w * 0.75f,
                center = orb1
            )
            drawCircle(
                brush = Brush.radialGradient(listOf(SiriViolet.copy(alpha = 0.34f), Color.Transparent), center = orb2, radius = w * 0.75f),
                radius = w * 0.75f,
                center = orb2
            )

            val pts = listOf(
                Offset(w * 0.14f + cos(drift) * 18f, h * 0.14f + sin(drift) * 14f),
                Offset(w * 0.84f + sin(drift) * 20f, h * 0.13f + cos(drift) * 16f),
                Offset(w * 0.70f + cos(drift + 1f) * 14f, h * 0.25f + sin(drift) * 12f),
                Offset(w * 0.12f + sin(drift + 2f) * 16f, h * 0.80f + cos(drift) * 14f),
                Offset(w * 0.35f + cos(drift + 1.5f) * 18f, h * 0.88f + sin(drift) * 12f),
                Offset(w * 0.86f + sin(drift + 0.7f) * 14f, h * 0.76f + cos(drift) * 18f)
            )
            for (i in pts.indices) {
                for (j in i + 1 until pts.size) {
                    if ((pts[i] - pts[j]).getDistance() < w * 0.45f) {
                        drawLine(color = SiriCyan.copy(alpha = 0.15f), start = pts[i], end = pts[j], strokeWidth = 1.4f)
                    }
                }
                drawCircle(color = SiriCyan.copy(alpha = 0.42f), radius = 4f, center = pts[i])
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 28.dp, vertical = 42.dp)
                .alpha(fadeIn),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Spacer(modifier = Modifier.weight(1f))

            // Clean Monochrome B&W Emblem (Smaller, crisp centered proportions)
            SiriAuraRing(
                active = true,
                strokeWidth = 3.dp,
                modifier = Modifier.size(120.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(100.dp)
                        .clip(CircleShape)
                        .background(Color.White)
                        .padding(22.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.ic_launcher_fg_img),
                        contentDescription = "ChatGCM Icon",
                        colorFilter = ColorFilter.tint(Color.Black),
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            Spacer(modifier = Modifier.height(22.dp))

            Image(
                painter = painterResource(id = R.drawable.gcm_full_logo),
                contentDescription = "ChatGCM",
                colorFilter = ColorFilter.tint(Color.White),
                modifier = Modifier
                    .fillMaxWidth(0.68f)
                    .height(58.dp)
            )

            Spacer(modifier = Modifier.height(8.dp))

            Surface(
                color = SiriCyan.copy(alpha = 0.12f),
                shape = RoundedCornerShape(50),
                modifier = Modifier.border(1.dp, SiriCyan.copy(alpha = 0.35f), RoundedCornerShape(50))
            ) {
                Text(
                    text = "AI ENTERPRISE COMMAND CENTER",
                    color = SiriCyan,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.8.sp,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            Text(
                text = "All Your Companies,\nManaged by One AI",
                color = Color(0xFFE2E8F0),
                fontSize = 19.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                lineHeight = 27.sp
            )

            Spacer(modifier = Modifier.weight(1f))

            // Frosted Glass Live Telemetry Progress Card
            Surface(
                color = Color(0xB30D1730),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(20.dp))
            ) {
                Column(modifier = Modifier.padding(horizontal = 18.dp, vertical = 14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xFF10B981))
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = statusLabel,
                                color = Color(0xFFCBD5E1),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }
                        Text(
                            text = "${(progress * 100).toInt()}%",
                            color = SiriCyan,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(50))
                            .background(Color(0xFF1E293B))
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(progress)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(50))
                                .background(
                                    Brush.horizontalGradient(listOf(SiriCyan, SiriBlue, SiriViolet, SiriMagenta))
                                )
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Text(
                text = "GCM ENTERPRISES • CHATGCM.IN",
                color = Color(0xFF64748B),
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.8.sp
            )
        }
    }
}
