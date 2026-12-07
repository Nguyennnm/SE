import { Router } from 'express';
import { usersController } from './users.controller.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';

// UC07 (vai trò/quyền) và UC08 (tài khoản nhân viên): /api/admin/...
const router = Router();
router.use(requireAuth);

const roles = requirePermission('roles:manage');
const users = requirePermission('users:manage');

router.get('/permissions', requirePermission('roles:manage', 'users:manage'), (req, res, next) => usersController.listPermissions(req, res, next));
router.get('/roles', requirePermission('roles:manage', 'users:manage'), (req, res, next) => usersController.listRoles(req, res, next));
router.post('/roles', roles, (req, res, next) => usersController.createRole(req, res, next));
router.put('/roles/:code', roles, (req, res, next) => usersController.updateRole(req, res, next));
router.delete('/roles/:code', roles, (req, res, next) => usersController.deleteRole(req, res, next));

router.get('/users', users, (req, res, next) => usersController.listUsers(req, res, next));
router.post('/users', users, (req, res, next) => usersController.createStaff(req, res, next));
router.patch('/users/:id/role', requirePermission('roles:manage', 'users:manage'), (req, res, next) => usersController.assignRole(req, res, next));
router.patch('/users/:id/status', users, (req, res, next) => usersController.setStatus(req, res, next));

export default router;
