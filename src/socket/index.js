const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Message = require("../models/Message");
const Group = require("../models/Group");
const Notification = require("../models/Notification");
const {
  setSocketServer,
  setUserOnline,
  setUserOffline,
  getOnlineUserIds,
  isUserOnline,
} = require("./state");

function extractToken(socket) {
  const authHeader = socket.handshake.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.split(" ")[1];
  }
  return socket.handshake.auth ? socket.handshake.auth.token : null;
}

function initSocket(io) {
  setSocketServer(io);

  io.use((socket, next) => {
    try {
      const token = extractToken(socket);
      if (!token) {
        return next(new Error("Unauthorized"));
      }

      const payload = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = payload.userId;
      return next();
    } catch (error) {
      return next(new Error("Unauthorized"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.userId;
    socket.join(`user:${userId}`);

    setUserOnline(userId, socket.id);
    io.emit("presence:update", { userId, isOnline: true });
    socket.emit("presence:snapshot", getOnlineUserIds());

    const groups = await Group.find({ members: userId }).select("_id");
    groups.forEach((group) => socket.join(`group:${group._id.toString()}`));

    socket.on("private:send", async ({ toUserId, content }) => {
      try {
        if (!toUserId || !content || !content.trim()) {
          return;
        }

        const message = await Message.create({
          type: "private",
          sender: userId,
          recipient: toUserId,
          content: content.trim(),
        });

        const populated = await message.populate([
          { path: "sender", select: "_id username name" },
          { path: "recipient", select: "_id username name" },
        ]);

        io.to(`user:${toUserId}`).emit("private:message", populated);
        io.to(`user:${userId}`).emit("private:message", populated);

        if (!isUserOnline(toUserId)) {
          const sender = await User.findById(userId).select("name");
          const notification = await Notification.create({
            user: toUserId,
            type: "private_message",
            text: `New message from ${sender ? sender.name : "Someone"}`,
            data: {
              fromUserId: userId,
              messageId: message._id,
            },
          });
          io.to(`user:${toUserId}`).emit("notification:new", notification);
        }
      } catch (error) {
        socket.emit("error:message", { message: "Failed to send private message" });
      }
    });

    socket.on("private:typing", ({ toUserId, isTyping }) => {
      if (!toUserId) {
        return;
      }
      io.to(`user:${toUserId}`).emit("private:typing", { fromUserId: userId, isTyping: !!isTyping });
    });

    socket.on("group:join", async ({ groupId }) => {
      if (!groupId) {
        return;
      }

      const group = await Group.findById(groupId).select("members");
      if (!group) {
        return;
      }

      const isMember = group.members.some((memberId) => memberId.toString() === userId);
      if (!isMember) {
        return;
      }

      socket.join(`group:${groupId}`);
    });

    socket.on("group:send", async ({ groupId, content }) => {
      try {
        if (!groupId || !content || !content.trim()) {
          return;
        }

        const group = await Group.findById(groupId);
        if (!group) {
          return;
        }

        const isMember = group.members.some((memberId) => memberId.toString() === userId);
        if (!isMember) {
          return;
        }

        const message = await Message.create({
          type: "group",
          sender: userId,
          group: groupId,
          content: content.trim(),
        });

        const populated = await message.populate({ path: "sender", select: "_id username name" });
        io.to(`group:${groupId}`).emit("group:message", { groupId, message: populated });
      } catch (error) {
        socket.emit("error:message", { message: "Failed to send group message" });
      }
    });

    socket.on("group:typing", ({ groupId, isTyping }) => {
      if (!groupId) {
        return;
      }
      socket.to(`group:${groupId}`).emit("group:typing", {
        groupId,
        fromUserId: userId,
        isTyping: !!isTyping,
      });
    });

    socket.on("disconnect", async () => {
      const wentOffline = setUserOffline(userId, socket.id);
      if (wentOffline) {
        await User.findByIdAndUpdate(userId, { lastSeen: new Date() });
        io.emit("presence:update", { userId, isOnline: false, lastSeen: new Date().toISOString() });
      }
    });
  });
}

module.exports = { initSocket };
