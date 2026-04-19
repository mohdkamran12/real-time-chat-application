let ioInstance = null;
const onlineUsers = new Map();

function setSocketServer(io) {
  ioInstance = io;
}

function getSocketServer() {
  return ioInstance;
}

function setUserOnline(userId, socketId) {
  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set());
  }
  onlineUsers.get(userId).add(socketId);
}

function setUserOffline(userId, socketId) {
  if (!onlineUsers.has(userId)) {
    return false;
  }

  const sockets = onlineUsers.get(userId);
  sockets.delete(socketId);

  if (sockets.size === 0) {
    onlineUsers.delete(userId);
    return true;
  }

  return false;
}

function isUserOnline(userId) {
  return onlineUsers.has(userId);
}

function getOnlineUserIds() {
  return Array.from(onlineUsers.keys());
}

module.exports = {
  setSocketServer,
  getSocketServer,
  setUserOnline,
  setUserOffline,
  isUserOnline,
  getOnlineUserIds,
};
