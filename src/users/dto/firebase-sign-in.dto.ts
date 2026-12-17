import { IsOptional, IsString } from 'class-validator';

export class FirebaseSignInDto {
  // Optional here because the token may come in the Authorization header instead.
  @IsOptional()
  @IsString()
  idToken?: string;
}
