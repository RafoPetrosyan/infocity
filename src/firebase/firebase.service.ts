import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private app: App | null = null;

  // A missing or broken configuration is logged, not thrown, so that the rest
  // of the API (including web Google sign-in) still starts.
  onModuleInit() {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

    const missing = Object.entries({
      FIREBASE_PROJECT_ID: projectId,
      FIREBASE_CLIENT_EMAIL: clientEmail,
      FIREBASE_PRIVATE_KEY: privateKey,
    })
      .filter(([, value]) => !value)
      .map(([name]) => name);

    if (missing.length) {
      this.logger.error(
        `Firebase sign-in is disabled. Missing env vars: ${missing.join(', ')}`,
      );
      return;
    }

    try {
      this.app =
        getApps()[0] ??
        initializeApp({
          credential: cert({ projectId, clientEmail, privateKey }),
          projectId,
        });
    } catch (error) {
      this.logger.error(
        `Firebase sign-in is disabled. Invalid credentials (${error?.code ?? error?.name})`,
      );
    }
  }

  async verifyIdToken(idToken: string): Promise<DecodedIdToken> {
    if (!this.app) {
      throw new ServiceUnavailableException({
        code: 'FIREBASE_NOT_CONFIGURED',
        message: 'Firebase sign-in is not configured on the server',
      });
    }

    return getAuth(this.app).verifyIdToken(idToken);
  }
}
