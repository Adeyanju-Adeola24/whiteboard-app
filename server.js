const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('join-room', ({ roomId, username }) => {
    currentRoom = roomId;
    socket.join(roomId);

    if (!rooms.has(roomId)) {
      rooms.set(roomId, { users: [], strokes: [] });
    }
    const room = rooms.get(roomId);
    room.users.push({ id: socket.id, username });

    socket.emit('room-state', room.strokes);
    io.to(roomId).emit('users-update', room.users.map(u => ({ id: u.id, username: u.username })));
    socket.to(roomId).emit('user-joined', { id: socket.id, username });
  });

  socket.on('draw-start', (data) => {
    socket.to(currentRoom).emit('draw-start', { ...data, id: socket.id });
  });

  socket.on('draw', (data) => {
    socket.to(currentRoom).emit('draw', data);
  });

  socket.on('draw-end', (data) => {
    const room = rooms.get(currentRoom);
    if (room) room.strokes.push(data);
    socket.to(currentRoom).emit('draw-end', data);
  });

  socket.on('cursor', (data) => {
    socket.to(currentRoom).emit('cursor', { id: socket.id, ...data });
  });

  socket.on('clear-board', () => {
    const room = rooms.get(currentRoom);
    if (room) room.strokes = [];
    io.to(currentRoom).emit('clear-board');
  });

  socket.on('undo', () => {
    const room = rooms.get(currentRoom);
    if (room && room.strokes.length > 0) {
      const removed = room.strokes.pop();
      io.to(currentRoom).emit('undo', removed);
    }
  });

  socket.on('disconnect', () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      room.users = room.users.filter(u => u.id !== socket.id);
      io.to(currentRoom).emit('users-update', room.users.map(u => ({ id: u.id, username: u.username })));
      socket.to(currentRoom).emit('user-left', socket.id);
      if (room.users.length === 0) rooms.delete(currentRoom);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Whiteboard: http://localhost:${PORT}`);
});
