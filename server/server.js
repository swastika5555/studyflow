const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const mongoose = require('mongoose');
const { clerkMiddleware } = require('@clerk/express');
const taskRoutes = require('./routes/tasks');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(express.json());

// Gives the browser the Clerk PUBLISHABLE key (safe to expose; the secret key never leaves the server)
app.get('/config.js', (req, res) => {
  res.type('application/javascript');
  res.send(`window.STUDYFLOW_CONFIG = ${JSON.stringify({
    clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY || ''
  })};`);
});

app.use(express.static(path.join(__dirname, '..', 'public')));   // serve the frontend

// Reads the Clerk session token from each request (needs CLERK_SECRET_KEY in .env)
app.use(clerkMiddleware());

// API routes
app.use('/api/tasks', taskRoutes);

// Unknown API route
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API route not found' });
});

// Central error handler
app.use((err, req, res, next) => {
  console.error(err.message);

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: messages.join(', ') });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid data format' });
  }
  res.status(500).json({ message: 'Something went wrong on the server' });
});

// Connect to MongoDB first, then start the server
async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is missing. Check your .env file.');
    process.exit(1);
  }
  if (!process.env.CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
    console.error('Clerk keys are missing. Add CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to .env');
    process.exit(1);
  }
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB connected');
    app.listen(PORT, () => {
      console.log(`StudyFlow running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

start();