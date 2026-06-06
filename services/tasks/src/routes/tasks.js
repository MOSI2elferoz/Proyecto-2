const express = require('express');
const router = express.Router();
const Task = require('../models/Task');
const { publishEvent } = require('../redis');

router.post('/', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const task = await Task.create(req.body);
    await publishEvent('task.events', {
      type: 'task.created',
      taskId: task.id,
      projectId: task.projectId,
      assignedToId: task.assignedToId,
      title: task.title,
      status: task.status,
      actorId: parseInt(userId, 10),
      at: new Date().toISOString()
    });
    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const where = {};
    if (req.query.projectId) where.projectId = req.query.projectId;
    if (req.query.assignedToId) where.assignedToId = req.query.assignedToId;

    const tasks = await Task.findAll({ where, order: [['createdAt', 'DESC']] });
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const previousStatus = task.status;
    await task.update(req.body);
    await publishEvent('task.events', {
      type: 'task.updated',
      taskId: task.id,
      projectId: task.projectId,
      assignedToId: task.assignedToId,
      title: task.title,
      status: task.status,
      previousStatus,
      actorId: parseInt(userId, 10),
      at: new Date().toISOString()
    });
    res.json(task);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    await task.destroy();
    await publishEvent('task.events', {
      type: 'task.deleted',
      taskId: task.id,
      projectId: task.projectId,
      actorId: parseInt(userId, 10),
      at: new Date().toISOString()
    });
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
