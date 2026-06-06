const { DataTypes } = require('sequelize');
const sequelize = require('../db/database');

const Task = sequelize.define('Task', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT
  },
  status: {
    type: DataTypes.ENUM('To Do', 'In Progress', 'Done'),
    defaultValue: 'To Do'
  },
  projectId: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  assignedToId: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  indexes: [
    { fields: ['projectId'] },
    { fields: ['assignedToId'] },
    { fields: ['status'] }
  ]
});

module.exports = Task;
