import { User } from './models/user.js';

User.findAll({
  maxExecutionTimeHintMs: 1000,
});
