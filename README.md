# Real-Time Chat Application

A full-stack real-time chat app built with Node.js, Express, Socket.IO, and MongoDB.

## Features

- One-to-one messaging
- Real-time updates over Socket.IO
- Online/offline status tracking
- Chat history stored in MongoDB
- Group chat (bonus)
- Typing indicator (bonus)
- Notifications for unread/offline recipients (bonus)

## Tech Stack

- Node.js + Express
- Socket.IO
- MongoDB + Mongoose
- Vanilla HTML/CSS/JS frontend

## Setup

1. Install dependencies:

   npm install

2. Create environment file:

   - Copy `.env.example` to `.env`
   - Update values as needed

3. Run MongoDB locally (or provide Atlas URI in `.env`).

4. Start server:

   npm run dev

5. Open:

   http://localhost:5000

## Environment Variables

- `PORT`: server port (default 5000)
- `MONGODB_URI`: MongoDB connection string
- `JWT_SECRET`: signing key for auth tokens
- `CLIENT_URL`: allowed CORS origin

## API Endpoints

### Auth

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

### Users

- `GET /api/users`

### Private Messages

- `GET /api/messages/:userId`
- `POST /api/messages/:userId`

### Groups

- `POST /api/groups`
- `GET /api/groups`
- `GET /api/groups/:groupId/messages`
- `POST /api/groups/:groupId/messages`

### Notifications

- `GET /api/notifications`
- `PATCH /api/notifications/:id/read`

## Socket Events

### Client -> Server

- `private:send`
- `private:typing`
- `group:join`
- `group:send`
- `group:typing`

### Server -> Client

- `private:message`
- `private:typing`
- `group:message`
- `group:typing`
- `presence:snapshot`
- `presence:update`
- `notification:new`
- `group:new`
