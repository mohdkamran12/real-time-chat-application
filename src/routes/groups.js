const express = require("express");
const mongoose = require("mongoose");
const { authMiddleware } = require("../middleware/auth");
const Group = require("../models/Group");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { getSocketServer, isUserOnline } = require("../socket/state");

const router = express.Router();

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { name, memberIds = [] } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Group name is required" });
    }

    const uniqueMembers = Array.from(new Set([req.userId, ...memberIds]));
    const validMembers = uniqueMembers.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const group = await Group.create({
      name: name.trim(),
      members: validMembers,
      createdBy: req.userId,
    });

    const populated = await group.populate("members", "_id username name");

    const io = getSocketServer();
    if (io) {
      validMembers.forEach((memberId) => {
        io.to(`user:${memberId}`).emit("group:new", populated);
      });
    }

    return res.status(201).json(populated);
  } catch (error) {
    return res.status(500).json({ message: "Failed to create group", error: error.message });
  }
});

router.get("/", authMiddleware, async (req, res) => {
  try {
    const groups = await Group.find({ members: req.userId })
      .populate("members", "_id username name")
      .sort({ updatedAt: -1 });

    return res.json(groups);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch groups", error: error.message });
  }
});

router.get("/:groupId/messages", authMiddleware, async (req, res) => {
  try {
    const { groupId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    const isMember = group.members.some((memberId) => memberId.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ message: "Not a member of this group" });
    }

    const messages = await Message.find({ type: "group", group: groupId })
      .sort({ createdAt: 1 })
      .populate("sender", "_id username name");

    return res.json(messages);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch group messages", error: error.message });
  }
});

router.post("/:groupId/messages", authMiddleware, async (req, res) => {
  try {
    const { groupId } = req.params;
    const { content } = req.body;

    if (!mongoose.Types.ObjectId.isValid(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "Message content is required" });
    }

    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    const isMember = group.members.some((memberId) => memberId.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ message: "Not a member of this group" });
    }

    const message = await Message.create({
      type: "group",
      sender: req.userId,
      group: groupId,
      content: content.trim(),
    });

    const populated = await message.populate("sender", "_id username name");
    const io = getSocketServer();

    if (io) {
      io.to(`group:${groupId}`).emit("group:message", { groupId, message: populated });
    }

    const sender = await User.findById(req.userId).select("name");
    const memberIds = group.members.map((m) => m.toString()).filter((id) => id !== req.userId);

    const notifications = [];
    for (const memberId of memberIds) {
      if (!isUserOnline(memberId)) {
        const notification = await Notification.create({
          user: memberId,
          type: "group_message",
          text: `New group message in ${group.name} from ${sender ? sender.name : "Someone"}`,
          data: {
            groupId,
            messageId: message._id,
          },
        });
        notifications.push({ memberId, notification });
      }
    }

    if (io) {
      notifications.forEach(({ memberId, notification }) => {
        io.to(`user:${memberId}`).emit("notification:new", notification);
      });
    }

    return res.status(201).json(populated);
  } catch (error) {
    return res.status(500).json({ message: "Failed to send group message", error: error.message });
  }
});

module.exports = router;
