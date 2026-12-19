declare module 'bcrypt' {
  const bcrypt: {
    hash(plain: string, rounds: number): Promise<string>;
    compare(plain: string, encrypted: string): Promise<boolean>;
  };
  export default bcrypt;
}

declare module 'jsonwebtoken' {
  export interface JwtPayload {
    sub?: string;
    [key: string]: unknown;
  }

  export interface SignOptions {
    subject?: string;
    expiresIn?: string | number;
  }

  const jwt: {
    sign(payload: object, secret: string, options?: SignOptions): string;
    verify(token: string, secret: string): string | JwtPayload;
  };
  export default jwt;
}
