const express = require("express");
const mongoose = require("mongoose");
const { authMiddleware } = require("../middleware/auth");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { getSocketServer, isUserOnline } = require("../socket/state");

const router = express.Router();

router.get("/:userId", authMiddleware, async (req, res) => {
  try {
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const messages = await Message.find({
      type: "private",
      $or: [
        { sender: req.userId, recipient: userId },
        { sender: userId, recipient: req.userId },
      ],
    })
      .sort({ createdAt: 1 })
      .populate("sender", "_id username name")
      .populate("recipient", "_id username name");

    return res.json(messages);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch messages", error: error.message });
  }
});

router.post("/:userId", authMiddleware, async (req, res) => {
  try {
    const { userId } = req.params;
    const { content } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "Message content is required" });
    }

    const recipient = await User.findById(userId).select("_id username name");
    if (!recipient) {
      return res.status(404).json({ message: "Recipient not found" });
    }

    const message = await Message.create({
      type: "private",
      sender: req.userId,
      recipient: userId,
      content: content.trim(),
    });

    const populated = await message.populate([{"path":"sender", "select":"_id username name"}, {"path":"recipient", "select":"_id username name"}]);

    const io = getSocketServer();
    if (io) {
      io.to(`user:${userId}`).emit("private:message", populated);
      io.to(`user:${req.userId}`).emit("private:message", populated);
    }

    if (!isUserOnline(userId)) {
      const sender = await User.findById(req.userId).select("name");
      const notification = await Notification.create({
        user: userId,
        type: "private_message",
        text: `New message from ${sender ? sender.name : "Someone"}`,
        data: {
          fromUserId: req.userId,
          messageId: message._id,
        },
      });

      if (io) {
        io.to(`user:${userId}`).emit("notification:new", notification);
      }
    }

    return res.status(201).json(populated);
  } catch (error) {
    return res.status(500).json({ message: "Failed to send message", error: error.message });
  }
});

module.exports = router;
