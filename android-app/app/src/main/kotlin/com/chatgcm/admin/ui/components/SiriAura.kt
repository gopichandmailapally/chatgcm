package com.chatgcm.admin.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

val SiriCyan = Color(0xFF00E5FF)
val SiriBlue = Color(0xFF2563EB)
val SiriViolet = Color(0xFF7C3AED)
val SiriMagenta = Color(0xFFD946EF)

@Composable
fun SiriAuraRing(
    active: Boolean,
    modifier: Modifier = Modifier,
    strokeWidth: Dp = 4.dp,
    content: @Composable BoxScope.() -> Unit
) {
    val inf = rememberInfiniteTransition(label = "siri_ring")
    val angle by inf.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.95f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (active) 1800 else 5500, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "siri_angle"
    )
    val pulse by inf.animateFloat(
        initialValue = if (active) 0.72f else 0.25f,
        targetValue = if (active) 1.0f else 0.45f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1100),
            repeatMode = RepeatMode.Reverse
        ),
        label = "siri_pulse"
    )

    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.matchParentSize()) {
            val radius = size.minDimension / 2f
            val center = Offset(size.width / 2f, size.height / 2f)
            val colors = listOf(
                SiriCyan.copy(alpha = pulse),
                SiriBlue.copy(alpha = pulse),
                SiriViolet.copy(alpha = pulse),
                SiriMagenta.copy(alpha = pulse),
                SiriCyan.copy(alpha = pulse)
            )
            rotate(degrees = angle, pivot = center) {
                drawCircle(
                    brush = Brush.sweepGradient(colors = colors, center = center),
                    radius = radius - strokeWidth.toPx() / 2f,
                    style = Stroke(width = strokeWidth.toPx(), cap = StrokeCap.Round)
                )
            }
        }
        content()
    }
}

@Composable
fun SiriAuraBorderBox(
    active: Boolean,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 18.dp,
    content: @Composable BoxScope.() -> Unit
) {
    if (!active) {
        Box(modifier = modifier, content = content)
        return
    }
    val inf = rememberInfiniteTransition(label = "siri_box")
    val angle by inf.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.95f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2400),
            repeatMode = RepeatMode.Reverse
        ),
        label = "siri_box_angle"
    )
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            .background(
                Brush.linearGradient(
                    colors = listOf(SiriCyan.copy(alpha = angle), SiriBlue.copy(alpha = angle), SiriViolet.copy(alpha = angle), SiriMagenta.copy(alpha = angle)),
                    start = Offset.Zero,
                    end = Offset(800f, 800f)
                )
            )
            .padding(2.5.dp)
            .clip(RoundedCornerShape(cornerRadius - 2.dp))
            .background(Color(0xFF0D162E)),
        content = content
    )
}
