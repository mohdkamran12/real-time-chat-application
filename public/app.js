const state = {
  token: localStorage.getItem("token") || "",
  me: null,
  socket: null,
  users: [],
  groups: [],
  notifications: [],
  activeChat: null,
  typingTimeout: null,
};

const authPanel = document.getElementById("authPanel");
const chatPanel = document.getElementById("chatPanel");
const authMessage = document.getElementById("authMessage");
const usersList = document.getElementById("usersList");
const groupsList = document.getElementById("groupsList");
const notificationsList = document.getElementById("notificationsList");
const messagesContainer = document.getElementById("messagesContainer");
const chatTitle = document.getElementById("chatTitle");
const typingStatus = document.getElementById("typingStatus");
const messageInput = document.getElementById("messageInput");
const currentUserName = document.getElementById("currentUserName");

function setAuthMessage(text, isError = false) {
  authMessage.textContent = text;
  authMessage.style.color = isError ? "#b53a1d" : "#656f7f";
}

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.message || "Request failed");
  }

  return payload;
}

function renderUsers() {
  usersList.innerHTML = "";

  state.users.forEach((user) => {
    const li = document.createElement("li");
    li.className = state.activeChat && state.activeChat.type === "private" && state.activeChat.id === user.id ? "active" : "";

    const status = user.isOnline ? '<span class="online-dot"></span>' : "";
    li.innerHTML = `${status}<strong>${user.name}</strong><br/><small>@${user.username}</small>`;

    li.addEventListener("click", () => selectPrivateChat(user));
    usersList.appendChild(li);
  });
}

function renderGroups() {
  groupsList.innerHTML = "";

  state.groups.forEach((group) => {
    const li = document.createElement("li");
    li.className = state.activeChat && state.activeChat.type === "group" && state.activeChat.id === group._id ? "active" : "";
    li.innerHTML = `<strong>${group.name}</strong><br/><small>${group.members.length} members</small>`;

    li.addEventListener("click", () => selectGroupChat(group));
    groupsList.appendChild(li);
  });
}

function renderNotifications() {
  notificationsList.innerHTML = "";

  state.notifications.forEach((notification) => {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${notification.isRead ? "Read" : "New"}</strong><br/><small>${notification.text}</small>`;

    if (!notification.isRead) {
      li.addEventListener("click", async () => {
        try {
          const updated = await api(`/api/notifications/${notification._id}/read`, { method: "PATCH" });
          const idx = state.notifications.findIndex((n) => n._id === updated._id);
          if (idx > -1) {
            state.notifications[idx] = updated;
            renderNotifications();
          }
        } catch (error) {
          console.error(error);
        }
      });
    }

    notificationsList.appendChild(li);
  });
}

function renderMessages(messages) {
  messagesContainer.innerHTML = "";

  messages.forEach((message) => {
    appendMessage(message);
  });

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function appendMessage(message, isGroupPayload = false) {
  const bubble = document.createElement("div");
  const senderId = typeof message.sender === "object" ? message.sender._id : message.sender;
  const senderName = typeof message.sender === "object" ? message.sender.name : "Unknown";

  bubble.className = `bubble ${senderId === state.me.id ? "mine" : "theirs"}`;

  const text = document.createElement("div");
  text.textContent = message.content;

  const meta = document.createElement("div");
  meta.className = "bubble-meta";
  const date = new Date(message.createdAt);
  meta.textContent = `${isGroupPayload && senderId !== state.me.id ? senderName + " · " : ""}${date.toLocaleTimeString()}`;

  bubble.appendChild(text);
  bubble.appendChild(meta);
  messagesContainer.appendChild(bubble);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

async function loadUsers() {
  state.users = await api("/api/users");
  renderUsers();
}

async function loadGroups() {
  state.groups = await api("/api/groups");
  renderGroups();
}

async function loadNotifications() {
  state.notifications = await api("/api/notifications");
  renderNotifications();
}

async function selectPrivateChat(user) {
  state.activeChat = {
    type: "private",
    id: user.id,
    label: `${user.name}${user.isOnline ? " (online)" : ""}`,
  };

  chatTitle.textContent = state.activeChat.label;
  renderUsers();
  renderGroups();

  const history = await api(`/api/messages/${user.id}`);
  renderMessages(history);
}

async function selectGroupChat(group) {
  state.activeChat = {
    type: "group",
    id: group._id,
    label: `${group.name} (group)`,
  };

  chatTitle.textContent = state.activeChat.label;
  renderUsers();
  renderGroups();

  const history = await api(`/api/groups/${group._id}/messages`);
  renderMessages(history);

  if (state.socket) {
    state.socket.emit("group:join", { groupId: group._id });
  }
}

function connectSocket() {
  state.socket = io({ auth: { token: state.token } });

  state.socket.on("connect", () => {
    console.log("Socket connected");
  });

  state.socket.on("presence:snapshot", (onlineIds) => {
    state.users = state.users.map((u) => ({ ...u, isOnline: onlineIds.includes(u.id) }));
    renderUsers();
  });

  state.socket.on("presence:update", ({ userId, isOnline, lastSeen }) => {
    state.users = state.users.map((u) =>
      u.id === userId ? { ...u, isOnline, lastSeen: lastSeen || u.lastSeen } : u
    );
    renderUsers();
  });

  state.socket.on("private:message", (message) => {
    const senderId = typeof message.sender === "object" ? message.sender._id : message.sender;
    const recipientId = typeof message.recipient === "object" ? message.recipient._id : message.recipient;

    if (
      state.activeChat &&
      state.activeChat.type === "private" &&
      ((senderId === state.activeChat.id && recipientId === state.me.id) ||
        (senderId === state.me.id && recipientId === state.activeChat.id))
    ) {
      appendMessage(message);
    }
  });

  state.socket.on("group:message", ({ groupId, message }) => {
    if (state.activeChat && state.activeChat.type === "group" && state.activeChat.id === groupId) {
      appendMessage(message, true);
    }
  });

  state.socket.on("private:typing", ({ fromUserId, isTyping }) => {
    if (state.activeChat && state.activeChat.type === "private" && state.activeChat.id === fromUserId) {
      typingStatus.textContent = isTyping ? "Typing..." : "";
    }
  });

  state.socket.on("group:typing", ({ groupId, fromUserId, isTyping }) => {
    if (state.activeChat && state.activeChat.type === "group" && state.activeChat.id === groupId) {
      const member = state.users.find((u) => u.id === fromUserId);
      typingStatus.textContent = isTyping ? `${member ? member.name : "Someone"} is typing...` : "";
    }
  });

  state.socket.on("notification:new", (notification) => {
    state.notifications.unshift(notification);
    renderNotifications();
  });

  state.socket.on("group:new", (group) => {
    if (!state.groups.find((g) => g._id === group._id)) {
      state.groups.unshift(group);
      renderGroups();
    }
  });
}

function showChatUI() {
  authPanel.classList.add("hidden");
  chatPanel.classList.remove("hidden");
}

function showAuthUI() {
  chatPanel.classList.add("hidden");
  authPanel.classList.remove("hidden");
}

async function bootstrap() {
  if (!state.token) {
    showAuthUI();
    return;
  }

  try {
    const me = await api("/api/auth/me");
    state.me = me;
    currentUserName.textContent = me.name;

    showChatUI();
    connectSocket();
    await Promise.all([loadUsers(), loadGroups(), loadNotifications()]);
  } catch (error) {
    localStorage.removeItem("token");
    state.token = "";
    setAuthMessage("Session expired. Please login again.", true);
    showAuthUI();
  }
}

document.getElementById("showLogin").addEventListener("click", () => {
  document.getElementById("showLogin").classList.add("active");
  document.getElementById("showRegister").classList.remove("active");
  document.getElementById("loginForm").classList.remove("hidden");
  document.getElementById("registerForm").classList.add("hidden");
});

document.getElementById("showRegister").addEventListener("click", () => {
  document.getElementById("showRegister").classList.add("active");
  document.getElementById("showLogin").classList.remove("active");
  document.getElementById("registerForm").classList.remove("hidden");
  document.getElementById("loginForm").classList.add("hidden");
});

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  try {
    const username = document.getElementById("loginUsername").value.trim();
    const password = document.getElementById("loginPassword").value;

    const result = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });

    state.token = result.token;
    state.me = result.user;
    localStorage.setItem("token", result.token);
    currentUserName.textContent = result.user.name;

    setAuthMessage("Login successful");
    showChatUI();
    connectSocket();
    await Promise.all([loadUsers(), loadGroups(), loadNotifications()]);
  } catch (error) {
    setAuthMessage(error.message, true);
  }
});

document.getElementById("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  try {
    const name = document.getElementById("registerName").value.trim();
    const username = document.getElementById("registerUsername").value.trim();
    const password = document.getElementById("registerPassword").value;

    const result = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, username, password }),
    });

    state.token = result.token;
    state.me = result.user;
    localStorage.setItem("token", result.token);
    currentUserName.textContent = result.user.name;

    setAuthMessage("Registration successful");
    showChatUI();
    connectSocket();
    await Promise.all([loadUsers(), loadGroups(), loadNotifications()]);
  } catch (error) {
    setAuthMessage(error.message, true);
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  localStorage.removeItem("token");
  state.token = "";
  state.me = null;

  if (state.socket) {
    state.socket.disconnect();
    state.socket = null;
  }

  state.users = [];
  state.groups = [];
  state.notifications = [];
  state.activeChat = null;
  messagesContainer.innerHTML = "";
  chatTitle.textContent = "Select a conversation";

  showAuthUI();
});

document.getElementById("messageForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const content = messageInput.value.trim();

  if (!content || !state.activeChat) {
    return;
  }

  if (state.activeChat.type === "private") {
    state.socket.emit("private:send", { toUserId: state.activeChat.id, content });
  } else {
    state.socket.emit("group:send", { groupId: state.activeChat.id, content });
  }

  messageInput.value = "";
  typingStatus.textContent = "";
});

messageInput.addEventListener("input", () => {
  if (!state.activeChat || !state.socket) {
    return;
  }

  if (state.activeChat.type === "private") {
    state.socket.emit("private:typing", { toUserId: state.activeChat.id, isTyping: true });
  } else {
    state.socket.emit("group:typing", { groupId: state.activeChat.id, isTyping: true });
  }

  if (state.typingTimeout) {
    clearTimeout(state.typingTimeout);
  }

  state.typingTimeout = setTimeout(() => {
    if (!state.activeChat || !state.socket) {
      return;
    }

    if (state.activeChat.type === "private") {
      state.socket.emit("private:typing", { toUserId: state.activeChat.id, isTyping: false });
    } else {
      state.socket.emit("group:typing", { groupId: state.activeChat.id, isTyping: false });
    }
  }, 650);
});

document.getElementById("createGroupBtn").addEventListener("click", async () => {
  const name = window.prompt("Group name");
  if (!name) {
    return;
  }

  const memberInput = window.prompt("Add members by comma-separated usernames (optional)");
  let memberIds = [];

  if (memberInput) {
    const usernames = memberInput
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);

    memberIds = state.users
      .filter((user) => usernames.includes(user.username))
      .map((user) => user.id);
  }

  try {
    const group = await api("/api/groups", {
      method: "POST",
      body: JSON.stringify({ name, memberIds }),
    });

    if (!state.groups.find((g) => g._id === group._id)) {
      state.groups.unshift(group);
      renderGroups();
    }
  } catch (error) {
    alert(error.message);
  }
});

bootstrap();
