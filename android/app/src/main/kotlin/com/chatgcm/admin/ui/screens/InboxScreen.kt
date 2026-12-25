package com.chatgcm.admin.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.data.WaConversation
import com.chatgcm.admin.data.WaMessage
import com.chatgcm.admin.data.WaNote
import com.chatgcm.admin.ui.theme.EmptyStateCard
import com.chatgcm.admin.ui.theme.ErrorBanner
import com.chatgcm.admin.ui.theme.GcmCard
import com.chatgcm.admin.ui.theme.GcmColors
import com.chatgcm.admin.ui.theme.PillTone
import com.chatgcm.admin.ui.theme.PrimaryActionButton
import com.chatgcm.admin.ui.theme.SkeletonCard
import com.chatgcm.admin.ui.theme.StatusPill
import kotlinx.coroutines.launch

@Composable
fun InboxScreen(
    api: ChatGcmApiClient,
    initialPhone: String? = null,
    onConsumeInitialPhone: () -> Unit = {},
    onUnauthorized: () -> Unit
) {
    var conversations by remember { mutableStateOf<List<WaConversation>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf("All") }
    var activePhone by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun loadList() {
        loading = true
        error = null
        scope.launch {
            when (val res = api.fetchConversations()) {
                is ApiResult.Success -> {
                    conversations = res.data
                    loading = false
                }
                is ApiResult.Error -> {
                    if (res.unauthorized) onUnauthorized()
                    else error = res.message
                    loading = false
                }
            }
        }
    }

    LaunchedEffect(Unit) { loadList() }
    LaunchedEffect(initialPhone) {
        if (!initialPhone.isNullOrBlank()) {
            activePhone = initialPhone
            onConsumeInitialPhone()
        }
    }

    val openConv = activePhone?.let { phone ->
        conversations.find { it.phone == phone } ?: WaConversation(phone = phone, customerName = phone, lastMessage = "", lastTimestamp = "")
    }

    if (openConv != null) {
        BackHandler { activePhone = null }
        ConversationDetailScreen(
            api = api,
            conversation = openConv,
            onBack = {
                activePhone = null
                loadList()
            },
            onUnauthorized = onUnauthorized
        )
        return
    }

    val filtered = remember(conversations, search, selectedFilter) {
        conversations.filter { c ->
            val matchesSearch = search.isBlank() ||
                c.customerName.contains(search, true) ||
                c.phone.contains(search, true) ||
                c.lastMessage.contains(search, true)
            val matchesFilter = when (selectedFilter) {
                "AI Active" -> !c.isHumanTakeover
                "Human" -> c.isHumanTakeover
                "Unread" -> c.unreadCount > 0
                else -> true
            }
            matchesSearch && matchesFilter
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("WhatsApp Inbox", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = GcmColors.TextPrimary)
                        Text("+91 99123 99334 • Meta Cloud API Live", fontSize = 12.sp, color = GcmColors.EmeraldText)
                    }
                    IconButton(onClick = { loadList() }) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = GcmColors.Primary)
                    }
                }
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Search customer or phone...") },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GcmColors.Primary,
                        unfocusedBorderColor = GcmColors.Border,
                        focusedContainerColor = GcmColors.SurfaceSubtle,
                        unfocusedContainerColor = GcmColors.SurfaceSubtle
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(listOf("All", "AI Active", "Human", "Unread")) { filter ->
                        FilterChip(
                            selected = selectedFilter == filter,
                            onClick = { selectedFilter = filter },
                            label = { Text(filter, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = GcmColors.SurfaceTinted,
                                selectedLabelColor = GcmColors.PrimaryDark
                            )
                        )
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (!error.isNullOrBlank()) {
                item { ErrorBanner(error!!, onRetry = { loadList() }) }
            }
            if (loading) {
                items(4) { SkeletonCard(86.dp) }
            } else if (filtered.isEmpty()) {
                item {
                    EmptyStateCard(
                        title = "No conversations found",
                        subtitle = "Try clearing filters or refreshing WhatsApp chats.",
                        icon = Icons.Rounded.ChatBubbleOutline,
                        actionLabel = "Refresh",
                        onAction = { loadList() }
                    )
                }
            } else {
                items(filtered, key = { it.phone }) { conv ->
                    GcmCard(onClick = { activePhone = conv.phone }, contentPadding = PaddingValues(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(CircleShape)
                                    .background(GcmColors.SurfaceTinted),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = conv.customerName.firstOrNull()?.uppercase() ?: "C",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 17.sp,
                                    color = GcmColors.Primary
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = conv.customerName.ifBlank { conv.phone },
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    if (conv.unreadCount > 0) {
                                        Box(
                                            modifier = Modifier
                                                .clip(CircleShape)
                                                .background(GcmColors.Primary)
                                                .padding(horizontal = 7.dp, vertical = 2.dp)
                                        ) {
                                            Text("${conv.unreadCount}", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                                Text(
                                    text = conv.lastMessage.ifBlank { conv.phone },
                                    fontSize = 13.sp,
                                    color = GcmColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Spacer(Modifier.height(6.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    StatusPill(
                                        text = if (conv.isHumanTakeover) "Human Takeover" else "AI Auto-Pilot",
                                        tone = if (conv.isHumanTakeover) PillTone.WARNING else PillTone.SUCCESS
                                    )
                                    if (conv.pipelineStage.isNotBlank()) {
                                        StatusPill(text = conv.pipelineStage, tone = PillTone.NEUTRAL)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConversationDetailScreen(
    api: ChatGcmApiClient,
    conversation: WaConversation,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var messages by remember { mutableStateOf<List<WaMessage>>(emptyList()) }
    var notes by remember { mutableStateOf<List<WaNote>>(emptyList()) }
    var isHumanTakeover by remember { mutableStateOf(conversation.isHumanTakeover) }
    var loading by remember { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var noteDraft by remember { mutableStateOf("") }
    var showSheet by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    fun loadThread() {
        scope.launch {
            when (val res = api.fetchConversationMessages(conversation.phone)) {
                is ApiResult.Success -> {
                    messages = res.data.first
                    notes = res.data.second
                    loading = false
                    if (messages.isNotEmpty()) {
                        listState.scrollToItem(messages.size - 1)
                    }
                }
                is ApiResult.Error -> {
                    if (res.unauthorized) onUnauthorized()
                    else error = res.message
                    loading = false
                }
            }
        }
    }

    LaunchedEffect(conversation.phone) { loadThread() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
            .imePadding()
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 2.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = GcmColors.TextPrimary)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = conversation.customerName.ifBlank { conversation.phone },
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(conversation.phone, fontSize = 12.sp, color = GcmColors.TextMuted)
                }
                Surface(
                    shape = RoundedCornerShape(50),
                    color = if (isHumanTakeover) GcmColors.AmberBg else GcmColors.EmeraldBg,
                    modifier = Modifier.clickable {
                        val next = !isHumanTakeover
                        isHumanTakeover = next
                        scope.launch { api.toggleTakeover(conversation.phone, next) }
                    }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Icon(
                            if (isHumanTakeover) Icons.Rounded.Person else Icons.Rounded.SmartToy,
                            contentDescription = null,
                            tint = if (isHumanTakeover) GcmColors.AmberText else GcmColors.EmeraldText,
                            modifier = Modifier.size(15.dp)
                        )
                        Text(
                            if (isHumanTakeover) "Human" else "AI On",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (isHumanTakeover) GcmColors.AmberText else GcmColors.EmeraldText
                        )
                    }
                }
                IconButton(onClick = { showSheet = true }) {
                    Icon(Icons.Rounded.Info, contentDescription = "Details", tint = GcmColors.Primary)
                }
            }
        }

        if (!error.isNullOrBlank()) {
            Box(Modifier.padding(12.dp)) { ErrorBanner(error!!, onRetry = { loadThread() }) }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (loading) {
                items(3) { SkeletonCard(72.dp) }
            } else if (messages.isEmpty()) {
                item {
                    EmptyStateCard(
                        title = "No messages yet",
                        subtitle = "Send a WhatsApp message below to start the thread."
                    )
                }
            } else {
                items(messages, key = { it.id }) { msg ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (msg.isCustomer) Arrangement.Start else Arrangement.End
                    ) {
                        Box(
                            modifier = Modifier
                                .widthIn(max = 290.dp)
                                .clip(
                                    RoundedCornerShape(
                                        topStart = 16.dp,
                                        topEnd = 16.dp,
                                        bottomStart = if (msg.isCustomer) 4.dp else 16.dp,
                                        bottomEnd = if (msg.isCustomer) 16.dp else 4.dp
                                    )
                                )
                                .background(if (msg.isCustomer) GcmColors.Surface else Color(0xFF0D2820))
                                .border(
                                    1.dp,
                                    if (msg.isCustomer) GcmColors.Border else GcmColors.Emerald.copy(alpha = 0.45f),
                                    RoundedCornerShape(16.dp)
                                )
                                .padding(horizontal = 13.dp, vertical = 10.dp)
                        ) {
                            Column {
                                Text(
                                    text = msg.sender,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (msg.isCustomer) GcmColors.Primary else GcmColors.Emerald
                                )
                                Spacer(Modifier.height(3.dp))
                                Text(
                                    text = msg.text,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    color = if (msg.isCustomer) GcmColors.TextPrimary else Color(0xFFF1F5F9)
                                )
                                if (msg.timestamp.isNotBlank()) {
                                    Spacer(Modifier.height(4.dp))
                                    Text(
                                        msg.timestamp,
                                        fontSize = 10.sp,
                                        color = if (msg.isCustomer) GcmColors.TextMuted else Color(0xFF94A3B8)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Surface(color = GcmColors.Surface, shadowElevation = 4.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Type WhatsApp reply...") },
                    maxLines = 3,
                    shape = RoundedCornerShape(16.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GcmColors.Primary,
                        unfocusedBorderColor = GcmColors.Border
                    ),
                    modifier = Modifier.weight(1f)
                )
                IconButton(
                    onClick = {
                        val text = draft.trim()
                        if (text.isBlank() || sending) return@IconButton
                        sending = true
                        scope.launch {
                            when (val res = api.sendWhatsAppMessage(conversation.phone, text)) {
                                is ApiResult.Success -> {
                                    draft = ""
                                    loadThread()
                                }
                                is ApiResult.Error -> error = res.message
                            }
                            sending = false
                        }
                    },
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(GcmColors.Emerald)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = Color.White)
                }
            }
        }
    }

    if (showSheet) {
        ModalBottomSheet(onDismissRequest = { showSheet = false }, containerColor = GcmColors.Surface) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Customer Overview", fontSize = 18.sp, fontWeight = FontWeight.Bold)
                GcmCard(containerColor = GcmColors.SurfaceSubtle) {
                    Text("Name: ${conversation.customerName.ifBlank { "Customer" }}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text("Phone: ${conversation.phone}", fontSize = 13.sp, color = GcmColors.TextSecondary)
                    Text("Stage: ${conversation.pipelineStage} • Assigned: ${conversation.assignedStaff}", fontSize = 13.sp, color = GcmColors.TextSecondary)
                    if (conversation.product.isNotBlank()) {
                        Text("Interest: ${conversation.product} (${conversation.sft.ifBlank { "Pending SFT" }})", fontSize = 13.sp, color = GcmColors.PrimaryDark)
                    }
                    if (conversation.originSite.isNotBlank()) {
                        Text("Origin: ${conversation.originSite}", fontSize = 12.sp, color = GcmColors.TextMuted)
                    }
                }

                Text("Confidential Team Notes", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                notes.forEach { n ->
                    GcmCard(containerColor = GcmColors.AmberBg, borderColor = GcmColors.Amber.copy(alpha = 0.3f), contentPadding = PaddingValues(10.dp)) {
                        Text(n.note, fontSize = 13.sp, color = GcmColors.TextPrimary)
                        Text("${n.author} • ${n.createdAt}", fontSize = 11.sp, color = GcmColors.TextMuted)
                    }
                }
                OutlinedTextField(
                    value = noteDraft,
                    onValueChange = { noteDraft = it },
                    placeholder = { Text("Add private handover or site visit note...") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
                PrimaryActionButton(
                    text = "Save Team Note",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val txt = noteDraft.trim()
                        if (txt.isBlank()) return@PrimaryActionButton
                        scope.launch {
                            api.addInternalNote(conversation.phone, txt)
                            noteDraft = ""
                            loadThread()
                        }
                    }
                )
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}
