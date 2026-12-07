import type { Request, Response, NextFunction } from 'express';
import { successResponse } from '../../shared/response.js';
import { authService, toPublicUser } from './auth.service.js';
import {
  requiredPassword, validateEmail, validateNewPassword, validateProfile, validateRegister, validateResetCode,
} from './auth.validation.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class AuthController {
  /** POST /api/auth/register — UC01 */
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.register(validateRegister(req.body));
      res.status(201).json(successResponse(user, 'Đăng ký thành công. Vui lòng đăng nhập để tiếp tục.'));
    } catch (error) { next(error); }
  }

  /** POST /api/auth/login — UC02 */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = validateEmail(req.body?.email);
      const password = requiredPassword(req.body?.password);
      const cartToken = req.header('x-cart-token');
      const result = await authService.login(email, password, req.header('user-agent'),
        cartToken && UUID_PATTERN.test(cartToken) ? cartToken.toLowerCase() : null);
      res.json(successResponse(result, 'Đăng nhập thành công.'));
    } catch (error) { next(error); }
  }

  /** POST /api/auth/logout — UC03 */
  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.logout(req.auth!.sessionId);
      res.json(successResponse(null, 'Đã đăng xuất.'));
    } catch (error) { next(error); }
  }

  /** GET /api/auth/me — "tôi là ai" */
  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(toPublicUser(req.auth!)));
    } catch (error) { next(error); }
  }

  /** PATCH /api/auth/me — UC04 */
  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.updateProfile(req.auth!.id, validateProfile(req.body));
      res.json(successResponse(user, 'Đã cập nhật hồ sơ.'));
    } catch (error) { next(error); }
  }

  /** POST /api/auth/change-password — UC06 */
  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const current = requiredPassword(req.body?.currentPassword, 'currentPassword');
      const next_ = validateNewPassword(req.body?.newPassword, req.body?.confirmPassword, 'newPassword');
      await authService.changePassword(req.auth!, current, next_);
      res.json(successResponse(null, 'Đổi mật khẩu thành công. Các thiết bị khác đã được đăng xuất.'));
    } catch (error) { next(error); }
  }

  /** POST /api/auth/forgot-password — UC05 (gửi mã, mô phỏng email) */
  async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.forgotPassword(validateEmail(req.body?.email));
      res.json(successResponse(result.demoMail ? { demoMail: result.demoMail } : null, result.message));
    } catch (error) { next(error); }
  }

  /** POST /api/auth/reset-password — UC05 (xác minh mã + mật khẩu mới) */
  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = validateEmail(req.body?.email);
      const code = validateResetCode(req.body?.code);
      const password = validateNewPassword(req.body?.newPassword, req.body?.confirmPassword, 'newPassword');
      await authService.resetPassword(email, code, password);
      res.json(successResponse(null, 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.'));
    } catch (error) { next(error); }
  }
}

export const authController = new AuthController();
