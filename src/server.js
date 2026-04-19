require("dotenv").config();

const path = require("path");
const http = require("http");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");
const { connectDB } = require("./config/db");
const { initSocket } = require("./socket");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const messageRoutes = require("./routes/messages");
const groupRoutes = require("./routes/groups");
const notificationRoutes = require("./routes/notifications");

async function bootstrap() {
  await connectDB();

  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL || "http://localhost:5000",
      methods: ["GET", "POST", "PATCH"],
    },
  });

  app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5000" }));
  app.use(express.json());
  app.use(express.static(path.join(__dirname, "../public")));

  app.get("/api/health", (_, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/messages", messageRoutes);
  app.use("/api/groups", groupRoutes);
  app.use("/api/notifications", notificationRoutes);

  initSocket(io);

  const port = process.env.PORT || 5000;
  server.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}` && "MongoDB connected successfully");
  });
}

bootstrap().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
