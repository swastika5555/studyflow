const express = require('express');
const mongoose = require('mongoose');
const { getAuth } = require('@clerk/express');
const Task = require('../models/Task');

const router = express.Router();

// Every route below needs a signed-in user (verified by Clerk)
function requireUser(req, res, next) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ message: 'Please sign in to continue' });
  }
  req.userId = userId;
  next();
}
router.use(requireUser);

// Only these fields are accepted from the client
function pickTaskFields(body) {
  const { title, description, subject, priority, dueDate } = body;
  return { title, description, subject, priority, dueDate };
}

// Reject invalid IDs early
function checkId(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid task ID' });
  }
  next();
}

// GET /api/tasks - fetch MY tasks (newest first)
router.get('/', async (req, res, next) => {
  try {
    const tasks = await Task.find({ userId: req.userId }).sort({ createdAt: -1 });
    res.json(tasks);
  } catch (err) {
    next(err);
  }
});
// GET /api/tasks/stats - statistics calculated by a MongoDB aggregation pipeline
router.get('/stats', async (req, res, next) => {
  try {
    // The browser sends its local "today" so overdue uses the user's own date
    const todayStr = /^\d{4}-\d{2}-\d{2}$/.test(req.query.today || '')
      ? req.query.today
      : new Date().toISOString().slice(0, 10);
    const today = new Date(`${todayStr}T00:00:00.000Z`);

    const [result] = await Task.aggregate([
      { $match: { userId: req.userId } },            // only MY tasks
      {
        $facet: {                                    // run 3 pipelines on the same data
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                completed: { $sum: { $cond: ['$completed', 1, 0] } },
                overdue: {
                  $sum: {
                    $cond: [
                      { $and: [{ $eq: ['$completed', false] }, { $lt: ['$dueDate', today] }] },
                      1, 0
                    ]
                  }
                }
              }
            }
          ],
          byPriority: [
            {
              $group: {
                _id: '$priority',
                total: { $sum: 1 },
                completed: { $sum: { $cond: ['$completed', 1, 0] } }
              }
            }
          ],
          bySubject: [
            {
              $group: {
                _id: '$subject',
                total: { $sum: 1 },
                completed: { $sum: { $cond: ['$completed', 1, 0] } }
              }
            },
            { $sort: { total: -1 } }
          ]
        }
      }
    ]);

    const t = result.totals[0] || { total: 0, completed: 0, overdue: 0 };
    res.json({
      total: t.total,
      completed: t.completed,
      pending: t.total - t.completed,
      overdue: t.overdue,
      completionRate: t.total ? Math.round((t.completed / t.total) * 100) : 0,
      byPriority: result.byPriority.map((p) => ({ priority: p._id, total: p.total, completed: p.completed })),
      bySubject: result.bySubject.map((s) => ({ subject: s._id, total: s.total, completed: s.completed }))
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tasks/activity - how many tasks I completed per day (last ~2 months)
router.get('/activity', async (req, res, next) => {
  try {
    // Use the browser's time zone so "today" matches the user's day
    let tz = 'UTC';
    if (req.query.tz) {
      try { new Intl.DateTimeFormat('en', { timeZone: req.query.tz }); tz = req.query.tz; }
      catch (e) { /* invalid time zone, keep UTC */ }
    }

    const since = new Date(Date.now() - 62 * 24 * 60 * 60 * 1000);
    const rows = await Task.aggregate([
      { $match: { userId: req.userId, completed: true, completedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt', timezone: tz } },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    res.json(rows.map((r) => ({ date: r._id, count: r.count })));
  } catch (err) {
    next(err);
  }
});


// POST /api/tasks - create a task for the signed-in user
router.post('/', async (req, res, next) => {
  try {
    const task = await Task.create({ ...pickTaskFields(req.body), userId: req.userId });
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tasks/completed - delete MY completed tasks
// (must be above the /:id routes)
router.delete('/completed', async (req, res, next) => {
  try {
    const result = await Task.deleteMany({ completed: true, userId: req.userId });
    res.json({
      message: `${result.deletedCount} completed task(s) deleted`,
      deletedCount: result.deletedCount
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/tasks/:id - update one of MY tasks
router.put('/:id', checkId, async (req, res, next) => {
  try {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      pickTaskFields(req.body),
      { new: true, runValidators: true }
    );
    if (!task) return res.status(404).json({ message: 'Task not found' });
    res.json(task);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tasks/:id - delete one of MY tasks
router.delete('/:id', checkId, async (req, res, next) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!task) return res.status(404).json({ message: 'Task not found' });
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tasks/:id/toggle - flip completed true/false
router.patch('/:id/toggle', checkId, async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.userId });
    if (!task) return res.status(404).json({ message: 'Task not found' });
     task.completed = !task.completed;
     task.completedAt = task.completed ? new Date() : null;   // remember WHEN it was completed
    await task.save();
    res.json(task);
  } catch (err) {
    next(err);
  }
});

module.exports = router;