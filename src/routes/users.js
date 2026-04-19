const express = require("express");
const { authMiddleware } = require("../middleware/auth");
const User = require("../models/User");
const { isUserOnline } = require("../socket/state");

const router = express.Router();

router.get("/", authMiddleware, async (req, res) => {
  try {
    const users = await User.find({ _id: { $ne: req.userId } }).select("_id username name lastSeen");

    const payload = users.map((user) => ({
      id: user._id,
      username: user.username,
      name: user.name,
      isOnline: isUserOnline(user._id.toString()),
      lastSeen: user.lastSeen,
    }));

    return res.json(payload);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch users", error: error.message });
  }
});

module.exports = router;
