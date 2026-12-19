import bcrypt from 'bcrypt';
import request from 'supertest';
import app from '../src/app';
import { User, UserRole } from '../src/models/user';

const staff = User.build({
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Casey Staff',
  email: 'casey@example.com',
  passwordHash: '$2b$12$C6UzMDM.H6dfI/f/IKcEe.5R7QwO4tCC/t2wzUVFxxMjQXKj5l6a',
  role: UserRole.Staff,
});

describe('Phase 2 user authentication', () => {
  afterEach(() => jest.restoreAllMocks());

  it('registers with a normalized email, hashes the password, and assigns Staff', async () => {
    const create = jest.spyOn(User, 'create').mockResolvedValue(User.build({
      id: staff.id,
      name: 'New User',
      email: 'new.user@example.com',
      passwordHash: 'test-hash',
      role: UserRole.Staff,
      createdAt: new Date(),
      updatedAt: new Date(),
    }) as User);

    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'New User',
      email: '  New.User@Example.COM ',
      password: 'StrongPassword12',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({ email: 'new.user@example.com', role: UserRole.Staff });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    const input = create.mock.calls[0]?.[0] as { passwordHash: string; role: UserRole } | undefined;
    expect(input).toBeDefined();
    if (!input) throw new Error('Expected registration to create a user');
    expect(input.passwordHash).not.toBe('StrongPassword12');
    expect(await bcrypt.compare('StrongPassword12', input.passwordHash!)).toBe(true);
    expect(input.role).toBe(UserRole.Staff);
  });

  it('rejects public attempts to select an elevated role', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'Admin Attempt',
      email: 'admin@example.com',
      password: 'StrongPassword12',
      role: UserRole.Admin,
    });
    expect(response.status).toBe(400);
  });

  it('returns a conflict for a duplicate email', async () => {
    const { UniqueConstraintError } = await import('sequelize');
    jest.spyOn(User, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: {} }));

    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'Duplicate', email: 'casey@example.com', password: 'StrongPassword12',
    });
    expect(response.status).toBe(409);
  });

  it('validates registration input', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: ' ', email: 'not-an-email', password: 'short',
    });
    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('details');
  });

  it('logs in and returns an access token without the password hash', async () => {
    const passwordHash = await bcrypt.hash('StrongPassword12', 4);
    const user = User.build({ ...staff.get(), passwordHash });
    jest.spyOn(User, 'findOne').mockResolvedValue(user);

    const response = await request(app).post('/api/v1/auth/login').send({
      email: ' CASEY@example.com ', password: 'StrongPassword12',
    });

    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('uses the same unauthorized response for invalid credentials', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'StrongPassword12',
    });
    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Invalid email or password');
  });

  it('rejects an incorrect password for an existing account', async () => {
    const passwordHash = await bcrypt.hash('CorrectPassword12', 4);
    jest.spyOn(User, 'findOne').mockResolvedValue(User.build({ ...staff.get(), passwordHash }));
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'IncorrectPassword12',
    });
    expect(response.status).toBe(401);
    expect(response.body.message).toBe('Invalid email or password');
  });

  it('protects the profile endpoint and returns the current user', async () => {
    const passwordHash = await bcrypt.hash('StrongPassword12', 4);
    const user = User.build({ ...staff.get(), passwordHash });
    jest.spyOn(User, 'findOne').mockResolvedValue(user);
    const login = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'StrongPassword12',
    });
    jest.spyOn(User, 'findByPk').mockResolvedValue(user);

    const unauthorized = await request(app).get('/api/v1/users/me');
    const profile = await request(app).get('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);

    expect(unauthorized.status).toBe(401);
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.email).toBe('casey@example.com');
    expect(profile.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('denies Staff access and allows Manager access to the user directory', async () => {
    const findByPk = jest.spyOn(User, 'findByPk');
    const findAll = jest.spyOn(User, 'findAll').mockResolvedValue([staff]);
    const bcryptHash = await bcrypt.hash('StrongPassword12', 4);
    const staffWithPassword = User.build({ ...staff.get(), passwordHash: bcryptHash });
    findByPk.mockResolvedValue(staffWithPassword);
    const findOne = jest.spyOn(User, 'findOne').mockResolvedValue(staffWithPassword);
    const validStaffLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'StrongPassword12',
    });
    const denied = await request(app).get('/api/v1/users')
      .set('Authorization', `Bearer ${validStaffLogin.body.data.accessToken}`);
    expect(denied.status).toBe(403);

    const manager = User.build({ ...staffWithPassword.get(), role: UserRole.Manager });
    findOne.mockResolvedValue(manager);
    findByPk.mockResolvedValue(manager);
    const managerLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'StrongPassword12',
    });
    const allowed = await request(app).get('/api/v1/users')
      .set('Authorization', `Bearer ${managerLogin.body.data.accessToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.users[0]).not.toHaveProperty('passwordHash');
    expect(findAll).toHaveBeenCalled();

    const admin = User.build({ ...staffWithPassword.get(), role: UserRole.Admin });
    findOne.mockResolvedValue(admin);
    findByPk.mockResolvedValue(admin);
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'casey@example.com', password: 'StrongPassword12',
    });
    const adminAllowed = await request(app).get('/api/v1/users')
      .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`);
    expect(adminAllowed.status).toBe(200);
  });
});
