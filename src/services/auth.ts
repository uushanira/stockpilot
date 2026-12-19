import bcrypt from 'bcrypt';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UniqueConstraintError } from 'sequelize';
import { env } from '../config/env';
import { PublicUser, toPublicUser, User, UserRole } from '../models/user';

export class AuthError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

const SALT_ROUNDS = 12;

export const registerUser = async (input: { name: string; email: string; password: string }): Promise<PublicUser> => {
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: UserRole.Staff,
    });
    return toPublicUser(user);
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AuthError(409, 'An account with this email already exists');
    }
    throw error;
  }
};

export const authenticateUser = async (email: string, password: string): Promise<{ user: PublicUser; accessToken: string }> => {
  const user = await User.findOne({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AuthError(401, 'Invalid email or password');
  }

  const accessToken = jwt.sign(
    { role: user.role },
    env.JWT_SECRET,
    { subject: user.id, expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'] },
  );
  return { user: toPublicUser(user), accessToken };
};
