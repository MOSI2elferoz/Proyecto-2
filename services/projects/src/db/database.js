const { Sequelize } = require('sequelize');
const path = require('path');

const storage = process.env.NODE_ENV === 'test'
  ? ':memory:'
  : (process.env.DB_STORAGE || path.join(__dirname, '../../../data/projects.sqlite'));

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage,
  logging: false,
  pool: { max: 10, min: 0, acquire: 30000, idle: 10000 }
});

module.exports = sequelize;
