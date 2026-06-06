const express = require('express');
const router = express.Router();
const Project = require('../models/Project');
const { getRedis, publishEvent } = require('../redis');

const CACHE_TTL = parseInt(process.env.CACHE_TTL_SECONDS || '5', 10);
const CACHE_KEY = 'projects:list';

async function invalidateCache() {
  try {
    const redis = getRedis();
    const keys = await redis.keys('projects:list:*');
    if (keys.length > 0) await redis.del(...keys);
  } catch (err) {
    console.error('[projects] cache invalidation failed:', err.message);
  }
}

router.post('/', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const project = await Project.create({ ...req.body, userId: parseInt(userId, 10) });
    await invalidateCache();
    await publishEvent('project.events', {
      type: 'project.created',
      projectId: project.id,
      userId: project.userId,
      title: project.title,
      at: new Date().toISOString()
    });
    res.status(201).json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: 'X-User-Id header required' });

    const cacheKey = `${CACHE_KEY}:${userId}`;
    const redis = getRedis();
    const cached = await redis.get(cacheKey).catch(() => null);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(JSON.parse(cached));
    }

    const projects = await Project.findAll({
      where: { userId },
      order: [['createdAt', 'DESC']]
    });
    await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(projects)).catch(() => {});
    res.set('X-Cache', 'MISS');
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    const project = await Project.findOne({
      where: { id: req.params.id, userId }
    });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    const project = await Project.findOne({ where: { id: req.params.id, userId } });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    await project.update(req.body);
    await invalidateCache();
    await publishEvent('project.events', {
      type: 'project.updated',
      projectId: project.id,
      userId: project.userId,
      title: project.title,
      at: new Date().toISOString()
    });
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];
    const project = await Project.findOne({ where: { id: req.params.id, userId } });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    await project.destroy();
    await invalidateCache();
    await publishEvent('project.events', {
      type: 'project.deleted',
      projectId: project.id,
      userId: project.userId,
      at: new Date().toISOString()
    });
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
