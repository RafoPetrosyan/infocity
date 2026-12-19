import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Op, Sequelize } from 'sequelize';
import { InjectModel } from '@nestjs/sequelize';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { FirebaseService } from '../firebase/firebase.service';
import axios from 'axios';
import { SignUpDto } from './dto/sign-up.dto';
import { User } from './models/user.model';
import { Verification } from './models/verification.model';
import { MailService } from '../mail/mail.service';
import { LanguageEnum } from '../../types';
import { VerifyDto } from './dto/verify.dto';
import { ResendDto } from './dto/resend.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SocialSignInDto } from './dto/social-sign-in.dto';
import { EmotionsModel } from '../emotions/models/emotions.model';
import * as process from 'node:process';
import { trim } from 'lodash';
import { unlinkFiles } from '../../utils/unlink-files';
import {
  ACCESS_TOKEN_EXPIRATION,
  REFRESH_TOKEN_EXPIRATION,
  VERIFICATION_TOKEN_EXPIRATION,
  VERIFICATION_CODE_EXPIRATION_MS,
  PASSWORD_RESET_WINDOW_MS,
} from '../../constants';

// Firebase providers accepted by firebaseSignIn. Adding one also requires
// matching its account ID, since only Google IDs are matched today.
const ALLOWED_FIREBASE_PROVIDERS = ['google.com'];

interface GoogleProfile {
  googleId: string;
  email?: string;
  givenName?: string;
  familyName?: string;
  picture?: string;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly jwtService: JwtService,
    @InjectModel(User)
    private userModel: typeof User,

    @InjectModel(Verification)
    private verificationModel: typeof Verification,

    @InjectModel(EmotionsModel)
    private emotionsModel: typeof EmotionsModel,

    private readonly mailService: MailService,

    private readonly firebaseService: FirebaseService,
  ) {}

  async getAll(
    query: { page?: number; limit?: number; search?: string },
    userId: number,
  ) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const offset = (page - 1) * limit;

    const whereCondition = query.search
      ? {
          [Op.or]: [
            { email: { [Op.iLike]: `%${query.search}%` } },
            { phone_number: { [Op.iLike]: `%${query.search}%` } },
            { first_name: { [Op.iLike]: `%${query.search}%` } },
            { last_name: { [Op.iLike]: `%${query.search}%` } },
            Sequelize.where(
              Sequelize.fn(
                'concat',
                Sequelize.col('first_name'),
                ' ',
                Sequelize.col('last_name'),
              ),
              {
                [Op.iLike]: `%${query.search}%`,
              },
            ),
          ],
        }
      : {};

    const { rows: users, count: total } = await this.userModel.findAndCountAll({
      where: {
        ...whereCondition,
        role: 'user',
        id: { [Op.ne]: userId },
        email_verified: true,
      },
      attributes: [
        'id',
        'first_name',
        'last_name',
        'avatar',
        'email',
        [
          Sequelize.literal(`(
            SELECT status 
            FROM user_contacts 
            WHERE (user_id = ${userId} AND contact_id = "User"."id")
               OR (user_id = "User"."id" AND contact_id = ${userId})
            LIMIT 1
          )`),
          'contact_status',
        ],
      ],
      limit,
      offset,
      order: [['createdAt', 'DESC']],
    });

    return {
      data: users,
      meta: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  async getAllAdmin(query: { page?: number; limit?: number; search?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const offset = (page - 1) * limit;

    const whereCondition = query.search
      ? {
          [Op.or]: [
            { email: { [Op.iLike]: `%${query.search}%` } },
            { phone_number: { [Op.iLike]: `%${query.search}%` } },
            { first_name: { [Op.iLike]: `%${query.search}%` } },
            { last_name: { [Op.iLike]: `%${query.search}%` } },
            Sequelize.where(
              Sequelize.fn(
                'concat',
                Sequelize.col('first_name'),
                ' ',
                Sequelize.col('last_name'),
              ),
              {
                [Op.iLike]: `%${query.search}%`,
              },
            ),
          ],
        }
      : {};

    const { rows: users, count: total } = await this.userModel.findAndCountAll({
      where: whereCondition,
      limit,
      offset,
      order: [['createdAt', 'DESC']],
    });

    return {
      data: users,
      meta: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  async getUserById(id: number) {
    const user = await this.userModel.findByPk(id, {
      attributes: [
        'id',
        'email',
        'first_name',
        'last_name',
        'avatar',
        'phone_number',
        'locale',
        'city_id',
        'email_verified',
        'role',
        [Sequelize.literal('"User"."password" IS NOT NULL'), 'has_password'],
      ],
      include: [
        {
          model: this.emotionsModel,
          attributes: ['id'],
          through: { attributes: [] },
        },
      ],
    });

    if (!user) return null;

    // Convert Sequelize model → plain object
    const plainUser = user.get({ plain: true });

    const emotion_ids = plainUser.emotions.map((e) => e.id);

    // remove `emotions` field
    delete plainUser.emotions;

    return {
      ...plainUser,
      emotion_ids,
    };
  }

  async getUserEntityById(id: number) {
    return await this.userModel.findByPk(id, {
      attributes: [
        'id',
        'email',
        'first_name',
        'last_name',
        'avatar',
        'phone_number',
        'locale',
        'city_id',
        'email_verified',
        'role',
      ],
    });
  }

  async signIn(email: string, password: string, lang: LanguageEnum) {
    const user = await this.userModel.findOne({
      where: { email: email.trim() },
    });

    if (!user) {
      throw new BadRequestException({
        message: 'validation.invalid_email_or_password',
      });
    }

    const userPassword = user?.getDataValue('password');
    const isComparePassword = await User.comparePasswords(
      password,
      userPassword,
    );

    if (!isComparePassword) {
      throw new BadRequestException({
        message: 'validation.invalid_email_or_password',
      });
    }

    if (!user.email_verified) {
      const verificationCode = Math.floor(
        100000 + Math.random() * 900000,
      ).toString();

      await this.verificationModel.create({
        user_id: user.id,
        code: verificationCode,
        expires_at: new Date(Date.now() + VERIFICATION_CODE_EXPIRATION_MS),
      });

      const verification_token = this.jwtService.sign(
        { sub: user.id, purpose: 'email_verification' },
        { expiresIn: VERIFICATION_TOKEN_EXPIRATION },
      );

      try {
        await this.mailService.sendVerificationEmail(
          user.email,
          verificationCode,
          lang,
        );
      } catch (err) {
        throw new BadRequestException({
          message: 'validation.email_is_not_exist',
        });
      }

      return {
        message: 'Verification code sent to your email',
        verification_token,
      };
    }

    const userData = user.toJSON();
    const payload = { sub: userData.id, role: userData.role };

    const access_token = this.jwtService.sign(payload, {
      expiresIn: ACCESS_TOKEN_EXPIRATION,
    });

    const refresh_token = this.jwtService.sign(payload, {
      expiresIn: REFRESH_TOKEN_EXPIRATION,
    });

    await user.update({ refresh_token });

    const userResponse = await this.getUserById(payload.sub);

    return {
      user: userResponse,
      access_token,
      refresh_token,
    };
  }

  async googleSignIn(body: SocialSignInDto) {
    try {
      const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

      // Verify the Google ID token
      const ticket = await client.verifyIdToken({
        idToken: body.token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();

      if (!payload) {
        throw new BadRequestException({
          message: 'Invalid google token',
        });
      }

      const {
        sub: googleId,
        email,
        given_name,
        family_name,
        picture,
      } = payload;

      const user = await this.findOrCreateGoogleUser({
        googleId,
        email,
        givenName: given_name,
        familyName: family_name,
        picture,
      });

      return await this.issueAuthResponse(user);
    } catch (error) {
      if (this.isFirebaseToken(body.token)) {
        this.logger.warn(
          'google-sign-in received a Firebase ID token. Use POST /users/firebase-sign-in instead.',
        );
      }

      throw new BadRequestException({
        message: 'Invalid google token',
      });
    }
  }

  async firebaseSignIn(idToken?: string) {
    if (!idToken) {
      throw new BadRequestException({
        code: 'MISSING_ID_TOKEN',
        message: 'idToken is required',
      });
    }

    const decoded = await this.verifyFirebaseToken(idToken);
    const provider = decoded.firebase?.sign_in_provider;
    const googleId: string | undefined =
      decoded.firebase?.identities?.['google.com']?.[0];

    if (!ALLOWED_FIREBASE_PROVIDERS.includes(provider) || !googleId) {
      throw new ForbiddenException({
        code: 'UNSUPPORTED_PROVIDER',
        message: 'Sign-in provider is not supported',
      });
    }

    if (!decoded.email || decoded.email_verified !== true) {
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'A verified email is required',
      });
    }

    const user = await this.findOrCreateGoogleUser(
      {
        googleId,
        email: decoded.email,
        // Firebase only provides the full name; it is split on user creation
        givenName: decoded.name,
        picture: decoded.picture,
      },
      { firebase_uid: decoded.uid },
    );

    return await this.issueAuthResponse(user);
  }

  private async verifyFirebaseToken(idToken: string): Promise<DecodedIdToken> {
    try {
      return await this.firebaseService.verifyIdToken(idToken);
    } catch (error) {
      const code: string = error?.code ?? '';

      // Anything other than a rejected token is a server problem
      if (!code.startsWith('auth/') || code === 'auth/internal-error') {
        throw error;
      }

      const expired = code === 'auth/id-token-expired';
      const reason = expired
        ? 'Firebase ID token has expired'
        : 'Invalid Firebase ID token';

      this.logger.warn(`Firebase token rejected: ${code}`);

      throw new UnauthorizedException({
        code: expired ? 'FIREBASE_TOKEN_EXPIRED' : 'INVALID_FIREBASE_TOKEN',
        message: reason,
      });
    }
  }

  // Unverified decode, used only to choose a log message
  private isFirebaseToken(token: string): boolean {
    try {
      const payload = JSON.parse(
        Buffer.from(token.split('.')[1], 'base64url').toString(),
      );
      return !!payload.iss?.startsWith('https://securetoken.google.com/');
    } catch {
      return false;
    }
  }

  private async findOrCreateGoogleUser(
    { googleId, email, givenName, familyName, picture }: GoogleProfile,
    extra: { firebase_uid?: string } = {},
  ): Promise<User> {
    // Check if user exists with this Google ID
    let user = await this.userModel.findOne({
      where: { provider_id: googleId },
    });

    // If not found by provider_id, check by email
    if (!user) {
      user = await this.userModel.findOne({
        where: { email },
      });
    }

    if (user) {
      // User exists - update login type and provider_id if needed
      await user.update({
        login_type: 'google',
        provider_id: googleId,
        email_verified: true,
        ...(picture && { avatar: picture }),
        ...extra,
      });

      return user;
    }

    // Create new user
    const [firstName, ...lastNameParts] = givenName?.split(' ') || ['User'];
    const lastName = familyName || lastNameParts.join(' ') || '';

    return await this.userModel.create({
      first_name: firstName,
      last_name: lastName,
      email,
      login_type: 'google',
      provider_id: googleId,
      email_verified: true,
      avatar: picture || null,
      ...extra,
    });
  }

  private async issueAuthResponse(user: User) {
    // Generate JWT tokens
    const userData = user.toJSON();
    const tokenPayload = { sub: userData.id, role: userData.role };

    const access_token = this.jwtService.sign(tokenPayload, {
      expiresIn: ACCESS_TOKEN_EXPIRATION,
    });

    const refresh_token = this.jwtService.sign(tokenPayload, {
      expiresIn: REFRESH_TOKEN_EXPIRATION,
    });

    await user.update({ refresh_token });

    const userResponse = await this.getUserById(tokenPayload.sub);

    return {
      user: userResponse,
      access_token,
      refresh_token,
    };
  }

  async facebookSignIn(body: SocialSignInDto) {
    try {
      // Verify the Facebook access token and get user data
      const response = await axios.get(
        `https://graph.facebook.com/me?fields=id,email,first_name,last_name,picture&access_token=${body.token}`,
      );

      if (!response.data || !response.data.id) {
        throw new BadRequestException({
          message: 'Invalid facebook token',
        });
      }

      const {
        id: facebookId,
        email,
        first_name,
        last_name,
        picture,
      } = response.data;

      // Check if user exists with this Facebook ID
      let user = await this.userModel.findOne({
        where: { provider_id: facebookId },
      });

      // If not found by provider_id, check by email
      if (!user && email) {
        user = await this.userModel.findOne({
          where: { email },
        });
      }

      if (user) {
        // User exists - update login type and provider_id if needed
        await user.update({
          login_type: 'facebook',
          provider_id: facebookId,
          email_verified: true,
          ...(picture?.data?.url && { avatar: picture.data.url }),
        });
      } else {
        // Create new user
        const firstName = first_name || 'User';
        const lastName = last_name || '';

        user = await this.userModel.create({
          first_name: firstName,
          last_name: lastName,
          email: email || `${facebookId}@facebook.com`, // Fallback email if not provided
          login_type: 'facebook',
          provider_id: facebookId,
          email_verified: true, // Only verified if email is provided
          avatar: picture?.data?.url || null,
        });
      }

      // Generate JWT tokens
      const userData = user.toJSON();
      const tokenPayload = { sub: userData.id, role: userData.role };

      const access_token = this.jwtService.sign(tokenPayload, {
        expiresIn: ACCESS_TOKEN_EXPIRATION,
      });

      const refresh_token = this.jwtService.sign(tokenPayload, {
        expiresIn: REFRESH_TOKEN_EXPIRATION,
      });

      await user.update({ refresh_token });

      const userResponse = await this.getUserById(tokenPayload.sub);

      return {
        user: userResponse,
        access_token,
        refresh_token,
      };
    } catch (error) {
      throw new BadRequestException({
        message: 'Invalid facebook token',
      });
    }
  }

  async refreshToken(oldRefreshToken: string) {
    try {
      const decoded = this.jwtService.verify(oldRefreshToken);
      // Only session tokens carry a role; reject verification/reset tokens.
      if (decoded.purpose || !decoded.role) throw new UnauthorizedException();

      const user = await this.userModel.findByPk(decoded.sub);
      if (!user) throw new UnauthorizedException();

      const userData = user.toJSON();
      const payload = { sub: userData.id, role: userData.role };

      const newAccessToken = this.jwtService.sign(payload, {
        expiresIn: ACCESS_TOKEN_EXPIRATION,
      });

      const newRefreshToken = this.jwtService.sign(payload, {
        expiresIn: REFRESH_TOKEN_EXPIRATION,
      });

      await user.update({ refresh_token: newRefreshToken });

      const userResponse = await this.getUserById(user.id);

      return {
        access_token: newAccessToken,
        refresh_token: newRefreshToken,
        user: userResponse,
      };
    } catch (err) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async signUp(body: SignUpDto, lang: LanguageEnum) {
    const existingUser = await this.userModel.findOne({
      where: { email: body.email.trim() },
    });

    if (existingUser) {
      throw new BadRequestException({
        message: 'validation.email_already_in_use',
      });
    }

    const newUser = await this.userModel.create({
      first_name: body.first_name,
      last_name: body.last_name,
      email: body.email.trim(),
      password: body.password.trim(),
      fcm_token: body.fcm_token || null,
    });

    const verificationCode = Math.floor(
      100000 + Math.random() * 900000,
    ).toString();

    await this.verificationModel.create({
      user_id: newUser.id,
      code: verificationCode,
      expires_at: new Date(Date.now() + VERIFICATION_CODE_EXPIRATION_MS),
    });

    const verification_token = this.jwtService.sign(
      { sub: newUser.id, purpose: 'email_verification' },
      { expiresIn: VERIFICATION_TOKEN_EXPIRATION },
    );

    try {
      await this.mailService.sendVerificationEmail(
        newUser.email,
        verificationCode,
        lang,
      );
    } catch (err) {
      console.log(err, 'err');
      throw new BadRequestException({
        message: 'validation.email_is_not_exist',
      });
    }

    return {
      message: 'Verification code sent to your email',
      verification_token,
    };
  }

  async verifyEmail(body: VerifyDto) {
    const { code, token } = body;

    const payload = this.decodeToken(token, 'email_verification');
    const user = await this.userModel.findByPk(payload.sub, {
      attributes: [
        'id',
        'email',
        'first_name',
        'last_name',
        'avatar',
        'phone_number',
        'locale',
        'city_id',
        'email_verified',
        'role',
      ],
    });

    if (!user) throw new BadRequestException({ message: 'User not found' });

    const verification = await this.verificationModel.findOne({
      where: {
        user_id: user.id,
        code,
        type: 'email',
        is_forgot_password: false,
      },
    });

    if (!verification || verification.expires_at < new Date()) {
      throw new BadRequestException({
        message: 'validation.invalid_or_expired_code',
      });
    }

    const accessToken = this.jwtService.sign(
      { sub: user.id, role: user.role },
      { expiresIn: ACCESS_TOKEN_EXPIRATION },
    );
    const refreshToken = this.jwtService.sign(
      { sub: user.id, role: user.role },
      { expiresIn: REFRESH_TOKEN_EXPIRATION },
    );

    await user.update({ email_verified: true, refresh_token: refreshToken });

    await this.verificationModel.destroy({
      where: {
        user_id: user.id,
        type: 'email',
        is_forgot_password: false,
      },
    });

    const response = await this.getUserById(user.id);

    return {
      message: 'Email verified successfully',
      user: response,
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }

  async resendEmailCode(body: ResendDto, lang: LanguageEnum) {
    const { token } = body;

    const payload = this.decodeToken(token, 'email_verification');
    const user = await this.userModel.findByPk(payload.sub);

    if (!user) throw new BadRequestException({ message: 'User not found' });

    if (user.email_verified) {
      throw new BadRequestException({ message: 'Email already verified' });
    }

    const verificationCode = Math.floor(
      100000 + Math.random() * 900000,
    ).toString();

    await this.verificationModel.create({
      user_id: user.id,
      code: verificationCode,
      expires_at: new Date(Date.now() + VERIFICATION_CODE_EXPIRATION_MS),
    });

    try {
      await this.mailService.sendVerificationEmail(
        user.email,
        verificationCode,
        lang,
      );
    } catch (err) {
      throw new BadRequestException({
        message: 'validation.email_is_not_exist',
      });
    }

    return {
      message: 'Verification code sent to your email',
    };
  }

  async forgotPassword(body: ForgotPasswordDto, lang: LanguageEnum) {
    const existingUser = await this.userModel.findOne({
      where: { email: body.email },
    });

    if (!existingUser) {
      throw new BadRequestException({
        message: 'validation.email_is_not_exist',
      });
    }

    const verificationCode = Math.floor(
      100000 + Math.random() * 900000,
    ).toString();

    await this.verificationModel.create({
      user_id: existingUser.id,
      code: verificationCode,
      expires_at: new Date(Date.now() + VERIFICATION_CODE_EXPIRATION_MS),
      is_forgot_password: true,
    });

    const verification_token = this.jwtService.sign(
      { sub: existingUser.id, purpose: 'password_reset' },
      { expiresIn: VERIFICATION_TOKEN_EXPIRATION },
    );

    try {
      await this.mailService.sendVerificationEmail(
        existingUser.email,
        verificationCode,
        lang,
      );
    } catch (err) {
      throw new BadRequestException({
        message: 'validation.email_is_not_exist',
      });
    }

    return {
      message: 'Verification code sent to your email',
      verification_token,
    };
  }

  async checkForgotPasswordCode(body: VerifyDto) {
    const { code, token } = body;

    const payload = this.decodeToken(token, 'password_reset');
    const user = await this.getUserById(payload.sub);

    if (!user) throw new BadRequestException({ message: 'User not found' });

    const verification = await this.verificationModel.findOne({
      where: { user_id: user.id, code, is_forgot_password: true },
    });

    if (!verification || verification.expires_at < new Date()) {
      throw new BadRequestException({
        message: 'validation.invalid_or_expired_code',
      });
    }

    // Remember that the code was entered; resetPassword requires it.
    await this.verificationModel.destroy({
      where: {
        user_id: user.id,
        is_forgot_password: true,
        id: { [Op.ne]: verification.id },
      },
    });
    await verification.update({ verified_at: new Date() });

    return {
      message: 'Success',
    };
  }

  async resetPassword(body: ResetPasswordDto) {
    const { token, password } = body;

    const payload = this.decodeToken(token, 'password_reset');
    const user = await this.getUserEntityById(payload.sub);

    if (!user) throw new BadRequestException({ message: 'User not found' });

    // Holding the token is not enough: the emailed code must have been checked.
    // Deleting the record here also makes it single-use.
    const consumed = await this.verificationModel.destroy({
      where: {
        user_id: user.id,
        is_forgot_password: true,
        verified_at: {
          [Op.gte]: new Date(Date.now() - PASSWORD_RESET_WINDOW_MS),
        },
      },
    });

    if (!consumed) {
      throw new BadRequestException({
        message: 'validation.invalid_or_expired_code',
      });
    }

    const accessToken = this.jwtService.sign(
      { sub: user.id, role: user.role },
      { expiresIn: ACCESS_TOKEN_EXPIRATION },
    );
    const refreshToken = this.jwtService.sign(
      { sub: user.id, role: user.role },
      { expiresIn: REFRESH_TOKEN_EXPIRATION },
    );

    await user.update({
      email_verified: true,
      refresh_token: refreshToken,
      password,
    });

    const response = await this.getUserById(user.id);

    return {
      message: 'Password reset successfully',
      user: response,
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }

  /** Verifies an emailed-flow token; a bad one is a 400, not a 500. */
  private decodeToken(
    token: string,
    purpose: 'email_verification' | 'password_reset',
  ): { sub: number } {
    try {
      const payload = this.jwtService.verify(token);
      if (payload.purpose === purpose) return payload;
    } catch {
      // handled below
    }
    throw new BadRequestException({
      message: 'validation.invalid_or_expired_code',
    });
  }

  async changePassword(userId: number, body: ChangePasswordDto) {
    const { old_password, password } = body;

    const user = await this.userModel.findByPk(userId);
    if (!user) throw new BadRequestException({ message: 'User not found' });

    const userPassword = user?.getDataValue('password');
    // Accounts created with Google/Facebook have no password to change.
    if (!userPassword) {
      throw new BadRequestException({
        code: 'PASSWORD_NOT_SET',
        message: 'validation.password_not_set',
      });
    }
    const isComparePassword = await User.comparePasswords(
      old_password,
      userPassword,
    );

    if (!isComparePassword) {
      throw new BadRequestException({
        message: 'validation.old_password_is_incorrect',
      });
    }

    await user.update({
      password,
    });

    return {
      message: 'Password changed successfully',
    };
  }

  async updateProfile(userId: number, body: UpdateProfileDto) {
    const user = await this.getUserEntityById(userId);

    if (!user) throw new BadRequestException({ message: 'User not found' });

    const updateInfo: any = {
      first_name: body.first_name ?? user.first_name,
      last_name: body.last_name ?? user.last_name,
      phone_number: body.phone_number ?? user.phone_number,
      fcm_token: body.fcm_token ?? user.fcm_token,
      locale: body.locale ?? user.locale,
      latitude: body.latitude ?? user.latitude,
      longitude: body.longitude ?? user.longitude,
      city_id: body.city_id ?? user.city_id,
    };

    if (body.latitude && body.longitude) {
      updateInfo.location = {
        type: 'Point',
        coordinates: [body.longitude, body.latitude],
      };
    }
    await user.update(updateInfo);

    if (body.emotion_ids && body.emotion_ids.length > 0) {
      const uniqueEmotionIds = Array.from(new Set(body.emotion_ids));
      await user.$set('emotions', uniqueEmotionIds);
    }

    const response = await this.getUserById(userId);
    return {
      message: 'Profile updated successfully',
      user: response,
    };
  }

  async updateAvatar(userId: number, image?: string, pathname?: string) {
    if (!image) {
      throw new BadRequestException('Image is required');
    }

    const user = await this.getUserEntityById(userId);
    if (!user) {
      if (pathname) await unlinkFiles([pathname]);
      throw new BadRequestException({ message: 'User not found' });
    }

    if (user.dataValues.avatar && !user.dataValues.avatar.startsWith('http')) {
      await unlinkFiles([user.dataValues.avatar]);
    }

    await user.update({ avatar: image });
    const response = await this.getUserById(userId);
    return {
      message: 'Avatar updated successfully',
      user: response,
    };
  }
}
